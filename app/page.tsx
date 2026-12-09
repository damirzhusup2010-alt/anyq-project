"use client";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useLanguage } from "../components/Navbar";
import { ui } from "../lib/i18n";

const samples = {
  ru: {
    eyebrow: "Инструмент для учителей РК",
    intro: "Разделите сложное задание на понятные шаги. Подготовьте лист для печати или отправьте ученику ссылку для чтения с озвучкой.",
    open: "Открыть кабинет учителя",
    original: "Прочитай текст о круговороте воды и объясни своими словами, как вода из озера превращается в облако и снова возвращается на землю дождём.",
    steps: ["Прочитай текст о круговороте воды.", "Объясни, как вода из озера попадает в облако.", "Расскажи, как она возвращается на землю."],
    note: "слова · двойное требование",
    caption: "Естествознание",
  },
  kk: {
    eyebrow: "Инклюзивті оқу құралы · ҚР",
    intro: "Күрделі тапсырманы түсінікті қадамдарға бөліңіз. Парақты басып шығарыңыз немесе оқушыға мәтінді тыңдап оқуға арналған сілтемені жіберіңіз.",
    open: "Мұғалім кабинетін ашу",
    original: "Судың айналымы туралы мәтінді оқып, көлдегі судың бұлтқа қалай айналатынын және жаңбыр болып жерге қалай оралатынын өз сөзіңмен түсіндір.",
    steps: ["Судың айналымы туралы мәтінді оқы.", "Көлдегі судың бұлтқа қалай айналатынын түсіндір.", "Судың жерге қалай оралатынын айт."],
    note: "сөз · қосарланған талап",
    caption: "Жаратылыстану",
  },
};
export default function Home() {
  const { lang } = useLanguage();
  const t = ui[lang], s = samples[lang];
  return <main className="wrap editorial-home">
    <section className="spread">
      <div className="spread-copy">
        <p className="eyebrow">{s.eyebrow}</p>
        <h1>{t.homeTitle}</h1>
        <p className="deck">{s.intro}</p>
        <div className="home-actions">
          <Link className="primary" href="/studio">{s.open}<ArrowRight size={17}/></Link>
          <Link className="secondary" href="/library">{t.library}</Link>
        </div>
      </div>
      <div className="specimen">
        <section className="manuscript original">
          <div className="folio"><strong>{t.before}</strong><span>{s.caption}</span></div>
          <p>{s.original}</p>
          <small className="annotation">{s.original.split(/\s+/).length} {s.note}</small>
        </section>
        <section className="manuscript revised">
          <div className="folio"><strong>{t.after}</strong><span>{t.sheet}</span></div>
          <ol>{s.steps.map((step,i)=><li key={step}><span aria-hidden="true">□</span> {i+1}. {step}</li>)}</ol>
        </section>
      </div>
    </section>
    <ol className="process-strip" aria-label={t.how}>{[t.uploadStep,t.auditStep,t.printStep].map((label,i)=><li key={label}><span>0{i+1}</span>{label}</li>)}</ol>
  </main>;
}
