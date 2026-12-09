import {
  Activity,
  ArrowRight,
  WholeWord,
  ListChecks,
  Braces,
  ClipboardCheck,
} from "lucide-react";
import { ui } from "../lib/i18n";
import type { Language } from "../lib/types";
import type { analyze } from "../lib/analyzer";
type Result = ReturnType<typeof analyze>;
export function MetricsComparison({
  before,
  after,
  lang,
}: {
  before: Result;
  after: Result;
  lang: Language;
}) {
  const t = ui[lang];
  const format = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const rows = [
    {
      Icon: WholeWord,
      alerts: [before.overload, after.overload],
      title: t.asl,
      values: [before, after].map((m) => format.format(m.avgSentenceLength)),
    },
    {
      Icon: ListChecks,
      alerts: [before, after].map(m => m.doubleRequirements.length > 0),
      title: t.double,
      values: [before, after].map((m) => m.doubleRequirements.length),
    },
    {
      Icon: Braces,
      title: t.complex,
      values: [before, after].map(
        (m) => format.format(m.complexWordsRatio * 100) + "%",
      ),
    },
  ];
  return (
    <section className="panel audit no-print">
      <div className="panelhead">
        <span className="iconbox mint">
          <Activity size={22} />
        </span>
        <h2>{t.audit}</h2>
      </div>
      <table>
        <thead>
          <tr>
            <th aria-label={t.audit}></th>
            <th>{t.before}</th>
            <th>
              <ArrowRight size={15} />
            </th>
            <th>{t.after}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ Icon, title, values, alerts }) => (
            <tr key={title}>
              <th scope="row">
                <span>
                  <Icon size={17} />
                  {title}
                </span>
              </th>
              <td><span className={alerts?.[0] ? "metric-warn" : undefined}>{values[0]}</span></td>
              <td>→</td>
              <td>
                <b className={alerts?.[1] ? "metric-warn" : undefined}>{values[1]}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className={after.sorValidation?.status === "warning" ? "auditfoot score-warning" : "auditfoot"}>
        <ClipboardCheck size={16} />
        <strong>{t.score}</strong>
        {after.sorValidation && before.sorValidation ? (
          <span>
            {[before.sorValidation, after.sorValidation]
              .map(
                (v) => v.total + " · " + (v.status === "ok" ? t.ok : t.warning),
              )
              .join(" → ")}{" "}
            ({t.norm} 7–{after.sorValidation.max})
          </span>
        ) : (
          <span>{t.off}</span>
        )}
      </div>
    </section>
  );
}
