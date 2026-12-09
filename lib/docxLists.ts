const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const children = (el: Element | undefined, tag: string) =>
  el
    ? Array.from(el.children).filter(
        (c) => c.namespaceURI === word && c.localName === tag,
      )
    : [];
const val = (el: Element | undefined, attr = "val") =>
  el?.getAttributeNS(word, attr) ?? "";
const child = (el: Element | undefined, tag: string) => children(el, tag)[0];

export function docxListReader(numbering?: Document, stylesDoc?: Document) {
  const listData = numbering?.documentElement;
  const styles = children(stylesDoc?.documentElement, "style");
  const counters = new Map<string, number[]>();
  return function listPrefix(p: Element) {
    const props = child(p, "pPr");
    let spec = child(props, "numPr");
    let styleId = val(child(props, "pStyle"));
    const seen = new Set<string>();
    while (!spec && styleId && !seen.has(styleId)) {
      seen.add(styleId);
      const style = styles.find((s) => val(s, "styleId") === styleId);
      spec = child(child(style, "pPr"), "numPr");
      styleId = val(child(style, "basedOn"));
    }
    if (!spec) return "";
    const id = val(child(spec, "numId"));
    if (id === "0") return "";
    const num = children(listData, "num").find((n) => val(n, "numId") === id);
    const abs = children(listData, "abstractNum").find(
      (n) => val(n, "abstractNumId") === val(child(num, "abstractNumId")),
    );
    const level = Number(val(child(spec, "ilvl")) || 0);
    if (!num || !abs || !Number.isInteger(level) || level < 0 || level > 8)
      throw Error("export_pdf");
    const info = (i: number) => {
      const override = children(num, "lvlOverride").find(
        (l) => val(l, "ilvl") === String(i),
      );
      const lvl =
        child(override, "lvl") ??
        children(abs, "lvl").find((l) => val(l, "ilvl") === String(i));
      if (!lvl || child(lvl, "lvlRestart")) throw Error("export_pdf");
      const fmt = val(child(lvl, "numFmt"));
      const start = Number(
        val(child(override, "startOverride")) || val(child(lvl, "start")) || 1,
      );
      return { fmt, start, pattern: val(child(lvl, "lvlText")) };
    };
    const levels = counters.get(id) ?? [];
    levels.length = Math.min(levels.length, level + 1);
    for (let i = 0; i <= level; i++)
      if (levels[i] === undefined)
        levels[i] = info(i).start - (i === level ? 1 : 0);
    levels[level]++;
    counters.set(id, levels);
    const { fmt, pattern } = info(level);
    if (fmt === "bullet") return "• ";
    if (fmt === "none") return "";
    if (!pattern) throw Error("export_pdf");
    return (
      pattern.replace(/%([1-9])/g, (_, n: string) => {
        const i = Number(n) - 1,
          value = levels[i];
        if (value === undefined) throw Error("export_pdf");
        const f = info(i).fmt;
        if (f === "decimal") return String(value);
        if (f === "decimalZero") return String(value).padStart(2, "0");
        if (
          (f === "lowerLetter" || f === "upperLetter") &&
          value > 0 &&
          value <= 26
        )
          return String.fromCharCode((f === "lowerLetter" ? 96 : 64) + value);
        throw Error("export_pdf");
      }) + " "
    );
  };
}
