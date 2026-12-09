"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { demos } from "../../lib/demoData";
import { ui } from "../../lib/i18n";
import { useLanguage } from "../../components/Navbar";
export default function Library() {
  const { lang } = useLanguage(),
    t = ui[lang],
    n = lang === "ru" ? 0 : 1;
  const [grade, setGrade] = useState(""),
    [subject, setSubject] = useState(""),
    [language, setLanguage] = useState("");
  const subjects = Array.from(
    new Map(demos.map((d) => [d.names[0], d.names[n]])).entries(),
  );
  const items = demos
    .filter(
      (d) =>
        (!grade ||
          grade === (d.grade <= 4 ? "1–4" : d.grade <= 7 ? "5–7" : "8–11")) &&
        (!subject || subject === d.names[0]) &&
        (!language || language === d.lang),
    )
    .sort((a, b) => a.grade - b.grade);
  return (
    <main className="wrap library">
      <div className="catalog-heading">
        <h1>{t.library}</h1>
        <p role="status">{t.materials} <strong>{items.length}</strong> / {demos.length}</p>
      </div>
      <div className="filters">
        {[
          {
            label: t.filterGrade,
            value: grade,
            set: setGrade,
            opts: ["1–4", "5–7", "8–11"].map((v) => [v, v]),
          },
          { label: t.subject, value: subject, set: setSubject, opts: subjects },
          {
            label: t.language,
            value: language,
            set: setLanguage,
            opts: [
              ["kk", "Қаз"],
              ["ru", "Рус"],
            ],
          },
        ].map((f) => (
          <label key={f.label}>
            {f.label}
            <select value={f.value} onChange={(e) => f.set(e.target.value)}>
              <option value="">{t.allFilter}</option>
              {f.opts.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="librarygrid">
        {items.map((d) => (
          <Link
            key={d.id}
            href={"/studio?demo=" + d.id}
            className="panel librarycard"
          >
            <span className="catalog-grade"><b>{d.grade}</b>{t.grade}</span>
            <div className="catalog-description">
              <span>{d.names[n]}</span>
              <h2>{d.titles[n]}</h2>
              <p lang={d.lang}>{d.text}</p>
            </div>
            <small className="catalog-language">{d.lang === "kk" ? "Қазақша" : "Русский"}</small>
            <ArrowUpRight aria-hidden="true" size={21} />
          </Link>
        ))}
      </div>
      {!items.length && (
        <p>
          {t.noMatches}{" "}
          <button
            onClick={() => {
              setGrade("");
              setSubject("");
              setLanguage("");
            }}
          >
            {t.reset}
          </button>
        </p>
      )}
    </main>
  );
}
