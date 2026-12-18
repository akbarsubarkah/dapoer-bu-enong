import * as XLSX from "xlsx";
import PDFDocument from "pdfkit";

export type ExportColumn = { key: string; label: string; align?: "left" | "right"; width?: number };
export type ExportTable = {
  title: string;
  subtitle?: string;
  columns: ExportColumn[];
  rows: Record<string, unknown>[];
  summary?: { label: string; value: string }[];
  landscape?: boolean;
};

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toFixed(2);
  return String(v);
}

export function toCsv(table: ExportTable): Buffer {
  const esc = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines: string[] = [];
  lines.push(table.columns.map((c) => esc(c.label)).join(","));
  for (const row of table.rows) lines.push(table.columns.map((c) => esc(cellText(row[c.key]))).join(","));
  if (table.summary?.length) {
    lines.push("");
    for (const s of table.summary) lines.push(`${esc(s.label)},${esc(s.value)}`);
  }
  return Buffer.from("\uFEFF" + lines.join("\r\n"), "utf8");
}

export function toXlsx(table: ExportTable): Buffer {
  const aoa: (string | number)[][] = [table.columns.map((c) => c.label)];
  for (const row of table.rows) {
    aoa.push(table.columns.map((c) => {
      const v = row[c.key];
      if (typeof v === "number" && Number.isFinite(v)) return v;
      return v === null || v === undefined ? "" : String(v);
    }));
  }
  if (table.summary?.length) {
    aoa.push([]);
    for (const s of table.summary) aoa.push([s.label, s.value]);
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = table.columns.map((c) => ({
    wch: Math.min(42, Math.max(12, c.label.length + 4, c.width ?? 16)),
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, table.title.replace(/[\\/?*\[\]:]/g, " ").slice(0, 28) || "Laporan");
  const out = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  return Buffer.isBuffer(out) ? out : Buffer.from(out);
}

function fitText(doc: PDFKit.PDFDocument, text: string, maxWidth: number, font: string, size: number): string {
  const clean = text.replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
  doc.font(font).fontSize(size);
  if (doc.widthOfString(clean) <= maxWidth) return clean;
  let lo = 0;
  let hi = clean.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (doc.widthOfString(clean.slice(0, mid) + "…") <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return (lo > 0 ? clean.slice(0, lo) : clean.slice(0, 1)) + "…";
}

export function toPdf(table: ExportTable): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4", layout: table.landscape ? "landscape" : "portrait",
        margin: 32, bufferPages: true, info: { Title: table.title, Author: "Dapoer Bu Enong" },
      });
      const chunks: Buffer[] = [];
      doc.on("data", (c: Buffer) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      const pageWidth = doc.page.width - 64;
      const pageBottom = () => doc.page.height - 48;
      const weights = table.columns.map((c) => c.width ?? 14);
      const weightSum = weights.reduce((a, b) => a + b, 0);
      const colWidths = weights.map((w) => (w / weightSum) * pageWidth);

      let y = 34;
      doc.font("Helvetica-Bold").fontSize(15).fillColor("#7b232b").text(table.title, 32, y, { width: pageWidth });
      y = doc.y + 2;
      doc.font("Helvetica").fontSize(8.5).fillColor("#57534e");
      doc.text(table.subtitle || `Dicetak: ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`, 32, y, { width: pageWidth });
      doc.text("Dapoer Bu Enong - Jiput, Kabupaten Pandeglang, Banten", 32, doc.y + 1, { width: pageWidth });
      y = doc.y + 10;

      const headerH = 20;
      const rowH = 17;
      const fontSize = table.columns.length > 8 ? 6.7 : 7.6;

      const drawHeader = () => {
        doc.rect(32, y, pageWidth, headerH).fill("#8a2b33");
        let x = 32;
        table.columns.forEach((c, idx) => {
          const w = colWidths[idx];
          doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(fontSize);
          doc.text(fitText(doc, c.label, w - 6, "Helvetica-Bold", fontSize), x + 3, y + 6, {
            width: w - 6, align: c.align === "right" ? "right" : "left", lineBreak: false,
          });
          x += w;
        });
        y += headerH;
      };

      drawHeader();
      let rowIndex = 0;
      for (const row of table.rows) {
        if (y + rowH > pageBottom()) {
          doc.addPage({ size: "A4", layout: table.landscape ? "landscape" : "portrait", margin: 32 });
          y = 36;
          drawHeader();
        }
        if (rowIndex % 2 === 1) doc.rect(32, y, pageWidth, rowH).fill("#faf5ee");
        let x = 32;
        table.columns.forEach((c, idx) => {
          const w = colWidths[idx];
          const raw = row[c.key];
          let text: string;
          if (typeof raw === "number") {
            text = c.align === "right" ? new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(raw) : String(raw);
          } else text = cellText(raw);
          doc.fillColor("#1c1917").font("Helvetica").fontSize(fontSize);
          doc.text(fitText(doc, text, w - 6, "Helvetica", fontSize), x + 3, y + 5, {
            width: w - 6, align: c.align === "right" ? "right" : "left", lineBreak: false,
          });
          x += w;
        });
        doc.moveTo(32, y + rowH).lineTo(32 + pageWidth, y + rowH).strokeColor("#e7e5e4").lineWidth(0.4).stroke();
        y += rowH;
        rowIndex++;
      }
      if (table.rows.length === 0) {
        doc.fillColor("#78716c").font("Helvetica").fontSize(8.5).text("Tidak ada data pada periode ini.", 36, y + 10);
        y += 28;
      }

      if (table.summary?.length) {
        if (y + 20 + table.summary.length * 15 > pageBottom()) {
          doc.addPage({ size: "A4", layout: table.landscape ? "landscape" : "portrait", margin: 32 });
          y = 36;
        }
        y += 14;
        doc.fillColor("#7b232b").font("Helvetica-Bold").fontSize(10).text("Ringkasan", 32, y);
        y = doc.y + 4;
        for (const s of table.summary) {
          doc.fillColor("#1c1917").font("Helvetica").fontSize(8.5);
          doc.text(s.label, 32, y, { width: 180, lineBreak: false });
          doc.font("Helvetica-Bold").text(s.value, 212, y, { width: pageWidth - 180, lineBreak: false });
          y += 15;
        }
      }

      // Footer nomor halaman
      const range = doc.bufferedPageRange();
      const totalPages = range.count;
      const oldBottom = doc.page.margins.bottom;
      for (let i = 0; i < totalPages; i++) {
        doc.switchToPage(range.start + i);
        doc.page.margins.bottom = 0;
        doc.fillColor("#78716c").font("Helvetica").fontSize(7);
        doc.text(
          `Dapoer Bu Enong  |  Halaman ${i + 1} dari ${totalPages}`,
          32, doc.page.height - 22, { width: pageWidth, align: "right", lineBreak: false }
        );
        doc.page.margins.bottom = oldBottom;
      }
      doc.end();
    } catch (e) {
      reject(e);
    }
  });
}

export function exportTableToBuffer(table: ExportTable, format: "csv" | "xlsx" | "pdf"): Promise<Buffer> | Buffer {
  if (format === "csv") return toCsv(table);
  if (format === "xlsx") return toXlsx(table);
  return toPdf(table);
}

export const EXPORT_MIME: Record<string, string> = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};
