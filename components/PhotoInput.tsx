"use client";
import { useRef, useState, useEffect } from "react";
import { Camera, ImagePlus } from "lucide-react";
import { ui } from "../lib/i18n";
import type { Language } from "../lib/types";
export async function compressPhoto(file: File) {
  if (file.size > 32_000_000 || !(["image/jpeg", "image/png", "image/webp"].includes(file.type) || (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name))))
    throw Error();
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(
      1,
      2000 / Math.max(img.naturalHeight, img.naturalWidth),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error();
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.88, 0.75, 0.6]) {
      const data = canvas.toDataURL("image/jpeg", quality);
      if (data.startsWith("data:image/jpeg;base64,") && data.length <= 3400000) return data;
    }
    throw Error();
  } finally {
    URL.revokeObjectURL(url);
  }
}
export function PhotoInput({
  lang,
  photo,
  onChange, onPreparing, onText,
}: {
  lang: Language;
  photo: string;
  onPreparing: (v: boolean) => void;
  onText: (text: string) => void;
  onChange: (v: string) => void;
}) {
  const t = ui[lang],
    picker = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null),
    generation = useRef(0);
  const [state, setState] = useState<"idle" | "error" | "busy">("idle");
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  async function load(file?: File) {
    if (!file) return;
    const id = ++generation.current;
    onChange("");
    onPreparing(true);
    setState("busy");
    try {
      if (/\.txt$/i.test(file.name) || file.type === "text/plain") {
        if (file.size > 320000) throw Error();
        const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
        if (!text.trim() || text.length > 80000 || text.includes("\0")) throw Error();
        if (id === generation.current) { onText(text); setState("idle"); }
        return;
      }
      let v: string;
      if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
        if (file.size > 2500000 || await file.slice(0, 5).text() !== "%PDF-") throw Error();
        v = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).replace(/^data:[^;]*;/, "data:application/pdf;"));
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
      } else v = await compressPhoto(file);
      if (id === generation.current) {
        onChange(v);
        setState("idle");
      }
    } catch {
      if (id === generation.current) setState("error");
    } finally {
      if (id === generation.current) onPreparing(false);
    }
  }
  useEffect(() => {
    function paste(event: ClipboardEvent) {
      const file = event.clipboardData?.files[0];
      if (file) { event.preventDefault(); void load(file); }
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
      {photo.startsWith("data:application/pdf;") && <p role="status">{t.pdfReady}</p>}
      {photo.startsWith("data:image/") && <img src={photo} alt={t.photo} />}
      <div>
        <button onClick={() => picker.current?.click()}>
          <ImagePlus size={16} />
          {t.choose}
        </button>
        <button onClick={() => camera.current?.click()}>
          <Camera size={16} />
          {t.camera}
        </button>
        {photo && (
          <button
            onClick={() => {
              generation.current++;
              setState("idle");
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
          accept={i ? "image/jpeg,image/png,image/webp" : ".jpg,.jpeg,.png,.webp,.pdf,.txt,image/jpeg,image/png,image/webp"}
          capture={i === 1 ? "environment" : undefined}
          onChange={(e) => {
            load(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      ))}
      {state !== "idle" && (
        <p role="status">{state === "busy" ? t.processing : t.badPhoto}</p>
      )}
    </div>
  );
}
