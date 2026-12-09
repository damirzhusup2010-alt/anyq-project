"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen } from "lucide-react";
import { createContext, useContext, useEffect, useState } from "react";

import { ui } from "../lib/i18n";
import type { Language } from "../lib/types";
const Context = createContext({
  lang: "ru" as Language,
  choose: (_l: Language) => {},
  manual: false,
});
export const useLanguage = () => useContext(Context);
export function Navigation({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<Language>("ru"),
    [manual, setManual] = useState(false);
  useEffect(() => {
    const saved = localStorage.getItem("anyq-language");
    if (saved === "ru" || saved === "kk") {
      setLang(saved);
      setManual(true);
    }
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  function choose(l: Language) {
    setLang(l);
    setManual(true);
    localStorage.setItem("anyq-language", l);
  }
  return (
    <Context.Provider value={{ lang, choose, manual }}>
      <Navbar />
      {children}
    </Context.Provider>
  );
}
export function Navbar() {
  const { lang, choose } = useLanguage(),
    t = ui[lang],
    path = usePathname();
  return (
    <header className="no-print">
      <div className="wrap bar">
        <Link className="brand" href="/">
          <BookOpen aria-hidden="true" size={27} />
          ANYQ
        </Link>
        <nav className="mainnav">
          {[
            ["/", t.home],
            ["/studio", t.studio],
            ["/library", t.library],
          ].map(([url, name]) => (
            <Link
              key={url}
              href={url}
              aria-current={path === url ? "page" : undefined}
            >
              {name}
            </Link>
          ))}
        </nav>
        <div className="langs">
          {(["kk", "ru"] as const).map((l) => (
            <button lang={l} aria-label={l === "kk" ? "Қазақша" : "Русский"} key={l} aria-pressed={l === lang} onClick={() => choose(l)}>
              {l === "kk" ? "ҚАЗ" : "РУС"}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}
