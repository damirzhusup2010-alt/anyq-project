"use client";
import { useEffect, useState } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Focus,
  Settings2,
  Loader2,
  Volume2,
  Square,
} from "lucide-react";
import { worksheetReading } from "../../lib/worksheetReading";
import { sheetMeta } from "../../lib/subjects";
import { WorksheetVisuals } from "../../components/WorksheetVisuals";
import { useLanguage } from "../../components/Navbar";
import { ui } from "../../lib/i18n";
import { decodeWorksheetFromUrl, worksheetHref } from "../../lib/shareUrl";
import { fallbackAdapt } from "../../lib/analyzer";
import { demos } from "../../lib/demoData";
import type { Card, Language } from "../../lib/types";
import { useWorksheetSpeech } from "../../components/useWorksheetSpeech";
import "./reader.css";

function Reader({ card }: { card: Card }) {
  const nav = useLanguage();
  const t = ui[nav.manual ? nav.lang : card.lang];
  const [theme, setTheme] = useState(
    card.profile === "low_vision" ? "contrast" : "creamBg",
  );
  const [size, setSize] = useState(card.profile === "low_vision" ? 26 : 20);
  const [spacing, setSpacing] = useState(1.6);
  const [focus, setFocus] = useState(false);
  const [current, setCurrent] = useState(0);
  const [done, setDone] = useState(() => card.steps.map(() => false));
  const count = done.filter(Boolean).length;
  const speech = useWorksheetSpeech(card.lang);
  const all = worksheetReading(card, t.sheet);
  function next() {
    const marked = done.map((v, i) => i === current || v);
    setDone(marked);
    const unfinished = marked.findIndex((v, i) => !v && i > current);
    const target = unfinished >= 0 ? unfinished : marked.indexOf(false);
    if (target < 0) setFocus(false);
    else setCurrent(target);
  }
  return (
    <main className={"reader-page reader-" + theme}>
      <div className="reader-shell">
        <div className="reader-brand">
          <BookOpen />
          {t.reader}
        </div>
        <h1>{card.title || t.sheet}</h1>
        {sheetMeta(card, card.lang) && <p className="reader-meta">{sheetMeta(card, card.lang)}</p>}
        <label className="progress-label">
          {count === done.length ? t.finished : t.progress}
          <strong>
            {count} / {done.length}
          </strong>
          <progress max={done.length} value={count} />
        </label>
        <details className="reader-settings">
          <summary>
            <Settings2 size={18} />
            {t.reading}
          </summary>
          <div className="settings-grid">
            <label>
              {t.background}
              <select value={theme} onChange={(e) => setTheme(e.target.value)}>
                {(["white", "creamBg", "mintBg", "contrast"] as const).map(
                  (k) => (
                    <option value={k} key={k}>
                      {t[k]}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label>
              {t.size} · {size} px
              <input
                type="range"
                min="16"
                max="28"
                value={size}
                onChange={(e) => setSize(Number(e.target.value))}
              />
            </label>
            <label>
              {t.spacing} · {spacing}
              <input
                type="range"
                min="1.2"
                max="2.4"
                step="0.1"
                value={spacing}
                onChange={(e) => setSpacing(Number(e.target.value))}
              />
            </label>
            <label>
              {t.rate}
              <select
                value={speech.rate}
                onChange={(e) => {
                  speech.stop();
                  speech.setRate(Number(e.target.value));
                }}
              >
                <option value="0.8">0.8×</option>
                <option value="1">1.0×</option>
              </select>
            </label>
          </div>
        </details>
        <div className="reader-tools">
          <button
            aria-pressed={focus}
            onClick={() => {
              if (!focus) setCurrent(Math.max(0, done.indexOf(false)));
              setFocus(!focus);
            }}
          >
            <Focus />
            {t.focus}
          </button>
          <button
            onClick={() =>
              speech.playing ? speech.stop() : speech.speak(all)
            }
          >
            {speech.loading ? <Loader2 className="speech-loader" /> : speech.playing ? <Square /> : <Volume2 />}
            {speech.playing ? t.stop : t.listen}
          </button>
        </div>
        {speech.failed ? (
          <p role="status">{speech.missingKk ? t.noKk : t.noVoice}</p>
        ) : (
          speech.missingKk && <p className="voice-note">{t.noKk}</p>
        )}
        <article
          lang={card.lang}
          style={{ fontSize: size, lineHeight: spacing }}
        >
          {card.learningGoal && (
            <section>
              <h2>{t.goal}</h2>
              <p>{card.learningGoal}</p>
            </section>
          )}
          {card.adaptedText && (
            <section>
              <h2>{t.passage}</h2>
              <p>{card.adaptedText}</p>
            </section>
          )}
          <WorksheetVisuals card={card} />
          <h2>{t.steps}</h2>
          <ol className="reader-steps">
            {card.steps.map((step, i) => (
              <li
                key={i}
                aria-current={focus && current === i ? "step" : undefined}
                className={focus && current !== i ? "dimmed" : ""}
              >
                <label>
                  <input
                    type="checkbox"
                    aria-label={t.check + " " + (i + 1)}
                    checked={done[i]}
                    onChange={() => {
                      setDone(done.map((v, j) => (i === j ? !v : v)));
                      if (focus) setCurrent(i);
                    }}
                  />
                  <span>
                    <strong>{i + 1}. </strong>
                    {step.text}
                    {step.hint && <small>{step.hint}</small>}
                  </span>
                </label>
                <button
                  className="sound"
                  aria-label={t.speak + " " + (i + 1)}
                  onClick={() => {
                    if (focus) setCurrent(i);
                    speech.speak([step.text, step.hint || ""]);
                  }}
                >
                  <Volume2 size={18} />
                </button>
                {focus && current === i && (
                  <div className="focus-nav">
                    <button
                      disabled={i === 0}
                      onClick={() => setCurrent(i - 1)}
                    >
                      <ChevronLeft />
                      {t.back}
                    </button>
                    <button onClick={next}>
                      {i === done.length - 1 ? t.finish : t.next}
                      <ChevronRight />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ol>
          {card.glossary.length > 0 && (
            <section>
              <h2>{t.glossary}</h2>
              {card.glossary.map((g, i) => (
                <details key={i} className="reader-term">
                  <summary>{g.term}</summary>
                  <p>{g.meaning}</p>
                </details>
              ))}
            </section>
          )}
          {card.example && (
            <section>
              <h2>{t.example}</h2>
              <p>{card.example}</p>
            </section>
          )}
          {card.template && (
            <section>
              <h2>{t.answer}</h2>
              <p>{card.template}</p>
            </section>
          )}
          {card.descriptors.length > 0 && (
            <section>
              <h2>{t.descriptors}</h2>
              {card.descriptors.map((d, i) => (
                <p key={i}>
                  {d.text} · {d.points}
                </p>
              ))}
            </section>
          )}
        </article>
      </div>
    </main>
  );
}
export default function View() {
  const [card, setCard] = useState<Card | null | undefined>(undefined);
  const nav = useLanguage();
  const [lang, setLang] = useState<Language>("ru");
  useEffect(() => {
    function readLocation() {
      const url = new URL(window.location.href);
      const parsed = decodeWorksheetFromUrl((url.searchParams.get("d") ?? "") + url.hash.slice(1));
      setLang(parsed?.lang ?? (navigator.language.startsWith("kk") ? "kk" : "ru"));
      setCard(parsed);
    }
    readLocation();
    window.addEventListener("hashchange", readLocation);
    return () => window.removeEventListener("hashchange", readLocation);
  }, []);
  const interfaceLang = nav.manual ? nav.lang : lang;
  useEffect(() => {
    document.documentElement.lang = interfaceLang;
    document.title = "ANYQ · " + ui[interfaceLang].reader;
  }, [interfaceLang]);
  if (card === undefined) return null;
  if (card) return <Reader key={window.location.href} card={card} />;
  const t = ui[nav.manual ? nav.lang : lang];
  return (
    <main className="reader-page reader-empty">
      <div className="reader-shell">
        <div className="reader-brand">
          <BookOpen />
          {t.reader}
        </div>
        <h1>{t.badLink}</h1>
        <p>{t.badText}</p>
        <button
          className="reader-demo"
          onClick={() => {
            const d = demos[(nav.manual ? nav.lang : lang) === "kk" ? 1 : 0];
            const demo = fallbackAdapt({
              text: d.text,
              profile: "decoding",
              level: 2,
              sor: d.sor,
              grade: d.band,
            });
            window.location.assign(
              worksheetHref(
                { ...demo, demoAudioUrl: d.demoAudioUrl },
                process.env.NEXT_PUBLIC_SITE_URL || location.origin,
              ),
            );
          }}
        >
          {t.demo}
        </button>
      </div>
    </main>
  );
}
