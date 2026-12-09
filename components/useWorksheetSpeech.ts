"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Language } from "../lib/types";
import { speechChunks } from "../lib/speechText";

// Start the same media element during the click gesture, before the network wait.
const silence =
  "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YQIAAAAAAA==";

function playback(
  signal: AbortSignal,
  start: (done: () => void, fail: () => void) => void,
) {
  if (signal.aborted) throw new Error("stopped");
  return new Promise<void>((resolve, reject) => {
    const finish = (ok: boolean) => {
      signal.removeEventListener("abort", fail);
      if (ok) resolve();
      else reject(new Error("playback"));
    };
    const fail = () => finish(false);
    signal.addEventListener("abort", fail, { once: true });
    start(() => finish(true), fail);
  });
}

export function useWorksheetSpeech(lang: Language) {
  const cache = useRef(new Map<string, string>());
  const audio = useRef<HTMLAudioElement | null>(null);

  const active = useRef<AbortController | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [rate, setRate] = useState(1);
  const stop = useCallback(() => {
    active.current?.abort();
    active.current = null;
    audio.current?.pause();

    setPlaying(false);
    setLoading(false);
  }, []);
  useEffect(() => {
    const clips = cache.current;
    return () => {
      stop();

      for (const url of clips.values()) URL.revokeObjectURL(url);
      clips.clear();
    };
  }, [lang, stop]);

  async function speak(lines: string[]) {
    stop();
    setPlaying(true);
    setFailed(false);

    const controller = new AbortController();
    active.current = controller;
    const signal = controller.signal;
    const player = (audio.current ??= new Audio());
    player.onended = null;
    player.onerror = null;
    player.src = silence;
    void player.play().catch(() => {});

    try {
      for (const text of speechChunks(lines)) {
        if (signal.aborted) throw new Error("stopped");
        const key = lang + ":" + text;
        let url = cache.current.get(key);
        if (!url) {
          setLoading(true);
          const res = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal,
            body: JSON.stringify({ text, lang, rate }),
          });
          if (!res.ok || !res.headers.get("Content-Type")?.startsWith("audio/"))
            throw Error();
          const blob = await res.blob();
          if (signal.aborted) throw new Error("stopped");
          url = URL.createObjectURL(blob);
          cache.current.set(key, url);
        }
        setLoading(false);
        player.src = url;
        player.playbackRate = rate;
        await playback(signal, (done, fail) => {
          player.onended = done;
          player.onerror = fail;
          player.play().catch(fail);
        });
      }
    } catch {
      if (!signal.aborted) setFailed(true);
    } finally {
      if (active.current === controller) {
        player.onended = null;
        player.onerror = null;
        active.current = null;
        setLoading(false);
        setPlaying(false);
      }
    }
  }
  return { playing, loading, failed, rate, setRate, speak, stop };
}
