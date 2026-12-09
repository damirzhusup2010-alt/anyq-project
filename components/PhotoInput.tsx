"use client";
import { useRef, useState, useEffect } from "react";
import { Camera, ImagePlus } from "lucide-react";
import { ui } from "../lib/i18n";
import type { Language } from "../lib/types";
function dataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function compressPhoto(file: File, maxBytes = 2_500_000) {
  const heic =
    /image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
  if (
    !file.size ||
    file.size > 32_000_000 ||
    !(
      heic ||
      /^image\/(jpeg|png|webp)$/i.test(file.type) ||
      /\.(jpe?g|png|webp)$/i.test(file.name)
    )
  )
    throw Error();
  const url = URL.createObjectURL(file);
  let bitmap: ImageBitmap | undefined;
  const canvas = document.createElement("canvas");
  try {
    const img = new Image();
    img.src = url;
    let source: HTMLImageElement | ImageBitmap = img;
    try {
      await img.decode();
    } catch (err) {
      if (!heic) throw err;
      const { heicTo } = await import("heic-to/next");
      bitmap = await heicTo({ blob: file, type: "bitmap" });
      source = bitmap;
    }
    const width = bitmap?.width ?? img.naturalWidth,
      height = bitmap?.height ?? img.naturalHeight;
    if (!width || !height) throw Error();
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw Error();
    let edge = Math.min(3000, Math.max(width, height));
    do {
      const scale = edge / Math.max(width, height);
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.9, 0.8, 0.72]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", quality),
        );
        if (blob?.type === "image/jpeg" && blob.size <= maxBytes)
          return await dataUrl(blob);
      }
      edge = Math.floor(edge * 0.78);
    } while (edge >= 800);
    throw Error();
  } finally {
    canvas.width = canvas.height = 1;
    bitmap?.close();
    URL.revokeObjectURL(url);
  }
}
export function PhotoInput({
  lang,
  photo,
  onChange,
  onPreparing,
  onClearText,
  onText,
}: {
  lang: Language;
  photo: string;
  onPreparing: (v: boolean) => void;
  onText: (text: string) => void;
  onClearText: (previous: string, replacingDocument?: boolean) => void;
  onChange: (v: string, pages?: string[]) => void;
}) {
  const t = ui[lang],
    picker = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null),
    generation = useRef(0),
    importedText = useRef(""),
    documentJob = useRef<AbortController | null>(null);
  const [state, setState] = useState<"idle" | "error" | "busy">("idle");
  const [name, setName] = useState("");
  const [issue, setIssue] = useState("");
  const [previews, setPreviews] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  useEffect(
    () => () => {
      generation.current++;
      documentJob.current?.abort();
    },
    [],
  );
  async function load(file?: File) {
    if (!file) return;
    const id = ++generation.current;
    documentJob.current?.abort();
    const job = new AbortController();
    documentJob.current = job;
    if (importedText.current)
      onClearText(importedText.current, /\.(pdf|docx|txt)$/i.test(file.name));
    importedText.current = "";
    onChange("");
    setName("");
    setIssue("");
    setPreviews([]);
    setPage(0);
    onPreparing(true);
    setState("busy");
    try {
      const docx =
        /\.docx$/i.test(file.name) ||
        file.type ===
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      if (docx || /\.txt$/i.test(file.name) || file.type === "text/plain") {
        if (!docx && file.size > 320000) throw Error();
        const document = docx
          ? await (await import("../lib/readDocument")).readDocx(file)
          : undefined;
        const text = document
          ? document.text
          : await (await import("../lib/readDocument")).readPlainText(file);
        if (
          (!text.trim() && !document?.images.length) ||
          text.length > 80000 ||
          text.includes("\0")
        )
          throw Error();
        const images: string[] = [];
        for (const embedded of document?.images ?? [])
          images.push(
            await compressPhoto(
              embedded,
              Math.floor(2_450_000 / document!.images.length),
            ),
          );
        if (id === generation.current) {
          if (images.length) {
            onChange(images[0], images);
            setPreviews(images);
          }
          if (text) {
            onText(text);
            importedText.current = text;
          }
          setName(file.name);
          setState("idle");
        }
        return;
      }
      let v: string;
      let pages: string[] = [];
      if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
        const result = await (
          await import("../lib/readDocument")
        ).readPdf(file, job.signal);
        if (id !== generation.current) return;
        if (result.text) {
          onText(result.text);
          importedText.current = result.text;
          setPreviews(result.preview);
          setName(file.name);
          setState("idle");
          return;
        }
        pages = result.pages;
        v = result.native
          ? (await dataUrl(file)).replace(
              /^data:[^;]*;/,
              "data:application/pdf;",
            )
          : pages[0];
        if (id === generation.current && result.native)
          setPreviews(result.preview);
      } else v = await compressPhoto(file);
      if (id === generation.current) {
        onChange(v, pages);
        setName(file.name);
        if (!v.startsWith("data:application/pdf;")) setPreviews(pages);
        setState("idle");
      }
    } catch (error) {
      if (id === generation.current) {
        setIssue(
          error instanceof Error
            ? error.name === "PasswordException"
              ? "password"
              : error.message
            : "",
        );
        setState("error");
      }
    } finally {
      if (id === generation.current) onPreparing(false);
    }
  }
  useEffect(() => {
    function paste(event: ClipboardEvent) {
      const file = event.clipboardData?.files[0];
      if (file) {
        event.preventDefault();
        void load(file);
      }
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  });
  return (
    <div
      className="dropzone"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        load(e.dataTransfer.files[0]);
      }}
    >
      <strong>{t.photo}</strong>
      <p>{t.drop}</p>
      {name && <p role="status">{name}</p>}
      {photo.startsWith("data:application/pdf;") && (
        <div>
          <p role="status">{t.pdfReady}</p>
          <object
            data={photo}
            type="application/pdf"
            width="100%"
            height="270"
            aria-label={t.photo}
          >
            {previews[0] && <img src={previews[0]} alt={t.photo} />}
          </object>
        </div>
      )}
      {(photo.startsWith("data:image/") || (!photo && previews.length > 0)) && (
        <img src={previews[page] || photo} alt={t.photo} />
      )}
      {importedText.current && name && (
        <details className="document-preview">
          <summary>
            {lang === "kk" ? "Құжаттан алынған мәтін" : "Текст из документа"}
          </summary>
          <pre>{importedText.current}</pre>
        </details>
      )}
      {previews.length > 1 && (
        <div>
          <button
            type="button"
            disabled={!page}
            aria-label={lang === "kk" ? "Алдыңғы бет" : "Предыдущая страница"}
            onClick={() => setPage((p) => p - 1)}
          >
            ←
          </button>{" "}
          {page + 1} / {previews.length}{" "}
          <button
            type="button"
            disabled={page + 1 === previews.length}
            aria-label={lang === "kk" ? "Келесі бет" : "Следующая страница"}
            onClick={() => setPage((p) => p + 1)}
          >
            →
          </button>
        </div>
      )}
      <div>
        <button onClick={() => picker.current?.click()}>
          <ImagePlus size={16} />
          {t.choose}
        </button>
        <button onClick={() => camera.current?.click()}>
          <Camera size={16} />
          {t.camera}
        </button>
        {(photo || name) && (
          <button
            onClick={() => {
              generation.current++;
              documentJob.current?.abort();
              setState("idle");
              if (importedText.current) onClearText(importedText.current);
              importedText.current = "";
              setName("");
              setPreviews([]);
              setPage(0);
              onPreparing(false);
              onChange("");
            }}
          >
            {t.remove}
          </button>
        )}
      </div>
      {[picker, camera].map((r, i) => (
        <input
          key={i}
          hidden
          ref={r}
          type="file"
          accept={
            i
              ? "image/*"
              : ".jpg,.jpeg,.png,.webp,.heic,.heif,.pdf,.docx,.txt,image/heic,image/heif,image/jpeg,image/png,image/webp"
          }
          capture={i === 1 ? "environment" : undefined}
          onChange={(e) => {
            load(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      ))}
      {state !== "idle" && (
        <p role="status">
          {state === "busy"
            ? t.processing
            : issue === "password"
              ? t.protectedPdf
              : issue === "export_pdf"
                ? t.exportPdf
                : issue === "split"
                  ? t.splitPdf
                  : t.badPhoto}
        </p>
      )}
    </div>
  );
}
