/**
 * Spreadsheet and document export without libraries: CSV, Excel (.xlsx: a stored zip of SpreadsheetML)
 * and PDF (A4 landscape report, built-in Helvetica). Loaded on demand (dynamic import), so pages that
 * never export pay nothing. Pure functions return a Blob; `download` saves it.
 *
 * Look: Calibri 11 (Excel) / Helvetica 9.5 (PDF), navy text, a soft-yellow header row from the brand
 * colour, light banded rows, and pastel status fills with dark text of the same hue.
 */

/** A table cell: text, a number (amounts) or a date (yyyy-mm-dd, a real date in Excel). */
export type Cell = string | number | { date: string };

/** Row colour for the status cell. */
export type Tone = "paid" | "due" | "overdue" | "refunded";

export interface ExportTable {
  /** Document title, e.g. "Payments". */
  title: string;
  /** Lines under the title (school, period, filters). */
  meta: string[];
  columns: { label: string; kind?: "text" | "money" | "date" | "status"; width?: number }[];
  rows: Cell[][];
  /** Per row: the status tone (colours the "status" column). */
  tones?: (Tone | undefined)[];
  /** Pastel cards at the top of the PDF (label, amount or text, tone). */
  summary?: { label: string; value: string | number; tone?: Tone | "neutral" }[];
  /** Label / value pairs printed after the table (totals). */
  totals: [string, string | number][];
}

const text = (c: Cell): string => (typeof c === "object" ? c.date : String(c));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "02 Dec 2026", as Excel shows dates in these files. */
const prettyDate = (iso: string) => (iso ? `${iso.slice(8, 10)} ${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}` : "");

/** Pastel palette (fill / text), shared by Excel and PDF. */
export const PALETTE = {
  ink: "1F2433",
  muted: "5B6275",
  line: "E3E6EC",
  header: "FFF2CC",
  headerLine: "F0C24B",
  band: "F7F8FA",
  totals: "FFF8E6",
  tone: {
    paid: ["DCF2E3", "17663A"],
    due: ["FDEFD6", "8A4B0B"],
    overdue: ["FBE2E2", "9B1C1C"],
    refunded: ["ECEEF3", "454B5C"],
    neutral: ["EEF1F6", "1F2433"],
  } as Record<Tone | "neutral", [string, string]>,
};

/* ------------------------------- CSV ------------------------------- */

export function toCsv(t: ExportTable): Blob {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [
    t.columns.map((c) => esc(c.label)).join(","),
    ...t.rows.map((r) => r.map((c) => esc(typeof c === "object" ? c.date : text(c))).join(",")),
    "",
    ...t.totals.map(([k, v]) => `${esc(k)},${esc(String(v))}`),
  ];
  // BOM so Excel opens UTF-8 names correctly.
  return new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
}

