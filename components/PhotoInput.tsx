"use client";
import { useRef, useState, useEffect } from "react";
import { Camera, ImagePlus } from "lucide-react";
import { ui } from "../lib/i18n";
import type { Language } from "../lib/types";
export async function compressPhoto(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw Error();
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(
      1,
      1280 / Math.max(img.naturalHeight, img.naturalWidth),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error();
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}
export function PhotoInput({
  lang,
  photo,
  onChange,
}: {
  lang: Language;
  photo: string;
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
    setState("busy");
    try {
      const v = await compressPhoto(file);
      if (id === generation.current) {
        onChange(v);
        setState("idle");
      }
    } catch {
      if (id === generation.current) setState("error");
    }
  }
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
      {photo && <img src={photo} alt={t.photo} />}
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
          accept="image/jpeg,image/png,image/webp"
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
