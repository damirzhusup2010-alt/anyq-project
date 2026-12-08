"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Language } from "../lib/types";

export function useWorksheetSpeech(lang: Language, demoAudioUrl?: string) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [rate, setRate] = useState(1);
  const active = useRef<AbortController | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [recording, setRecording] = useState("");
  useEffect(() => {
    setRecording("");
    if (!demoAudioUrl || !/^\/audio\/[a-z0-9_-]+\.mp3$/i.test(demoAudioUrl))
      return;
    const ctl = new AbortController();
    fetch(demoAudioUrl, { method: "HEAD", signal: ctl.signal })
      .then((r) => {
        if (
          !ctl.signal.aborted &&
          r.ok &&
          r.headers.get("content-type")?.startsWith("audio/")
        )
          setRecording(demoAudioUrl);
      })
      .catch(() => {});
    return () => ctl.abort();
  }, [demoAudioUrl]);
  const stop = useCallback(() => {
    active.current?.abort();
    active.current = null;
    window.speechSynthesis?.cancel();
    audio.current?.pause();
    audio.current = null;
    setPlaying(false);
  }, []);
  useEffect(() => {
    const synth = window.speechSynthesis;
    const update = () => {
      setVoices(synth?.getVoices() ?? []);
      setLoaded(true);
    };
    update();
    synth?.addEventListener("voiceschanged", update);
    return () => {
      synth?.removeEventListener("voiceschanged", update);
      stop();
    };
  }, [stop, lang]);
  const locale = lang === "kk" ? "kk-KZ" : "ru-RU";
  const voice =
    voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase()) ??
    voices.find((v) => v.lang.toLowerCase().split(/[-_]/)[0] === lang);
  async function speak(lines: string[], whole = false) {
    stop();
    setFailed(false);
    setPlaying(true);
    const controller = new AbortController();
    active.current = controller;
    const signal = controller.signal;
    // Small utterances avoid platform limits and allow cancellation between steps.
    const chunks = lines
      .flatMap(
        (line) => line.match(/[\s\S]{1,180}(?:\s|$)|[\s\S]{1,180}/gu) ?? [],
      )
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      if (whole && recording) {
        const player = new Audio(recording);
        audio.current = player;
        player.playbackRate = rate;
        try {
          await new Promise<void>((resolve, reject) => {
            signal.addEventListener("abort", () => reject(new Error()), {
              once: true,
            });
            player.onended = () => resolve();
            player.onerror = () => reject(new Error());
            player.play().catch(reject);
          });
          return;
        } catch {
          signal.throwIfAborted();
          setRecording("");
        }
      }
      for (const text of chunks) {
        signal.throwIfAborted();
        if (window.speechSynthesis && (voice || lang === "ru")) {
          await new Promise<void>((resolve, reject) => {
            const u = new SpeechSynthesisUtterance(text);
            u.lang = locale;
            u.voice = voice ?? null;
            u.rate = rate;
            const abort = () => reject(new Error());
            signal.addEventListener("abort", abort, { once: true });
            u.onend = () => {
              signal.removeEventListener("abort", abort);
              resolve();
            };
            u.onerror = () => {
              signal.removeEventListener("abort", abort);
              reject(new Error());
            };
            window.speechSynthesis.speak(u);
          });
        } else throw new Error();
      }
    } catch {
      if (!signal.aborted) setFailed(true);
    } finally {
      if (active.current === controller) {
        active.current = null;
        setPlaying(false);
      }
    }
  }
  return {
    rate,
    setRate,
    playing,
    failed,
    missingKk: loaded && lang === "kk" && !voice && !recording,
    speak,
    stop,
  };
}
