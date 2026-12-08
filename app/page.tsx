"use client";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  Images,
  Activity,
  QrCode,
  Ruler,
} from "lucide-react";
import { useLanguage } from "../components/Navbar";
import { ui } from "../lib/i18n";
export default function Home() {
  const { lang } = useLanguage(),
    t = ui[lang];
  return (
    <main className="wrap landing">
      <section className="hero landing-hero">
        <div>
          <h1>{t.homeTitle}</h1>
          <p>{t.homeIntro}</p>
          <div className="home-actions">
            <Link className="primary" href="/studio">
              {t.studio}
              <ArrowUpRight size={18} />
            </Link>
            <Link className="secondary" href="/library">
              <BookOpen size={17} />
              {t.library}
            </Link>
          </div>
        </div>
        <div className="illustration" aria-hidden>
          <div className="notebook back" />
          <div className="notebook front">
            <i />
            <i />
            <i />
            <i />
          </div>
          <Ruler className="ruler" size={86} />
          <div className="pencil" />
        </div>
      </section>
      <h2>{t.how}</h2>
      <ol className="howgrid">
        {[
          { Icon: Images, label: t.uploadStep },
          { Icon: Activity, label: t.auditStep },
          { Icon: QrCode, label: t.printStep },
        ].map(({ Icon, label }, i) => (
          <li key={label}>
            <Icon size={27} />
            <strong>
              {i + 1}. {label}
            </strong>
          </li>
        ))}
      </ol>
    </main>
  );
}
