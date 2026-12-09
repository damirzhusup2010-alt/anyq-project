import { docxListReader } from "./docxLists";
import type { PDFPageProxy } from "pdfjs-dist";

type ParsedPdf = {
  pages: string[];
  preview: string[];
  text?: string;
  native?: boolean;
};
async function renderPage(page: PDFPageProxy, budget: number) {
  const base = page.getViewport({ scale: 1 });
  for (const edge of [2200, 1600, 1250]) {
    const viewport = page.getViewport({
      scale: Math.min(3, edge / Math.max(base.width, base.height)),
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    try {
      await page.render({ canvas, viewport }).promise;
      for (const quality of [0.9, 0.78, 0.65]) {
        const url = canvas.toDataURL("image/jpeg", quality);
        if (url.startsWith("data:image/jpeg;") && url.length <= budget)
          return url;
      }
    } finally {
      canvas.width = canvas.height = 1;
    }
  }
  throw Error("split");
}

// Only use the text path when every page has a simple horizontal text layer.
// Scans, illustrations, equations with vertical placement and uncertain layouts retain their original page images.
export async function readPdf(
  file: File,
  signal: AbortSignal,
): Promise<ParsedPdf> {
  if (
    file.size > 24_000_000 ||
    !(await file.slice(0, 1024).text()).includes("%PDF-")
  )
    throw Error();
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  signal.throwIfAborted();
  const task = pdfjs.getDocument({
    data: await file.arrayBuffer(),
    useSystemFonts: true,
  });
  const cancel = () => {
    void task.destroy().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    signal.throwIfAborted();
    const doc = await task.promise;
    const complexOps = new Set(
      Object.entries(pdfjs.OPS)
        .filter(([name]) =>
          /paint|constructPath|shadingFill|beginAnnotation|setTextRise/i.test(
            name,
          ),
        )
        .map(([, id]) => id),
    );
    const texts: string[] = [];
    let simple = doc.numPages <= 32;
    let length = 0;
    for (let i = 1; simple && i <= doc.numPages; i++) {
      signal.throwIfAborted();
      const page = await doc.getPage(i);
      try {
        const ops = await page.getOperatorList();
        if (ops.fnArray.some((op) => complexOps.has(op))) {
          simple = false;
          break;
        }
        const content = await page.getTextContent();
        const parts: string[] = [];
        let previous:
          { x: number; y: number; height: number; width: number } | undefined;
        for (const item of content.items) {
          if (!("str" in item) || !item.str.trim()) continue;
          const [a, b, c, d, x, y] = item.transform;
          if (
            !a ||
            !d ||
            Math.abs(b) + Math.abs(c) > 0.01 ||
            /[\uFFFD\uE000-\uF8FF]/u.test(item.str)
          ) {
            simple = false;
            break;
          }
          if (previous) {
            const dy = previous.y - y;
            const height = Math.max(1, Math.abs(item.height));
            if (
              dy < -1 ||
              (Math.abs(dy) > 1 && dy < height * 0.65) ||
              (Math.abs(dy) <= 1 &&
                (x < previous.x - 1 ||
                  x - previous.x - previous.width > height * 2))
            ) {
              simple = false;
              break;
            }
            parts.push(Math.abs(dy) > 1 ? "\n" : " ");
          }
          previous = { x, y, height: item.height, width: item.width };
          parts.push(item.str);
        }
        const text = parts.join("").trim();
        length += text.length + 2;
        if (!text || length > 80000) simple = false;
        texts.push(text);
      } finally {
        page.cleanup();
      }
    }
    const preview: string[] = [];
    let remaining = 3_300_000;
    const count = doc.numPages <= 8 ? doc.numPages : 1;
    for (let n = 1; n <= count; n++) {
      signal.throwIfAborted();
      const page = await doc.getPage(n);
      try {
        const url = await renderPage(
          page,
          Math.floor(remaining / (count - n + 1)),
        );
        preview.push(url);
        remaining -= url.length;
      } catch (err) {
        if (signal.aborted) throw err;
        if (simple) return { text: texts.join("\n\n"), pages: [], preview };
        if (file.size <= 2_500_000) return { native: true, pages: [], preview };
        throw err;
      } finally {
        page.cleanup();
      }
    }
    if (simple) return { text: texts.join("\n\n"), preview, pages: [] };
    if (doc.numPages === count) return { pages: preview, preview };
    if (file.size <= 2_500_000) return { native: true, pages: [], preview };
    throw Error("split");
  } finally {
    signal.removeEventListener("abort", cancel);
    await task.destroy();
  }
}
export async function readPlainText(file: File) {
  if (file.size > 320000) throw Error();
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text: string;
  if (bytes[0] === 255 && bytes[1] === 254)
    text = new TextDecoder("utf-16le", { fatal: true }).decode(bytes);
  else if (bytes[0] === 254 && bytes[1] === 255)
    text = new TextDecoder("utf-16be", { fatal: true }).decode(bytes);
  else {
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("windows-1251").decode(bytes);
      if (!/[А-Яа-яЁё]/.test(text)) throw Error();
    }
  }
  if (
    !text.trim() ||
    text.length > 80000 ||
    /[\x00-\x08\x0b\x0e-\x1f]/.test(text)
  )
    throw Error();
  return text;
}

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const math = "http://schemas.openxmlformats.org/officeDocument/2006/math";
const rels =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

export async function readDocx(file: File) {
  if (file.size > 12_000_000) throw Error();
  const { unzipSync, strFromU8 } = await import("fflate");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const docPath = "word/document.xml";
  let xmlBudget = 8_000_000;
  const parts = unzipSync(bytes, {
    filter: (entry) => {
      if (
        !/^word\/(?:_rels\/)?(?:document|numbering|styles|footnotes|endnotes|header[\w-]*|footer[\w-]*)\.xml(?:\.rels)?$/i.test(
          entry.name,
        )
      )
        return false;
      if (
        entry.originalSize > 3_000_000 ||
        (xmlBudget -= entry.originalSize) < 0
      )
        throw Error("export_pdf");
      return true;
    },
  });
  if (!parts[docPath]) throw Error();
  const parse = (data: Uint8Array) => {
    const xml = new DOMParser().parseFromString(
      strFromU8(data),
      "application/xml",
    );
    if (xml.getElementsByTagName("parsererror").length) throw Error();
    return xml;
  };
  const cache = new Map<string, Document>();
  function xml(path: string) {
    if (!parts[path]) return undefined;
    if (!cache.has(path)) cache.set(path, parse(parts[path]));
    return cache.get(path)!;
  }
  const doc = xml(docPath)!;
  const listPrefix = docxListReader(
    xml("word/numbering.xml"),
    xml("word/styles.xml"),
  );
  let owner = docPath;
  function relativePart(id: string | null) {
    const related = xml("word/_rels/" + owner.slice(5) + ".rels");
    const link = Array.from(
      related?.getElementsByTagNameNS("*", "Relationship") ?? [],
    ).find((r) => r.getAttribute("Id") === id);
    if (!link || link.getAttribute("TargetMode") === "External")
      throw Error("export_pdf");
    const target = decodeURIComponent(link.getAttribute("Target") ?? "")
      .replace(/^\/word\//, "")
      .replace(/^\.\//, "");
    if (!target || target.includes("..") || /[:\\]/.test(target))
      throw Error("export_pdf");
    return "word/" + target;
  }
  const headers = new Set<string>(),
    footers = new Set<string>();
  const complex = [
    "pict",
    "object",
    "altChunk",
    "sym",
    "chart",
    "txbxContent",
    "graphicData",
  ];
  const paths: string[] = [];
  function read(el: Element): string {
    const tag = el.localName;
    const children = () => Array.from(el.children).map(read).join("");
    if (el.namespaceURI === math) {
      if (tag === "t") return el.textContent ?? "";
      if (tag.endsWith("Pr")) return "";
      const part = (name: string) =>
        Array.from(el.children)
          .filter((c) => c.localName === name)
          .map(read)
          .join("");
      switch (tag) {
        case "f":
          return "(" + part("num") + ")/(" + part("den") + ")";
        case "sSup":
          return part("e") + "^(" + part("sup") + ")";
        case "sSub":
          return part("e") + "_(" + part("sub") + ")";
        case "sSubSup":
          return part("e") + "_(" + part("sub") + ")^(" + part("sup") + ")";
        case "rad":
          return (
            (part("deg") ? "root[" + part("deg") + "]" : "√") +
            "(" +
            part("e") +
            ")"
          );
        case "oMath":
        case "oMathPara":
        case "r":
        case "num":
        case "den":
        case "sup":
        case "sub":
        case "deg":
        case "e":
          return children();
        default:
          throw Error("export_pdf");
      }
    }
    if (tag === "drawing" && el.namespaceURI === word) {
      const blips = Array.from(el.getElementsByTagNameNS("*", "blip"));
      if (
        blips.length !== 1 ||
        el.getElementsByTagNameNS("*", "txbxContent").length
      )
        throw Error("export_pdf");
      const id = blips[0].getAttributeNS(rels, "embed");
      const path = relativePart(id);
      if (!/^word\/media\/[^/]+\.(?:jpe?g|png|webp)$/i.test(path))
        throw Error("export_pdf");
      paths.push(path);
      return "\n";
    }
    if (complex.includes(tag) || tag === "AlternateContent")
      throw Error("export_pdf");
    if (el.namespaceURI === word) {
      if (tag === "t") return el.textContent ?? "";
      if (tag === "headerReference" || tag === "footerReference") {
        const path = relativePart(el.getAttributeNS(rels, "id"));
        (tag === "headerReference" ? headers : footers).add(path);
        return "";
      }
      if (tag === "footnoteReference" || tag === "endnoteReference") {
        const noteTag = tag === "footnoteReference" ? "footnote" : "endnote";
        const path = "word/" + noteTag + "s.xml";
        const note = Array.from(
          xml(path)?.getElementsByTagNameNS(word, noteTag) ?? [],
        ).find(
          (n) => n.getAttributeNS(word, "id") === el.getAttributeNS(word, "id"),
        );
        if (!note || owner !== docPath) throw Error("export_pdf");
        owner = path;
        try {
          return " (" + read(note).trim() + ") ";
        } finally {
          owner = docPath;
        }
      }
      if (tag === "pPr" || tag === "rPr") return "";
      if (tag === "p") return listPrefix(el) + children() + "\n";
      if (tag === "tr") return children().trimEnd() + "\n";
      if (tag === "tc") return children().trim().replace(/\n+/g, " ") + "\t";
      if (tag === "tab") return children() + "\t";
      if (tag === "br") return "\n";
      if (tag === "del") return "";
    }
    return children();
  }
  const body = read(doc.documentElement);
  function readPart(path: string) {
    const part = xml(path);
    if (!part) throw Error("export_pdf");
    owner = path;
    try {
      return read(part.documentElement).trim();
    } finally {
      owner = docPath;
    }
  }
  const text = [
    ...Array.from(headers, readPart),
    body,
    ...Array.from(footers, readPart),
  ]
    .filter(Boolean)
    .join("\n")
    .trim();
  if (text.length > 80000 || (!text && !paths.length)) throw Error();
  if (paths.length > 8) throw Error("export_pdf");
  let budget = 24_000_000;
  const media = paths.length
    ? unzipSync(bytes, {
        filter: (e) => {
          if (!paths.includes(e.name)) return false;
          if ((budget -= e.originalSize) < 0) throw Error("export_pdf");
          return true;
        },
      })
    : {};
  const images = paths.map((path) => {
    const data = media[path];
    if (!data) throw Error("export_pdf");
    return new File([Uint8Array.from(data).buffer], path, {
      type: /\.png$/i.test(path)
        ? "image/png"
        : /\.webp$/i.test(path)
          ? "image/webp"
          : "image/jpeg",
    });
  });
  return { text, images };
}
