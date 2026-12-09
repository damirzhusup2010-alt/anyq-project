"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Language } from "../lib/types";
import { speechChunks } from "../lib/speechText";

// Start the same media element during the click gesture, before the network wait.
const silence = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YQIAAAAAAA==";

function playback(signal: AbortSignal, start: (done: () => void, fail: () => void) => void) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const finish = (ok: boolean) => {
      signal.removeEventListener("abort", fail);
      if (ok) resolve(); else reject(new Error("playback"));
    };
    const fail = () => finish(false);
    signal.addEventListener("abort", fail, { once: true });
    start(() => finish(true), fail);
  });
}

export function useWorksheetSpeech(lang: Language) {
  const cache = useRef(new Map<string,string>());
  const audio = useRef<HTMLAudioElement | null>(null);
  const voices = useRef<SpeechSynthesisVoice[]>([]);
  const active = useRef<AbortController | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [missingKk, setMissingKk] = useState(false);
  const [rate, setRate] = useState(1);
  const stop = useCallback(() => {
    active.current?.abort();
    active.current = null;
    audio.current?.pause();
    window.speechSynthesis?.cancel();
    setPlaying(false);
    setLoading(false);
  }, []);
  useEffect(() => {
    const synth = window.speechSynthesis;
    const update = () => { voices.current = synth?.getVoices() ?? []; };
    update();
    synth?.addEventListener("voiceschanged", update);
    const clips = cache.current;
    return () => {
      stop();
      synth?.removeEventListener("voiceschanged", update);
      for (const url of clips.values()) URL.revokeObjectURL(url);
      clips.clear();
    };
  }, [lang, stop]);

  async function speak(lines: string[]) {
    stop();
    setPlaying(true);
    setFailed(false);
    setMissingKk(false);
    const controller = new AbortController();
    active.current = controller;
    const signal = controller.signal;
    const player = audio.current ??= new Audio();
    player.onended = null;
    player.onerror = null;
    player.src = silence;
    void player.play().catch(() => {});
    let browserOnly = false;
    try {
      for (const text of speechChunks(lines)) {
        signal.throwIfAborted();
        const key = lang + ":" + text;
        if (!browserOnly || cache.current.has(key)) {
          try {
            let url = cache.current.get(key);
            if (!url) {
              setLoading(true);
              const res = await fetch("/api/tts", {
                method: "POST", headers: { "Content-Type": "application/json" },
                signal: AbortSignal.any([signal, AbortSignal.timeout(55000)]),
                body: JSON.stringify({ text, lang, rate }),
              });
              if (!res.ok || !res.headers.get("Content-Type")?.startsWith("audio/")) throw Error();
              const blob = await res.blob();
              signal.throwIfAborted();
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
            continue;
          } catch {
            signal.throwIfAborted();
            browserOnly = true;
            setLoading(false);
          }
        }
        await new Promise(resolve => setTimeout(resolve, 60));
        signal.throwIfAborted();
        const synth = window.speechSynthesis;
        const locale = lang === "kk" ? "kk-KZ" : "ru-RU";
        const list = synth?.getVoices() ?? voices.current;
        const voice = list.find(v => v.lang.toLowerCase() === locale.toLowerCase()) ??
          list.find(v => v.lang.toLowerCase().split(/[-_]/)[0] === lang);
        if (lang === "kk" && !voice) { setMissingKk(true); throw Error(); }
        if (!synth) throw Error();
        for (const part of speechChunks([text], 180)) {
          await playback(signal, (done, fail) => {
            const u = new SpeechSynthesisUtterance(part);
            u.lang = locale;
            u.voice = voice ?? null;
            u.rate = rate;
            u.onend = done;
            u.onerror = fail;
            synth.speak(u);
          });
        }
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
  return { playing, loading, failed, missingKk, rate, setRate, speak, stop };
}
