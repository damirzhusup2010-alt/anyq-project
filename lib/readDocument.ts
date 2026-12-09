// Called only from the browser after a file is selected.
export async function readPdf(file: File) {
  if (file.size > 24_000_000 || (await file.slice(0, 5).text()) !== "%PDF-")
    throw Error();
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  const task = pdfjs.getDocument({
    data: await file.arrayBuffer(),
    useSystemFonts: true,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages > 8) {
      if (file.size <= 2_500_000) return [];
      throw Error("split");
    }
    const result: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: Math.min(3, 2200 / Math.max(base.width, base.height)),
      });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      try {
        await page.render({ canvas, viewport }).promise;
        const maxLength = Math.floor(3_300_000 / doc.numPages);
        let url = "";
        for (const quality of [0.92, 0.82, 0.7, 0.58]) {
          url = canvas.toDataURL("image/jpeg", quality);
          if (url.length <= maxLength) break;
        }
        if (url.length > maxLength) {
          if (file.size <= 2_500_000) return [];
          throw Error("split");
        }
        result.push(url);
      } finally {
        canvas.width = canvas.height = 1;
        page.cleanup();
      }
    }
    return result;
  } finally {
    await task.destroy();
  }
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
  const relPath = "word/_rels/document.xml.rels";
  const parts = unzipSync(bytes, {
    filter: (entry) =>
      [docPath, relPath].includes(entry.name) &&
      entry.originalSize <= 2_000_000,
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
  const doc = parse(parts[docPath]);
  const relationships = parts[relPath]
    ? Array.from(
        parse(parts[relPath]).getElementsByTagNameNS("*", "Relationship"),
      )
    : [];
  const complex = [
    "pict",
    "object",
    "altChunk",
    "sym",
    "footnoteReference",
    "endnoteReference",
    "numPr",
    "headerReference",
    "footerReference",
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
      const link = relationships.find(
        (r) =>
          r.getAttribute("Id") === id &&
          r.getAttribute("TargetMode") !== "External",
      );
      const match = link
        ?.getAttribute("Target")
        ?.match(/^(?:\/word\/)?(media\/[\w.-]+\.(?:jpe?g|png|webp))$/i);
      if (!match) throw Error("export_pdf");
      paths.push("word/" + match[1]);
      return "\n";
    }
    if (complex.includes(tag) || tag === "AlternateContent")
      throw Error("export_pdf");
    if (el.namespaceURI === word) {
      if (tag === "t") return el.textContent ?? "";
      if (tag === "p" || tag === "tr") return children() + "\n";
      if (tag === "tab" || tag === "tc") return children() + "\t";
      if (tag === "br") return "\n";
      if (tag === "del") return "";
    }
    return children();
  }
  const text = read(doc.documentElement).trim();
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
