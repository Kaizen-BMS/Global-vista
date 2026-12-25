import "server-only";
import PDFDocument from "pdfkit";

const PAGE_MARGIN = 40;
const LABEL_WIDTH = 150;

/**
 * Renders the same {careers, rows} shape CareerComparisonTable.js shows on
 * screen as a standalone PDF — pdfkit (pure JS, no Chromium/Puppeteer) so
 * this keeps working on a plain Node host like the one this app is
 * actually deployed on. One stacked label+value block per row rather than
 * a strict grid table, since pdfkit has no table primitive and the AI's
 * values can run to several sentences each.
 */
export function buildCareerComparisonPdf({ leadName, comparison, generatedAt }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: PAGE_MARGIN, size: "A4", bufferPages: true });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const contentWidth = doc.page.width - PAGE_MARGIN * 2;
    const valueWidth = contentWidth - LABEL_WIDTH;

    doc.font("Helvetica-Bold").fontSize(16).text(`UDAAN — Career Research & Comparison${leadName ? ` — ${leadName}` : ""}`);
    doc.moveDown(0.2);
    doc.font("Helvetica").fontSize(9).fillColor("#666")
      .text(generatedAt ? `Generated ${new Date(generatedAt).toLocaleString()}` : "");
    doc.fillColor("#000");
    doc.moveDown(0.6);

    const careerColWidth = valueWidth / comparison.careers.length;

    doc.font("Helvetica-Bold").fontSize(11);
    const careerY = doc.y;
    comparison.careers.forEach((c, i) => {
      doc.text(c, PAGE_MARGIN + LABEL_WIDTH + i * careerColWidth, careerY, { width: careerColWidth - 8 });
    });
    doc.y = careerY + doc.heightOfString(comparison.careers[0] || "", { width: careerColWidth - 8 });
    doc.moveDown(0.4);
    doc.moveTo(PAGE_MARGIN, doc.y).lineTo(PAGE_MARGIN + contentWidth, doc.y).strokeColor("#ccc").stroke();
    doc.moveDown(0.5);

    for (const row of comparison.rows) {
      doc.font("Helvetica-Bold").fontSize(9.5);
      const labelHeight = doc.heightOfString(row.label, { width: LABEL_WIDTH - 8 });
      doc.font("Helvetica").fontSize(9.5);
      const valueHeight = Math.max(...row.values.map((v) => doc.heightOfString(v || "—", { width: careerColWidth - 8 })));
      const rowHeight = Math.max(labelHeight, valueHeight);

      if (doc.y + rowHeight > doc.page.height - PAGE_MARGIN) doc.addPage();
      const y = doc.y;

      doc.font("Helvetica-Bold").fontSize(9.5).text(row.label, PAGE_MARGIN, y, { width: LABEL_WIDTH - 8 });
      row.values.forEach((v, i) => {
        doc.font("Helvetica").fontSize(9.5).text(v || "—", PAGE_MARGIN + LABEL_WIDTH + i * careerColWidth, y, { width: careerColWidth - 8 });
      });

      doc.y = y + rowHeight;
      doc.moveDown(0.3);
      doc.moveTo(PAGE_MARGIN, doc.y).lineTo(PAGE_MARGIN + contentWidth, doc.y).strokeColor("#eee").stroke();
      doc.moveDown(0.4);
    }

    doc.end();
  });
}
