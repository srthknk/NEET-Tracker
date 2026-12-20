import type { jsPDF as JsPDF } from "jspdf";

export type CbtPdfSampleKind = "questions" | "answer-key";

const pageMargin = 18;
const navy = [20, 35, 63] as const;
const muted = [103, 116, 138] as const;

function drawHeader(doc: JsPDF, title: string, subtitle: string) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...navy);
  doc.rect(0, 0, pageWidth, 34, "F");
  doc.setTextColor(222, 184, 105);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("NEET TRACKER - CBT PDF REFERENCE", pageMargin, 11);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.text(title, pageMargin, 22);
  doc.setTextColor(222, 230, 241);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(subtitle, pageMargin, 29);
}

function drawFooter(doc: JsPDF) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setDrawColor(225, 229, 237);
  doc.line(pageMargin, pageHeight - 14, pageWidth - pageMargin, pageHeight - 14);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(...muted);
  doc.text(
    "Sample layout only - Keep your original question text and answers",
    pageMargin,
    pageHeight - 8,
  );
}

function drawQuestionSample(doc: JsPDF) {
  const pageWidth = doc.internal.pageSize.getWidth();
  drawHeader(
    doc,
    "Question paper sample",
    "Use this single-column structure as a reference for your question PDF.",
  );

  let y = 44;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...muted);
  doc.text(
    "Keep question labels selectable, unique, and in order. Put the subject heading on its own line.",
    pageMargin,
    y,
    { maxWidth: pageWidth - pageMargin * 2 },
  );
  y += 14;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...navy);
  doc.text("BIOLOGY", pageMargin, y);
  y += 8;

  const samples = [
    {
      stem: "Which structure is mainly responsible for gas exchange in the lungs?",
      options: ["Alveoli", "Trachea", "Larynx", "Bronchi"],
    },
    {
      stem: "Which molecule carries hereditary information in most organisms?",
      options: ["DNA", "Cellulose", "Glycogen", "Chitin"],
    },
    {
      stem: "Where does the light-dependent reaction of photosynthesis occur?",
      options: [
        "Thylakoid membrane",
        "Stroma",
        "Cytoplasm",
        "Nuclear membrane",
      ],
    },
  ];

  for (const [index, sample] of samples.entries()) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(...navy);
    doc.text(`Q${index + 1}.`, pageMargin, y);
    y += 5;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(35, 45, 62);
    const stemLines = doc.splitTextToSize(
      sample.stem,
      pageWidth - pageMargin * 2 - 5,
    );
    doc.text(stemLines, pageMargin + 5, y);
    y += stemLines.length * 4.5 + 2;

    sample.options.forEach((option, optionIndex) => {
      doc.text(
        `(${String.fromCharCode(65 + optionIndex)})  ${option}`,
        pageMargin + 8,
        y,
      );
      y += 4.5;
    });
    y += 6;
  }

  drawFooter(doc);
}

function drawAnswerKeySample(doc: JsPDF) {
  const pageWidth = doc.internal.pageSize.getWidth();
  drawHeader(
    doc,
    "Answer key sample",
    "Use one question and one correct option per line.",
  );

  let y = 45;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...muted);
  doc.text(
    "Keep question numbers identical to the question paper. Letter answers A-D are recommended.",
    pageMargin,
    y,
    { maxWidth: pageWidth - pageMargin * 2 },
  );
  y += 14;

  doc.setFillColor(245, 247, 251);
  doc.roundedRect(pageMargin, y, pageWidth - pageMargin * 2, 9, 1.5, 1.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...navy);
  doc.text("QUESTION NUMBER", pageMargin + 8, y + 6);
  doc.text("CORRECT OPTION", pageMargin + 85, y + 6);
  y += 14;

  const answers = ["A", "A", "A"];
  answers.forEach((answer, index) => {
    doc.setDrawColor(232, 235, 241);
    doc.line(pageMargin, y + 3, pageWidth - pageMargin, y + 3);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(35, 45, 62);
    doc.text(`Q${index + 1}. ${answer}`, pageMargin + 8, y);
    doc.setTextColor(...muted);
    doc.setFontSize(8);
    doc.text("One entry only", pageMargin + 85, y);
    y += 12;
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...muted);
  doc.text(
    "Do not include duplicate entries, explanations, or worked solutions in the answer-key pages.",
    pageMargin,
    y + 8,
    { maxWidth: pageWidth - pageMargin * 2 },
  );
  drawFooter(doc);
}

export async function createCbtPdfFormatSample(kind: CbtPdfSampleKind) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });
  doc.setProperties({
    title:
      kind === "questions"
        ? "CBT Question Paper Format Sample"
        : "CBT Answer Key Format Sample",
    author: "NEET Tracker",
    creator: "NEET Tracker",
  });
  if (kind === "questions") {
    drawQuestionSample(doc);
  } else {
    drawAnswerKeySample(doc);
  }
  return doc;
}

export async function downloadCbtPdfFormatSample(kind: CbtPdfSampleKind) {
  const doc = await createCbtPdfFormatSample(kind);
  doc.save(`neet-tracker-${kind}-format-sample.pdf`);
}
