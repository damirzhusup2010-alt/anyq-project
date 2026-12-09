"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  BookOpenText,
  Check,
  ClipboardList,
  ExternalLink,
  FileText,
  Glasses,
  Globe2,
  Layers3,
  ListOrdered,
  PencilLine,
  Printer,
  ShieldCheck,
  SlidersHorizontal,
  Timer,
} from "lucide-react";
import { PhotoInput } from "../../components/PhotoInput";
import { useLanguage } from "../../components/Navbar";
import { analyze, cardText } from "../../lib/analyzer";
import { subjects } from "../../lib/subjects";
import { demos } from "../../lib/demoData";
import { ui } from "../../lib/i18n";
import { kinds, labels, type Kind, validExercise } from "../../lib/exercises";
import { classroom } from "../../lib/classroom";
import { ExerciseEditor } from "../../components/ExerciseFields";
import { SheetDelivery, type Publication } from "../../components/SheetDelivery";
import type {
  AdaptResult,
  Grade,
  Input,
  Card,
  Profile,
} from "../../lib/types";
import { MetricsComparison } from "../../components/MetricsComparison";
import { PrintSheet } from "../../components/PrintSheet";
const initial: Input = {
  text: "",
  profile: "decoding",
  level: 1,
  sor: false,
  grade: "5-11",
};
const serverIssues = ["unread", "configuration", "timeout", "quota", "provider_busy", "local_rate_limit", "budget_unavailable", "upstream", "invalid_input", "invalid_output", "blocked"] as const;
type AdaptIssue = typeof serverIssues[number] | "tooLarge" | "network";
function readIssue(code:unknown, status:number):AdaptIssue {
  if (status === 413) return "tooLarge";
  if (status === 504) return "timeout";
  return serverIssues.find(issue => issue === code) ?? "upstream";
}
const profiles = {
  decoding: BookOpenText,
  multistep: ListOrdered,
  fatigue: Timer,
  low_vision: Glasses,
};

