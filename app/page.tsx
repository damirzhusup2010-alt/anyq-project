"use client";

import Link from "next/link";
import { ArrowRight, LibraryBig, Square } from "lucide-react";
import { useLanguage } from "../components/Navbar";
import { ui } from "../lib/i18n";

const lesson = {
  ru: {
    audience: "Инструмент для учителей РК",
    intro: "Превратите текст или фото задания в рабочий лист. Ученик сможет прочитать его по шагам, прослушать или выполнить на бумаге.",
    open: "Открыть кабинет учителя",
    subject: "Математика", grade: "5 класс",
    original: "Найди периметр прямоугольника со сторонами 17 и 9 см и объясни, как ты считал.",
    note: "Два действия в одной инструкции",
    steps: ["Запиши длину и ширину.", "Вычисли периметр.", "Объясни своё решение."],
    figure: "Прямоугольник длиной 17 см и шириной 9 см",
  },
  kk: {
    audience: "Қазақстан мұғалімдеріне арналған құрал",
    intro: "Мәтіннен немесе тапсырма суретінен жұмыс парағын жасаңыз. Оқушы оны қадаммен оқи алады, тыңдайды немесе қағазға орындайды.",
    open: "Мұғалім кабинетін ашу",
    subject: "Математика", grade: "5-сынып",
    original: "Қабырғалары 17 см және 9 см болатын тіктөртбұрыштың периметрін тап және қалай есептегеніңді түсіндір.",
    note: "Бір нұсқауда екі әрекет бар",
    steps: ["Ұзындығы мен енін жаз.", "Периметрін есепте.", "Шешу жолын түсіндір."],
    figure: "Ұзындығы 17 см, ені 9 см тіктөртбұрыш",
  },
};

function GeometryPlate({ label }: { label: string }) {
  return <svg className="geometry-plate" viewBox="0 0 360 160" role="img" aria-label={label}>
    <defs><pattern id="squares" width="14" height="14" patternUnits="userSpaceOnUse">
      <path d="M14 0H0V14" fill="none" stroke="#afc8b7" strokeOpacity=".29" strokeWidth=".65"/>
    </pattern></defs>
    <rect width="360" height="160" fill="url(#squares)"/>
    <g fill="none" stroke="#c4d8c7" strokeWidth=".85">
      <path d="M80 20v124m170-124v124M65 34h224M65 124h224" strokeDasharray="3 4"/>
      <path d="M80 18h170m-170-5v10m170-10v10m24 11v90m-5-90h10m-10 90h10"/>
    </g>
    <path d="M80 34h170v90H80z" fill="#c4d8c7" fillOpacity=".12" stroke="#f6eed4" strokeWidth="2"/>
    <path d="M80 114h10v10" fill="none" stroke="#f6eed4"/>
    <g fill="#f8e9b4" textAnchor="middle" fontSize="14">
      <rect x="140" y="6" width="49" height="22" fill="#214f3f"/>
      <text x="165" y="22">17 см</text><text x="302" y="83">9 см</text>
    </g>
  </svg>;
}

export default function Home() {
  const { lang } = useLanguage();
  const t = ui[lang], s = lesson[lang];
  return <main className="wrap editorial-home">
    <section className="spread">
      <div className="spread-copy">
        <p className="eyebrow">{s.audience}</p>
        <h1>{t.homeTitle}</h1>
        <p className="deck">{s.intro}</p>
        <div className="home-actions">
          <Link className="primary" href="/studio">{s.open}<ArrowRight size={18}/></Link>
          <Link className="library-link" href="/library"><LibraryBig size={18}/>{t.library}</Link>
        </div>
      </div>
      <div className="lesson-spread">
        <section className="lesson-cover">
          <div className="cover-caption"><span>{s.subject}</span><span>{s.grade}</span></div>
          <GeometryPlate label={s.figure}/>
          <div className="original-task"><strong>{t.before}</strong><p>{s.original}</p>
            <small>{s.note}</small>
          </div>
        </section>
        <section className="lesson-leaf">
          <h2>{t.after}</h2>
          <ol>{s.steps.map((step,i)=><li key={step}><span>{i+1}.</span>{step}<Square size={13} aria-hidden="true"/></li>)}</ol>
        </section>
      </div>
    </section>
    <ol className="process-strip" aria-label={t.how}>{[t.uploadStep,t.auditStep,t.printStep].map((label,i)=><li key={label}><span>0{i+1}</span>{label}</li>)}</ol>
  </main>;
}
