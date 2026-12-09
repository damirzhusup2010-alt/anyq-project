import { worksheetReading } from "../lib/worksheetReading";
import { useWorksheetSpeech } from "./useWorksheetSpeech";
import { ExerciseFields } from "./ExerciseFields";
import { sheetMeta } from "../lib/subjects";
import { WorksheetVisuals } from "./WorksheetVisuals";
import { QRCodeSVG } from "qrcode.react";
import { useLayoutEffect, useRef } from "react";
import {
  Volume2, Loader2, Square,
  BookOpen,
  Pencil,
  Underline,
  Calculator,
  CheckCheck,
  Plus,
} from "lucide-react";
import { ui } from "../lib/i18n";
import type { Card } from "../lib/types";
function Editable({
  value,
  label,
  change,
}: {
  value: string;
  label: string;
  change: (s: string) => void;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (ref.current && ref.current.innerText !== value)
      ref.current.textContent = value;
  }, [value]);
  return (
    <span
      className="editable"
      contentEditable="plaintext-only"
      role="textbox"
      aria-label={label}
      aria-multiline
      suppressContentEditableWarning
      ref={ref}
      onInput={(e) => change(e.currentTarget.innerText)}
    />
  );
}
const icons = {
  read: BookOpen,
  write: Pencil,
  underline: Underline,
  calculate: Calculator,
  check: CheckCheck,
};
export function PrintSheet({
  card,
  set,
  sor,
  href,
  photo,
  localhost,
}: {
  card: Card;
  set: (c: Card) => void;
  sor: boolean;
  href: string;
  photo?: string;
  localhost?: boolean;
}) {
  const t = ui[card.lang];
  const speech = useWorksheetSpeech(card.lang);
  return (
    <article lang={card.lang} className={"print-sheet " + card.profile}>
      <div className="sheethead">
        <BookOpen size={23} />
        <h3>
          {card.title !== undefined ? (
            <Editable
              value={card.title}
              label={t.sheet}
              change={(title) => set({ ...card, title })}
            />
          ) : (
            t.sheet
          )}
        </h3>
        {href && (
          <figure
            className="sheetqr"
            style={{ width: "28mm" }}
          >
            <QRCodeSVG value={href} level="M" marginSize={4} size={160} />
            <figcaption>{t.qr}</figcaption>
          </figure>
        )}
      </div>
      {sheetMeta(card, card.lang) && <p>{sheetMeta(card, card.lang)}</p>}
      <div className="reader-tools no-print">
        <button onClick={() => speech.playing ? speech.stop() : speech.speak(worksheetReading(card, t.sheet))}>
          {speech.loading ? <Loader2 className="speech-loader" size={16}/> : speech.playing ? <Square size={16}/> : <Volume2 size={16}/>}
          {speech.playing ? t.stop : t.listen}
        </button>
        <label>{t.rate} <select value={speech.rate} onChange={e => { speech.stop(); speech.setRate(Number(e.target.value)); }}>
          <option value={1}>1.0×</option><option value={0.8}>0.8×</option>
        </select></label>
        {speech.failed && <p role="status">{t.noVoice}</p>}
      </div>
      {localhost && href && (
        <aside className="hostnote no-print">
          {t.localhost}{" "}
          <a href={href} target="_blank" rel="noreferrer">
            {t.newTab}
          </a>
        </aside>
      )}
      {photo && <img className="worksheet-photo" src={photo} alt={t.photo} />}

      {(["learningGoal", "adaptedText"] as const)
        .filter((key) => card[key] !== undefined)
        .map((key) => (
          <div key={key}>
            <h4>{key === "learningGoal" ? t.goal : t.passage}</h4>
            <Editable
              value={card[key] ?? ""}
              label={key === "learningGoal" ? t.goal : t.passage}
              change={(v) => set({ ...card, [key]: v })}
            />
          </div>
        ))}
      <WorksheetVisuals card={card} />
      {card.steps.length > 0 && <h4>{t.steps}</h4>}
      <ol>
        {card.steps.map((step, i) => {
          const Icon = icons[step.action];
          return (
            <li key={i}>
              <div className="step">
                <span className="num">{i + 1}</span>
                {(card.profile === "multistep" || card.level === 2) && (
                  <Icon size={16} aria-label={t[step.action]} />
                )}
                {card.profile === "multistep" && (
                  <input type="checkbox" aria-label={t.check + " " + (i + 1)} />
                )}
                <button className="no-print" aria-label={t.speak + " " + (i+1)} onClick={() => speech.speak([step.text, step.hint || ""])}><Volume2 size={16}/></button>
                <Editable
                  label={t.steps + " " + (i + 1)}
                  value={step.text}
                  change={(text) =>
                    set({
                      ...card,
                      steps: card.steps.map((v, j) =>
                        i === j ? { ...v, text } : v,
                      ),
                    })
                  }
                />
              </div>
              {step.hint !== undefined && (
                <div className="stephint">
                  <Editable
                    label={t.stepHint}
                    value={step.hint}
                    change={(hint) =>
                      set({
                        ...card,
                        steps: card.steps.map((v, j) =>
                          i === j ? { ...v, hint } : v,
                        ),
                      })
                    }
                  />
                </div>
              )}
              {card.profile === "multistep" && step.action !== "read" && (
                <div className="answerbox" />
              )}
            </li>
          );
        })}
      </ol>
      {card.glossary.length > 0 && (
        <>
          <h4>{t.glossary}</h4>
          {card.glossary.map((g, i) => (
            <div key={i} className="gloss">
              {(["term", "meaning"] as const).map((key) => (
                <Editable
                  key={key}
                  label={key === "term" ? t.term : t.definition}
                  value={g[key]}
                  change={(value) =>
                    set({
                      ...card,
                      glossary: card.glossary.map((v, j) =>
                        i === j ? { ...v, [key]: value } : v,
                      ),
                    })
                  }
                />
              ))}
            </div>
          ))}
        </>
      )}
      {(["example", "template"] as const)
        .filter((k) =>
          k === "example"
            ? !!card.example || card.profile === "fatigue" || card.level === 2
            : card.level === 2,
        )
        .map((k) => (
          <div key={k}>
            <h4>{k === "example" ? t.example : t.answer}</h4>
            <Editable
              value={card[k]}
              label={k === "example" ? t.example : t.answer}
              change={(v) => set({ ...card, [k]: v })}
            />
          </div>
        ))}
      {card.exercises?.length ? card.exercises.map((q,i)=><ExerciseFields key={i} q={q} lang={card.lang} index={i}/>) : <div className="answerbox ruled" />}
      {sor && (
        <>
          <h4>{t.descriptors}</h4>
          {card.descriptors.map((d, i) => (
            <div className="descriptor" key={i}>
              <Editable
                value={d.text}
                label={t.descriptors}
                change={(text) =>
                  set({
                    ...card,
                    descriptors: card.descriptors.map((v, j) =>
                      i === j ? { ...v, text } : v,
                    ),
                  })
                }
              />
              <input
                className="no-print"
                type="number"
                min="0"
                step="1"
                aria-label={t.points + " " + (i + 1)}
                value={d.points}
                onChange={(e) =>
                  set({
                    ...card,
                    descriptors: card.descriptors.map((v, j) =>
                      i === j ? { ...v, points: Number(e.target.value) } : v,
                    ),
                  })
                }
              />
              <span className="paperonly">{d.points}</span>
            </div>
          ))}
          <button
            className="add no-print"
            onClick={() =>
              set({
                ...card,
                descriptors: [
                  ...card.descriptors,
                  { text: t.newDescriptor, points: 1 },
                ],
              })
            }
          >
            <Plus size={15} />
            {t.add}
          </button>
        </>
      )}
    </article>
  );
}