export default function Studio() {
  const { lang } = useLanguage();
  const [photo, setPhoto] = useState(""),
    [printedPhoto, setPrintedPhoto] = useState(""),
    [include, setInclude] = useState(false),
    [message, setMessage] = useState<AdaptIssue | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [pages,setPages]=useState<string[]>([]);
  const pdf = photo.startsWith("data:application/pdf;");
  const [original, setOriginal] = useState(initial.text);
  const [photoVersion, setPhotoVersion] = useState(0);
  const [input, setInput] = useState(initial);
  const [source, setSource] = useState(initial);
  const [grade, selectGrade] = useState("");
  const [subject, selectSubject] = useState("");
  const [custom, setCustom] = useState("");
  const chosenSubject = (subject === "other" ? custom.trim() : subject) || undefined;
  const [material, setCard] = useState<Card>({lang:"ru",profile:initial.profile,level:initial.level,steps:[],glossary:[],descriptors:[],example:"",template:""});
  const card = useMemo(() => ({ ...material, grade: Number(grade) || undefined, subject: chosenSubject }), [material, grade, chosenSubject]);
  const [exerciseKind,setExerciseKind]=useState<Kind | "">("");
  const [delivery,setDelivery]=useState("paper");
  const [publication,setPublication]=useState<Publication>();
  const published=publication?.source===card && publication.mode===delivery ? publication : undefined;
  const href=published?.url ?? "";
  const cx=classroom[lang];
  const [completed,setCompleted]=useState(false);
  const [retrySeconds,setRetrySeconds]=useState(0);
  const [reference,setReference]=useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setOrigin(window.location.origin);
    const demoId = new URLSearchParams(location.search).get("demo");
    const index = demos.findIndex((d) => d.id === demoId);
    if (index >= 0) loadDemo(index);
    return () => active.current?.abort();
  }, []);
  const t = ui[lang];
  async function adapt(next: Input) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setMessage(null);
    setCompleted(false);
    setReference("");
    setRetrySeconds(0);
    let timedOut = false;
    const timer = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, photo ? 103_000 : 85_000);
    let result: AdaptResult;
    try {
      const body = JSON.stringify({
        text: next.text,
        barrier: next.profile,
        supportLevel: next.level,
        isSor: next.sor,
        grade: Number(grade) || undefined,
        subject: chosenSubject,
        gradeGroup: next.grade,
        uiLang: lang,
        exerciseKind:exerciseKind || undefined,
        pdf: pdf ? photo.split(",")[1] : undefined,
        pages: pages.length ? pages.map(v=>v.split(",")[1]) : undefined,
        image: !pdf && !pages.length && photo ? photo.split(",")[1] : undefined,
      });
      if (new Blob([body]).size >= 4000000) {
        setMessage("tooLarge");
        setBusy(false);
        return;
      }
      const res = await fetch("/api/adapt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setReference(res.headers.get("x-anyq-request-id")?.slice(0,8) ?? "");
      const data = await res.json().catch(() => null);
      if (controller.signal.aborted) {
        if (timedOut && active.current === controller) setMessage("timeout");
        return;
      }
      if (!res.ok || data?.mode !== "ai" || !data.card) {
        if(data?.error==="local_rate_limit") setRetrySeconds(Number(res.headers.get("retry-after")) || 0);
        setMessage(readIssue(data?.error, res.status));
        return;
      }
      result = data;
    } catch {
      if (timedOut && active.current === controller) setMessage("timeout");
      else if (!controller.signal.aborted) setMessage("network");
      return;
    } finally {
      window.clearTimeout(timer);
      if (active.current === controller) setBusy(false);
    }
    if (controller.signal.aborted) return;
    setCard(result.card);
    setOriginal(result.sourceText ?? next.text);
    setPrintedPhoto(photo);
    setCompleted(true);
    setSource(next);
    setBusy(false);
  }
  function loadDemo(i: number) {
    setPreparing(false);
    const d = demos[i];
    selectGrade(String(d.grade));
    selectSubject(d.names[0] in subjects ? d.names[0] : "other");
    setCustom(d.names[0]);
    const next = {
      profile: d.profile,
      level: d.level,
      text: d.text,
      sor: d.sor,
      grade: d.band,
    };
    setInput(next);
    active.current?.abort();
    setBusy(false);
    setSource(next);
    setPages([]);
    setPhoto("");
    setPhotoVersion((v) => v + 1);
    setInclude(false);
    setPrintedPhoto("");
    setOriginal(d.text);
    setMessage(null);
    setCompleted(false);
  }
  const before = analyze(original, source.sor, source.grade);
  const after = analyze(
    [
      card.adaptedText,
      card.visualSupport?.description,
      ...(card.visualSupport?.keyPoints ?? []),
      ...(card.adaptedTable?.rows.flat() ?? []),
      card.learningGoal,
      cardText(card),
      ...card.steps.map((s) => s.hint),
    ]
      .filter(Boolean)
      .join("\n"),
    source.sor,
    source.grade,
    card.descriptors,
    card.lang,
  );
  return (
    <>
      <main className="wrap workshop">
        <div className="hero no-print">
          <div>
            <h1>{t.title}</h1>
            <p>{t.intro}</p>
          </div>

        </div>
        <div className="columns">
          <div className="left no-print">
            <section className="panel">
              <div className="panelhead">
                <span className="iconbox lavender">
                  <FileText size={22} />
                </span>
                <h2>{t.input}</h2>
              </div>
              <div className="formbody">
                <label className="field">
                  <span>{t.text}</span>
                  <textarea
                    maxLength={80000}
                    value={input.text}
                    placeholder={t.placeholder}
                    onChange={(e) =>
                      setInput({ ...input, text: e.target.value })
                    }
                  />
                </label>
                <PhotoInput
                  key={photoVersion}
                  lang={lang}
                  onPreparing={setPreparing}
                  onClearText={(previous,replacingDocument)=>setInput(v=>replacingDocument || v.text===previous ? {...v,text:""} : v)}
                  onText={(text) => setInput((v) => ({ ...v, text }))}
                  photo={photo}
                  onChange={(v,p) => {
                    setPages(p ?? []);
                    active.current?.abort();
                    setBusy(false);
                    setPhoto(v);
                    setCompleted(false);
                    setReference("");
                    setRetrySeconds(0);
                    setMessage(null);
                    if (v) setInput((current) => demos.some((d) => d.text === current.text)
                      ? { ...current, text: "" } : current);
                  }}
                />
                {(photo.startsWith("data:image/") || printedPhoto.startsWith("data:image/")) && (
                  <label className="photocheck">
                    <input
                      type="checkbox"
                      checked={include}
                      onChange={(e) => setInclude(e.target.checked)}
                    />
                    {t.includePhoto}
                  </label>
                )}
                <div className="subject-fields">
                  <label>{lang === "kk" ? "Сынып" : "Класс"}
                    <select value={grade} onChange={e => {
                      selectGrade(e.target.value);
                      if (e.target.value) setInput(v => ({ ...v, grade: Number(e.target.value) <= 4 ? "2-4" : "5-11" }));
                    }}>
                      <option value="">{lang === "kk" ? "Көрсетпеу" : "Не указывать"}</option>
                      {Array.from({length:11}, (_, i) => <option key={i+1}>{i+1}</option>)}
                    </select>
                  </label>
                  <label>{t.subject}
                    <select value={subject} onChange={e => selectSubject(e.target.value)}>
                      <option value="">{lang === "kk" ? "Көрсетпеу" : "Не указывать"}</option>
                      {Object.entries(subjects).map(([ru, kk]) => <option key={ru} value={ru}>{lang === "kk" ? kk : ru}</option>)}
                      <option value="other">{lang === "kk" ? "Басқа пән" : "Другой предмет"}</option>
                    </select>
                  </label>
                  {subject === "other" && <label>{lang === "kk" ? "Пән атауы" : "Название предмета"}
                    <input value={custom} maxLength={100} onChange={e => setCustom(e.target.value)} />
                  </label>}
                </div>
                <label className="exercise-kind">{cx.format}<select value={exerciseKind} onChange={e=>setExerciseKind(e.target.value as Kind | "")}>
                  <option value="">{cx.auto}</option>{kinds.map(k=><option key={k} value={k}>{labels[lang][k]}</option>)}
                </select></label>
                {input.sor && <p className="hint">{t.rubricHint}</p>}
              </div>
            </section>
            <section className="panel">
              <div className="panelhead">
                <span className="iconbox cream">
                  <SlidersHorizontal size={22} />
                </span>
                <h2>{t.settings}</h2>
              </div>
              <div className="formbody">
                <h3 className="label">{t.profile}</h3>
                <div className="profilegrid">
                  {(Object.keys(profiles) as Profile[]).map((p) => {
                    const Icon = profiles[p];
                    return (
                      <button
                        key={p}
                        aria-pressed={input.profile === p}
                        onClick={() => setInput({ ...input, profile: p })}
                      >
                        <Icon size={19} />
                        {t[p]}
                        <span className="radio">
                          {input.profile === p && <Check size={10} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <h3 className="label">{t.support}</h3>
                <div className="levels">
                  {([1, 2] as const).map((l) => (
                    <button
                      key={l}
                      aria-pressed={input.level === l}
                      onClick={() => setInput({ ...input, level: l })}
                    >
                      <b>{l}</b>
                      {l === 1 ? t.one : t.two}
                    </button>
                  ))}
                </div>
                <div className="mode">
                  <label>
                    <input
                      type="checkbox"
                      checked={input.sor}
                      onChange={(e) =>
                        setInput({ ...input, sor: e.target.checked })
                      }
                    />
                    {t.mode}
                  </label>
                  {input.sor && !grade && (
                    <label>
                      {t.band}
                      <select
                        value={input.grade}
                        onChange={(e) =>
                          setInput({ ...input, grade: e.target.value as Grade })
                        }
                      >
                        <option value="2-4">2–4</option>
                        <option value="5-11">5–11</option>
                      </select>
                    </label>
                  )}
                </div>
                {busy && <p className="hint" role="status">{photo ? t.readingFile : t.loading} <button type="button" onClick={()=>{active.current?.abort();setBusy(false);}}>{t.cancelRequest}</button></p>}
                {message && (
                  <p className="hint" role="status">
                    {t[message]} {message==="local_rate_limit" && retrySeconds>0 && <span>{retrySeconds} {lang==="kk" ? "секунд" : "сек."}</span>} {reference && <small>({reference})</small>}
                  </p>
                )}
                <button
                  className="primary"
                  disabled={busy || preparing || (!input.text.trim() && !photo)}
                  onClick={() => adapt(input)}
                >
                  {busy ? (photo ? t.readingFile : t.loading) : t.adapt}
                  <ArrowRight size={18} />
                </button>
              </div>
            </section>
          </div>
          <div className="right">
            <MetricsComparison before={before} after={after} lang={lang} />
            <section className="panel result">
              <div className="panelhead no-print">
                <span className="iconbox peach">
                  <ClipboardList size={22} />
                </span>
                <h2>{t.preview}</h2>
                <span className="a4">A4</span>
              </div>
              <div className="sheetwrap">
                <p className="editnote no-print">
                  <PencilLine size={15} />
                  {t.edit}
                </p>
                {completed && <div className="modebadge no-print" role="status">{t.ai}</div>}
                <div className="no-print"><ExerciseEditor qs={card.exercises??[]} lang={lang} change={exercises=>setCard({...material,lang: material.steps.length ? material.lang : lang,exercises})}/></div>
                <PrintSheet
                  photo={include && printedPhoto.startsWith("data:image/") ? printedPhoto : undefined}
                  localhost={
                    !!origin &&
                    ["localhost", "127.0.0.1"].includes(
                      new URL(origin).hostname,
                    )
                  }
                  card={card}
                  href={href}
                  set={(c) => {
                    active.current?.abort();
                    setBusy(false);
                    setCard({ ...c, demoAudioUrl: undefined });
                  }}
                  sor={source.sor}
                />
              </div>
              <div className="printbar no-print">
                <SheetDelivery card={card} lang={lang} mode={delivery} setMode={setDelivery} published={published} onPublish={setPublication}/>
                {(input !== source || photo !== printedPhoto) && (
                  <p role="status">{t.pending}</p>
                )}
                {href && (
                  <a
                    className="readerlink"
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink size={16} />
                    {t.openReader}
                  </a>
                )}
                <button disabled={!!card.exercises?.some(q=>!validExercise(q)) || (delivery!=="paper" && !published)} onClick={() => window.print()}>
                  <Printer size={17} />
                  {t.print}
                </button>
              </div>
            </section>
          </div>
        </div>
      </main>
      <footer className="wrap no-print">
        <ShieldCheck size={16} />
        {t.privacy}
      </footer>
    </>
  );
}