/* ------------------------------- XLSX ------------------------------ */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A zip archive with the files stored (no compression): small sheets, no inflate code needed. */
export function zip(files: [string, string][]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const nameBytes = enc.encode(name);
    const data = enc.encode(content);
    const crc = crc32(data);
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    const head = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(head.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    head.set(nameBytes, 46);
    parts.push(local, data);
    central.push(head);
    offset += local.length + data.length;
  }
  const size = central.reduce((a, c) => a + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, size, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + size + 22);
  let p = 0;
  for (const b of [...parts, ...central, end]) {
    out.set(b, p);
    p += b.length;
  }
  return out;
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const colName = (i: number) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : "") + String.fromCharCode(65 + (i % 26));
/** Excel's date serial (days since 1899-12-30). */
const serial = (iso: string) => Math.round((Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86_400_000);

export function toXlsx(t: ExportTable): Blob {
  const P = PALETTE;
  const toneIdx: Record<Tone, number> = { paid: 0, due: 1, overdue: 2, refunded: 3 };
  // Fonts: 0 body, 1 bold, 2 title, 3 meta (grey), 4 header, 5..8 status (dark of each tone)
  const fonts = [
    `<font><sz val="11"/><color rgb="FF${P.ink}"/><name val="Calibri"/><family val="2"/></font>`,
    `<font><b/><sz val="11"/><color rgb="FF${P.ink}"/><name val="Calibri"/><family val="2"/></font>`,
    `<font><b/><sz val="18"/><color rgb="FF${P.ink}"/><name val="Calibri"/><family val="2"/></font>`,
    `<font><sz val="10"/><color rgb="FF${P.muted}"/><name val="Calibri"/><family val="2"/></font>`,
    `<font><b/><sz val="10"/><color rgb="FF${P.ink}"/><name val="Calibri"/><family val="2"/></font>`,
    ...(["paid", "due", "overdue", "refunded"] as Tone[]).map((k) => `<font><b/><sz val="10"/><color rgb="FF${P.tone[k][1]}"/><name val="Calibri"/><family val="2"/></font>`),
  ];
  // Fills: 0 none, 1 gray125 (required), 2 header, 3 band, 4 totals, 5..8 status
  const fill = (rgb: string) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
  const fills = [`<fill><patternFill patternType="none"/></fill>`, `<fill><patternFill patternType="gray125"/></fill>`, fill(P.header), fill(P.band), fill(P.totals), ...(["paid", "due", "overdue", "refunded"] as Tone[]).map((k) => fill(P.tone[k][0]))];
  // Borders: 0 none, 1 thin light bottom (rows), 2 medium yellow bottom (header), 3 thin top (totals)
  const borders = [
    `<border><left/><right/><top/><bottom/><diagonal/></border>`,
    `<border><left/><right/><top/><bottom style="thin"><color rgb="FF${P.line}"/></bottom><diagonal/></border>`,
    `<border><left/><right/><top/><bottom style="medium"><color rgb="FF${P.headerLine}"/></bottom><diagonal/></border>`,
    `<border><left/><right/><top style="thin"><color rgb="FF${P.headerLine}"/></top><bottom/><diagonal/></border>`,
  ];
  const xf = (o: { font?: number; fill?: number; border?: number; fmt?: number; h?: "left" | "right" | "center"; indent?: number }) =>
    `<xf numFmtId="${o.fmt ?? 0}" fontId="${o.font ?? 0}" fillId="${o.fill ?? 0}" borderId="${o.border ?? 0}"${o.fmt ? ' applyNumberFormat="1"' : ""}${o.font ? ' applyFont="1"' : ""}${o.fill ? ' applyFill="1"' : ""}${o.border ? ' applyBorder="1"' : ""} applyAlignment="1"><alignment vertical="center"${o.h ? ` horizontal="${o.h}"` : ""}${o.indent ? ` indent="${o.indent}"` : ""}/></xf>`;
  // Cell styles (index = s="…")
  const S = { plain: 0, title: 1, meta: 2, head: 3, headRight: 4, text: 5, date: 7, money: 9, status: 11, totLabel: 15, totMoney: 16, totText: 17 };
  const cellXfs = [
    xf({}),
    xf({ font: 2 }),
    xf({ font: 3 }),
    xf({ font: 4, fill: 2, border: 2, indent: 1 }),
    xf({ font: 4, fill: 2, border: 2, h: "right", indent: 1 }),
    xf({ border: 1, indent: 1 }), // text
    xf({ fill: 3, border: 1, indent: 1 }), // text, banded
    xf({ fmt: 164, border: 1, h: "left", indent: 1 }), // date
    xf({ fmt: 164, fill: 3, border: 1, h: "left", indent: 1 }),
    xf({ fmt: 165, border: 1, h: "right", indent: 1 }), // money
    xf({ fmt: 165, fill: 3, border: 1, h: "right", indent: 1 }),
    ...(["paid", "due", "overdue", "refunded"] as Tone[]).map((k) => xf({ font: 5 + toneIdx[k], fill: 5 + toneIdx[k], border: 1, h: "center" })),
    xf({ font: 1, fill: 4, border: 3, indent: 1 }), // totals label
    xf({ font: 1, fill: 4, border: 3, fmt: 165, h: "right", indent: 1 }), // totals amount
    xf({ font: 1, fill: 4, border: 3, h: "right", indent: 1 }), // totals text
  ];
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd mmm yyyy"/><numFmt numFmtId="165" formatCode="&quot;Rs &quot;#,##0"/></numFmts><fonts count="${fonts.length}">${fonts.join("")}</fonts><fills count="${fills.length}">${fills.join("")}</fills><borders count="${borders.length}">${borders.join("")}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${cellXfs.length}">${cellXfs.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

  const rowsXml: string[] = [];
  let r = 0;
  const last = colName(t.columns.length - 1);
  const str = (ref: string, v: string, s: number) => `<c r="${ref}" t="inlineStr" s="${s}"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  const row = (cells: string[], ht?: number) => rowsXml.push(`<row r="${r}"${ht ? ` ht="${ht}" customHeight="1"` : ""}>${cells.join("")}</row>`);
  r++;
  row([str(`A${r}`, t.title, S.title)], 30);
  for (const m of t.meta) {
    r++;
    row([str(`A${r}`, m, S.meta)], 16);
  }
  r += 2;
  const headerRow = r;
  row(t.columns.map((c, i) => str(`${colName(i)}${r}`, c.label, c.kind === "money" ? S.headRight : S.head)), 24);
  t.rows.forEach((data, ri) => {
    r++;
    const band = ri % 2 === 1 ? 1 : 0;
    row(
      data.map((v, i) => {
        const ref = `${colName(i)}${r}`;
        const kind = t.columns[i].kind;
        const tone = t.tones?.[ri];
        if (kind === "status" && tone) return str(ref, text(v), S.status + toneIdx[tone]);
        if (typeof v === "number") return `<c r="${ref}" s="${S.money + band}"><v>${v}</v></c>`;
        if (typeof v === "object") return v.date ? `<c r="${ref}" s="${S.date + band}"><v>${serial(v.date)}</v></c>` : `<c r="${ref}" s="${S.text + band}"/>`;
        return str(ref, v, S.text + band);
      }),
      20,
    );
  });
  r++;
  for (const [k, v] of t.totals) {
    r++;
    const value = typeof v === "number" ? `<c r="B${r}" s="${S.totMoney}"><v>${v}</v></c>` : str(`B${r}`, v, S.totText);
    row([str(`A${r}`, k, S.totLabel), value], 20);
  }
  const cols = t.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${(c.width ?? 16) + 2}" customWidth="1"/>`).join("");
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>${cols}</cols><sheetData>${rowsXml.join("")}</sheetData><autoFilter ref="A${headerRow}:${last}${headerRow + t.rows.length}"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;L&amp;8${xml(t.title)}&amp;R&amp;8Page &amp;P of &amp;N</oddFooter></headerFooter></worksheet>`;
  const name = xml(t.title.slice(0, 31));
  const bytes = zip([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${name}'!$A$${headerRow}:$${last}$${headerRow + t.rows.length}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">'${name}'!$${headerRow}:$${headerRow}</definedName></definedNames></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", styles],
    ["xl/worksheets/sheet1.xml", sheet],
  ]);
  return new Blob([bytes.buffer as ArrayBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

/* -------------------------------- PDF ------------------------------ */

/** Helvetica widths (1/1000 em) for the printable ASCII range, to right-align amounts and fit columns. */
const HELV: number[] = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
/** The built-in fonts only cover Latin-1: anything else (e.g. Sinhala names) becomes "?". */
const latin1 = (s: string) => s.replace(/[–—]/g, "-").replace(/ /g, " ").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7e\xa0-\xff]/g, "?");
/** Bold Helvetica runs about 5% wider. */
const width = (s: string, size: number, bold = false) => [...latin1(s)].reduce((a, ch) => a + (HELV[ch.charCodeAt(0) - 32] ?? 556), 0) * (size / 1000) * (bold ? 1.06 : 1);
const pdfStr = (s: string) => "(" + latin1(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)") + ")";
function fit(s: string, max: number, size: number, bold = false) {
  let out = latin1(s);
  if (width(out, size, bold) <= max) return out;
  while (out.length > 1 && width(out + "...", size, bold) > max) out = out.slice(0, -1);
  return out + "...";
}
const rgb = (hex: string) => [0, 2, 4].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(" ");

export function toPdf(t: ExportTable, money: (n: number) => string): Blob {
  const P = PALETTE;
  const W = 842, H = 595, M = 40; // A4 landscape
  const usable = W - M * 2;
  const BODY = 9.5, LABEL = 8, ROW = 21, HEAD = 22;
  const totalWeight = t.columns.reduce((a, c) => a + (c.width ?? 16), 0);
  const colW = t.columns.map((c) => ((c.width ?? 16) / totalWeight) * usable);
  const show = (c: Cell) => (typeof c === "number" ? money(c) : typeof c === "object" ? prettyDate(c.date) : c);

  const pages: string[] = [];
  let ops: string[] = [];
  let y = 0; // top of the next element
  const fillRect = (x: number, yy: number, w: number, h: number, hex: string) => ops.push(`${rgb(hex)} rg ${x.toFixed(1)} ${yy.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
  const line = (x1: number, y1: number, x2: number, y2: number, hex: string, w = 0.6) => ops.push(`${rgb(hex)} RG ${w} w ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`);
  /** Rounded rectangle (pills, cards): Bezier corners. */
  const round = (x: number, yy: number, w: number, h: number, r: number, hex: string) => {
    const k = 0.5523 * r;
    ops.push(
      `${rgb(hex)} rg ${x + r} ${yy} m ${x + w - r} ${yy} l ${x + w - r + k} ${yy} ${x + w} ${yy + r - k} ${x + w} ${yy + r} c ${x + w} ${yy + h - r} l ${x + w} ${yy + h - r + k} ${x + w - r + k} ${yy + h} ${x + w - r} ${yy + h} c ${x + r} ${yy + h} l ${x + r - k} ${yy + h} ${x} ${yy + h - r + k} ${x} ${yy + h - r} c ${x} ${yy + r} l ${x} ${yy + r - k} ${x + r - k} ${yy} ${x + r} ${yy} c f`,
    );
  };
  const textAt = (x: number, baseline: number, s: string, size: number, o: { bold?: boolean; hex?: string; right?: boolean } = {}) => {
    const sx = o.right ? x - width(s, size, o.bold) : x;
    ops.push(`BT ${rgb(o.hex ?? P.ink)} rg /${o.bold ? "F2" : "F1"} ${size} Tf ${sx.toFixed(1)} ${baseline.toFixed(1)} Td ${pdfStr(s)} Tj ET`);
  };

  const tableHeader = () => {
    fillRect(M, y - HEAD, usable, HEAD, P.header);
    line(M, y - HEAD, M + usable, y - HEAD, P.headerLine, 1);
    let x = M;
    t.columns.forEach((c, i) => {
      const label = fit(c.label.toUpperCase(), colW[i] - 16, LABEL, true);
      textAt(c.kind === "money" ? x + colW[i] - 8 : x + 8, y - HEAD / 2 - 2.8, label, LABEL, { bold: true, right: c.kind === "money" });
      x += colW[i];
    });
    y -= HEAD;
  };

  const newPage = (first: boolean) => {
    if (ops.length) pages.push(ops.join("\n"));
    ops = [];
    y = H - M;
    fillRect(M, y - 3, usable, 3, "FFB800"); // brand accent
    y -= 3;
    if (first) {
      // Title left; school right.
      textAt(M, y - 28, t.title, 20, { bold: true });
      if (t.meta[0]) textAt(M + usable, y - 22, t.meta[0], 11, { bold: true, right: true });
      textAt(M + usable, y - 36, "DriveHub LK", 8.5, { hex: P.muted, right: true });
      y -= 40;
      for (const m of t.meta.slice(1)) {
        y -= 13;
        textAt(M, y, m, 9.5, { hex: P.muted });
      }
      y -= 16;
      if (t.summary?.length) {
        const gap = 10, h = 50;
        const cw = (usable - gap * (t.summary.length - 1)) / t.summary.length;
        t.summary.forEach((s, i) => {
          const x = M + i * (cw + gap);
          round(x, y - h, cw, h, 6, P.tone[s.tone ?? "neutral"][0]);
          textAt(x + 12, y - 17, s.label.toUpperCase(), 7.5, { bold: true, hex: P.tone[s.tone ?? "neutral"][1] });
          textAt(x + 12, y - 38, typeof s.value === "number" ? money(s.value) : s.value, 15, { bold: true });
        });
        y -= h + 18;
      }
    } else {
      textAt(M, y - 18, `${t.title} - ${t.meta[0] ?? ""}`, 10, { bold: true });
      y -= 30;
    }
    tableHeader();
  };

  newPage(true);
  t.rows.forEach((r, ri) => {
    if (y - ROW < M + 34) newPage(false);
    if (ri % 2 === 1) fillRect(M, y - ROW, usable, ROW, P.band);
    line(M, y - ROW, M + usable, y - ROW, P.line, 0.5);
    let x = M;
    r.forEach((c, i) => {
      const kind = t.columns[i].kind;
      const base = y - ROW / 2 - 3.3;
      const tone = t.tones?.[ri];
      if (kind === "status" && tone) {
        const label = show(c);
        const pw = width(label, LABEL, true) + 14;
        round(x + 8, y - ROW / 2 - 7, pw, 14, 7, P.tone[tone][0]);
        textAt(x + 15, y - ROW / 2 - 2.8, label, LABEL, { bold: true, hex: P.tone[tone][1] });
      } else if (kind === "money") {
        textAt(x + colW[i] - 8, base, fit(show(c), colW[i] - 16, BODY, true), BODY, { bold: true, right: true });
      } else {
        textAt(x + 8, base, fit(show(c), colW[i] - 16, BODY), BODY);
      }
      x += colW[i];
    });
    y -= ROW;
  });

  // Totals panel, right-aligned.
  const tw = 250, th = 16 + t.totals.length * 17;
  if (y - th - 16 < M + 34) newPage(false);
  y -= 16;
  fillRect(M + usable - tw, y - th, tw, th, P.totals);
  line(M + usable - tw, y, M + usable, y, P.headerLine, 1);
  let ty = y - 20;
  for (const [k, v] of t.totals) {
    textAt(M + usable - tw + 14, ty, k, 10, { hex: P.muted });
    textAt(M + usable - 14, ty, typeof v === "number" ? money(v) : v, 10, { bold: true, right: true });
    ty -= 17;
  }
  pages.push(ops.join("\n"));

  // Objects: 1 catalog, 2 pages, 3 F1, 4 F2, then a page + content stream per page.
  const objs: string[] = [];
  const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ");
  objs.push("<< /Type /Catalog /Pages 2 0 R >>");
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const generated = t.meta[t.meta.length - 1] ?? "";
  pages.forEach((content, i) => {
    ops = [];
    line(M, 30, M + usable, 30, P.line, 0.5);
    textAt(M, 18, `${generated} - DriveHub LK`, 7.5, { hex: P.muted });
    textAt(M + usable, 18, `Page ${i + 1} of ${pages.length}`, 7.5, { hex: P.muted, right: true });
    const stream = `${content}\n${ops.join("\n")}`;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  objs.push(`<< /Title ${pdfStr(t.title)} /Producer (DriveHub LK) >>`);
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xrefAt = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${objs.length} 0 R >>\nstartxref\n${xrefAt}\n%%EOF`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
}

/* ------------------------------ Save ------------------------------- */

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
