import type { Card } from "../lib/types";
import { ui } from "../lib/i18n";
export function WorksheetVisuals({ card }: { card: Card }) {
  const table = card.adaptedTable,
    visual = card.visualSupport;
  return (
    <>
      {table && (
        <div className="worksheet-table">
          <table>
            <caption>{table.title || ui[card.lang].table}</caption>
            <thead>
              <tr>
                {table.headers.map((h, i) => (
                  <th scope="col" key={i}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {visual && (
        <section className="visual-support">
          <h4>{ui[card.lang].visual}</h4>
          <p>{visual.description}</p>
          <ul>
            {visual.keyPoints.map((v, i) => (
              <li key={i}>{v}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
