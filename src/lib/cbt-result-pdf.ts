import type { jsPDF as JsPDF } from "jspdf";
import type { CbtAttempt, PracticeSubject } from "@/lib/types";
import type { PracticeTestType } from "@/lib/cbt-storage";

export type CbtResultPdfData = {
  candidateName: string;
  attempt: CbtAttempt;
  testType: PracticeTestType | null;
};

type SectionResult = {
  subject: PracticeSubject;
  questionNumbers: number[];
  correct: number;
  incorrect: number;
  skipped: number;
  score: number;
  maxScore: number;
  accuracy: number;
  averageSeconds: number;
};

type PdfColor = readonly [number, number, number];

const margin = 14;
const navy: PdfColor = [16, 32, 61];
const gold: PdfColor = [228, 187, 100];
const muted: PdfColor = [102, 115, 138];
const subjectOrder: PracticeSubject[] = [
  "Physics",
  "Chemistry",
  "Botany",
  "Zoology",
  "Biology",
  "Other",
];

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return minutes > 0
    ? `${minutes}m ${String(remainingSeconds).padStart(2, "0")}s`
    : `${remainingSeconds}s`;
}

function formatAverageTime(seconds: number) {
  return `${seconds.toFixed(1)} sec`;
}

function formatDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) {
    return value;
  }
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function getQuestionStatus(question: CbtAttempt["questionResults"][number]) {
  if (question.selectedAnswer === null) {
    return "Skipped";
  }
  return question.selectedAnswer === question.correctAnswer
    ? "Correct"
    : "Incorrect";
}

function getQuestionRanges(questionNumbers: number[]) {
  const sorted = [...new Set(questionNumbers)].sort((a, b) => a - b);
  const ranges: Array<[number, number]> = [];
  for (const number of sorted) {
    const previous = ranges[ranges.length - 1];
    if (previous && number === previous[1] + 1) {
      previous[1] = number;
    } else {
      ranges.push([number, number]);
    }
  }
  return ranges
    .map(([start, end]) => (start === end ? String(start) : `${start}-${end}`))
    .join(", ");
}

function getSectionResults(attempt: CbtAttempt): SectionResult[] {
  const grouped = new Map<PracticeSubject, CbtAttempt["questionResults"]>();
  for (const question of attempt.questionResults) {
    const questions = grouped.get(question.subject) ?? [];
    questions.push(question);
    grouped.set(question.subject, questions);
  }

  return [...grouped.entries()]
    .sort(
      ([left], [right]) =>
        subjectOrder.indexOf(left) - subjectOrder.indexOf(right),
    )
    .map(([subject, questions]) => {
      const correct = questions.filter(
        (question) => getQuestionStatus(question) === "Correct",
      ).length;
      const incorrect = questions.filter(
        (question) => getQuestionStatus(question) === "Incorrect",
      ).length;
      const skipped = questions.length - correct - incorrect;
      const attempted = correct + incorrect;
      return {
        subject,
        questionNumbers: questions.map((question) => question.questionNumber),
        correct,
        incorrect,
        skipped,
        score:
          correct * attempt.marksPerCorrect -
          incorrect * attempt.negativeMarksPerWrong,
        maxScore: questions.length * attempt.marksPerCorrect,
        accuracy: attempted > 0 ? (correct / attempted) * 100 : 0,
        averageSeconds:
          questions.reduce(
            (total, question) => total + question.timeSpentSeconds,
            0,
          ) / questions.length,
      };
    });
}

function drawReportHeader(doc: JsPDF) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...navy);
  doc.rect(0, 0, pageWidth, 40, "F");
  doc.setTextColor(...gold);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("NEET TRACKER", margin, 13);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text("Practice Test Result", margin, 25);
  doc.setTextColor(220, 228, 240);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text("PERFORMANCE REPORT", pageWidth - margin, 14, { align: "right" });
}

function drawContinuationHeader(doc: JsPDF, title: string) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...navy);
  doc.rect(0, 0, pageWidth, 23, "F");
  doc.setTextColor(...gold);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("NEET TRACKER", margin, 10);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.text(title, margin, 18);
}

function drawFooter(doc: JsPDF, candidateName: string, pageNumber: number, pageCount: number) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setDrawColor(225, 229, 237);
  doc.line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(...muted);
  doc.text(`Candidate: ${candidateName}`, margin, pageHeight - 6);
  doc.text(`Page ${pageNumber} of ${pageCount}`, pageWidth - margin, pageHeight - 6, {
    align: "right",
  });
}

function drawInfoCard(
  doc: JsPDF,
  x: number,
  y: number,
  width: number,
  label: string,
  value: string,
) {
  doc.setFillColor(247, 249, 252);
  doc.setDrawColor(229, 233, 240);
  doc.roundedRect(x, y, width, 19, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.5);
  doc.setTextColor(...muted);
  doc.text(label.toUpperCase(), x + 3.5, y + 5.5);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...navy);
  const lines = doc.splitTextToSize(value, width - 7).slice(0, 2);
  doc.text(lines, x + 3.5, y + 11.5);
}

function drawMetricCard(
  doc: JsPDF,
  x: number,
  y: number,
  width: number,
  label: string,
  value: string,
  detail: string,
  highlighted = false,
) {
  const background: PdfColor = highlighted ? navy : [247, 249, 252];
  const border: PdfColor = highlighted ? navy : [229, 233, 240];
  const labelColor: PdfColor = highlighted ? gold : muted;
  const valueColor: PdfColor = highlighted ? [255, 255, 255] : navy;
  const detailColor: PdfColor = highlighted ? [220, 228, 240] : muted;
  doc.setFillColor(...background);
  doc.setDrawColor(...border);
  doc.roundedRect(x, y, width, 25, 2.5, 2.5, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(...labelColor);
  doc.text(label.toUpperCase(), x + 4, y + 6);
  doc.setFontSize(13);
  doc.setTextColor(...valueColor);
  doc.text(value, x + 4, y + 14.5, {
    maxWidth: width - 8,
  });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.setTextColor(...detailColor);
  doc.text(detail, x + 4, y + 21);
}

function drawSectionTable(
  doc: JsPDF,
  sections: SectionResult[],
  startY: number,
) {
  const x = margin;
  const columns = [
    { label: "Subject", width: 46, align: "left" as const },
    { label: "Questions", width: 25, align: "center" as const },
    { label: "Score", width: 33, align: "center" as const },
    { label: "Correct", width: 28, align: "center" as const },
    { label: "Incorrect", width: 28, align: "center" as const },
    { label: "Skipped", width: 27, align: "center" as const },
    { label: "Accuracy", width: 31, align: "center" as const },
    { label: "Avg. time / Q", width: 39, align: "center" as const },
  ];
  const rowHeight = 8;
  let y = startY;

  doc.setFillColor(...navy);
  doc.rect(x, y, columns.reduce((total, column) => total + column.width, 0), rowHeight, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(255, 255, 255);
  let columnX = x;
  for (const column of columns) {
    doc.text(
      column.label,
      column.align === "left" ? columnX + 3 : columnX + column.width / 2,
      y + 5.3,
      { align: column.align },
    );
    columnX += column.width;
  }
  y += rowHeight;

  sections.forEach((section, index) => {
    const rowColor: PdfColor =
      index % 2 === 0 ? [248, 249, 252] : [255, 255, 255];
    doc.setFillColor(...rowColor);
    doc.rect(x, y, columns.reduce((total, column) => total + column.width, 0), rowHeight, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(30, 42, 63);
    const values = [
      section.subject,
      String(section.questionNumbers.length),
      `${section.score} / ${section.maxScore}`,
      String(section.correct),
      String(section.incorrect),
      String(section.skipped),
      `${Math.round(section.accuracy)}%`,
      formatAverageTime(section.averageSeconds),
    ];
    columnX = x;
    values.forEach((value, valueIndex) => {
      const column = columns[valueIndex];
      doc.text(
        value,
        column.align === "left" ? columnX + 3 : columnX + column.width / 2,
        y + 5.3,
        { align: column.align },
      );
      columnX += column.width;
    });
    y += rowHeight;
  });
  return y;
}

function drawQuestionTableHeader(doc: JsPDF, y: number) {
  const columns = [
    { label: "Q No.", width: 24 },
    { label: "Subject", width: 52 },
    { label: "Your response", width: 40 },
    { label: "Result", width: 42 },
    { label: "Time spent", width: 38 },
    { label: "Review flag", width: 30 },
  ];
  let x = margin;
  doc.setFillColor(...navy);
  doc.rect(
    margin,
    y,
    columns.reduce((total, column) => total + column.width, 0),
    8,
    "F",
  );
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(255, 255, 255);
  for (const column of columns) {
    doc.text(column.label, x + column.width / 2, y + 5.3, { align: "center" });
    x += column.width;
  }
  return y + 8;
}

export async function createCbtResultPdf(data: CbtResultPdfData) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });
  const { attempt } = data;
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - margin * 2;
  const sections = getSectionResults(attempt);
  const totalQuestions = attempt.questionResults.length;
  const attemptedQuestions = attempt.correctCount + attempt.incorrectCount;
  const accuracy =
    attemptedQuestions > 0
      ? (attempt.correctCount / attemptedQuestions) * 100
      : 0;
  const averageSeconds =
    totalQuestions > 0
      ? attempt.questionResults.reduce(
          (total, question) => total + question.timeSpentSeconds,
          0,
        ) / totalQuestions
      : 0;
  const maxScore = totalQuestions * attempt.marksPerCorrect;
  const sectionCoverage = sections
    .map(
      (section) =>
        `${section.subject}: Q${getQuestionRanges(section.questionNumbers)} (${section.questionNumbers.length})`,
    )
    .join("   |   ");
  const chapterCoverage = subjectOrder.flatMap((subject) => {
    const chapters = attempt.chapterNamesBySubject?.[subject]?.trim();
    return chapters
      ? [`${subject} chapters: ${chapters.replace(/\s*\n\s*/g, ", ")}`]
      : [];
  });
  if (attempt.chapterWiseDetails) {
    chapterCoverage.push(
      `${attempt.chapterWiseDetails.subject} chapters: ${attempt.chapterWiseDetails.chapters.join(", ")}`,
    );
  }
  const sectionTableHeight = 8 * (sections.length + 1);
  const testTypeLabel =
    data.testType === "full-syllabus"
      ? "Full syllabus"
      : data.testType === "part-test"
        ? "Part test"
        : data.testType === "custom"
          ? "Custom test"
          : data.testType === "chapter-wise"
            ? "Chapter-wise test"
            : "Type not recorded";

  doc.setProperties({
    title: `${attempt.paperName} - CBT Result`,
    subject: "Practice CBT result report",
    author: "NEET Tracker",
    creator: "NEET Tracker",
  });
  drawReportHeader(doc);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.setTextColor(...navy);
  const paperNameLines = doc.splitTextToSize(attempt.paperName, contentWidth);
  doc.text(paperNameLines.slice(0, 2), margin, 52);
  let y = 52 + Math.min(paperNameLines.length, 2) * 7.5 + 2;

  const cardGap = 3;
  const cardWidth = (contentWidth - cardGap * 3) / 4;
  const infoCards = [
    ["Candidate", data.candidateName.trim() || "Candidate"],
    ["Attempt date", formatDate(attempt.attemptedOn)],
    ["Test format", testTypeLabel],
    ["Time limit", formatDuration(attempt.timeLimitSeconds)],
  ];
  infoCards.forEach(([label, value], index) => {
    drawInfoCard(
      doc,
      margin + index * (cardWidth + cardGap),
      y,
      cardWidth,
      label,
      value,
    );
  });
  y += 23;

  doc.setFillColor(247, 249, 252);
  doc.setDrawColor(229, 233, 240);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  const coverageLines = doc.splitTextToSize(
    [
      sectionCoverage || "No subject information recorded.",
      ...chapterCoverage,
    ].join("\n"),
    contentWidth - 8,
  );
  const coverageHeight = Math.max(17, 10 + coverageLines.length * 4);
  doc.roundedRect(margin, y, contentWidth, coverageHeight, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.5);
  doc.setTextColor(...muted);
  doc.text(
    chapterCoverage.length > 0
      ? "PAPER SYLLABUS / SUBJECT COVERAGE / CHAPTERS"
      : "PAPER SYLLABUS / SUBJECT COVERAGE",
    margin + 4,
    y + 5,
  );
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...navy);
  doc.text(coverageLines, margin + 4, y + 10);
  y += coverageHeight + 4;

  if (
    y + 29 + 5 + 6 + sectionTableHeight >
    doc.internal.pageSize.getHeight() - 20
  ) {
    doc.addPage();
    drawContinuationHeader(doc, "Performance summary");
    y = 30;
  }

  const metricGap = 3;
  const metricWidth = (contentWidth - metricGap * 3) / 4;
  const metricCards = [
    {
      label: "Score",
      value: `${attempt.score} / ${maxScore}`,
      detail: `+${attempt.correctCount * attempt.marksPerCorrect} earned, -${attempt.negativeMarks} penalty`,
      highlighted: true,
    },
    {
      label: "Accuracy",
      value: `${Math.round(accuracy)}%`,
      detail: `${attempt.correctCount} correct of ${attemptedQuestions} attempted`,
    },
    {
      label: "Avg. time / question",
      value: formatAverageTime(averageSeconds),
      detail: `${totalQuestions} questions in paper`,
    },
    {
      label: "Time taken",
      value: formatDuration(attempt.timeTakenSeconds),
      detail: `of ${formatDuration(attempt.timeLimitSeconds)}`,
    },
  ];
  metricCards.forEach((card, index) => {
    drawMetricCard(
      doc,
      margin + index * (metricWidth + metricGap),
      y,
      metricWidth,
      card.label,
      card.value,
      card.detail,
      card.highlighted,
    );
  });
  y += 29;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...navy);
  doc.text(
    `CORRECT  ${attempt.correctCount}     INCORRECT  ${attempt.incorrectCount}     SKIPPED  ${attempt.skippedCount}     NEGATIVE MARKS  ${attempt.negativeMarks}`,
    margin,
    y,
  );
  y += 5;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...navy);
  if (
    y + 3 + sectionTableHeight >
    doc.internal.pageSize.getHeight() - 20
  ) {
    doc.addPage();
    drawContinuationHeader(doc, "Section-wise performance");
    y = 30;
  }
  doc.text("Section-wise performance", margin, y + 3);
  y = drawSectionTable(doc, sections, y + 6);

  doc.addPage();
  drawContinuationHeader(doc, "Detailed question responses");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...muted);
  doc.text(
    `${attempt.paperName}  |  ${formatDate(attempt.attemptedOn)}  |  ${totalQuestions} questions`,
    margin,
    30,
  );
  let questionTableY = drawQuestionTableHeader(doc, 34);
  const questionColumns = [
    { width: 24 },
    { width: 52 },
    { width: 40 },
    { width: 42 },
    { width: 38 },
    { width: 30 },
  ];
  const sortedQuestions = [...attempt.questionResults].sort(
    (left, right) => left.questionNumber - right.questionNumber,
  );

  for (const [index, question] of sortedQuestions.entries()) {
    if (questionTableY + 7 > doc.internal.pageSize.getHeight() - 15) {
      doc.addPage();
      drawContinuationHeader(doc, "Detailed question responses");
      questionTableY = drawQuestionTableHeader(doc, 29);
    }

    const status = getQuestionStatus(question);
    const background: PdfColor =
      status === "Correct"
        ? [239, 248, 242]
        : status === "Incorrect"
          ? [255, 242, 243]
          : index % 2 === 0
            ? [248, 249, 252]
            : [255, 255, 255];
    const values = [
      String(question.questionNumber),
      question.subject,
      question.selectedAnswer ?? "Skipped",
      status,
      formatDuration(question.timeSpentSeconds),
      question.markedForReview ? "Flagged" : "-",
    ];
    const rowWidth = questionColumns.reduce(
      (total, column) => total + column.width,
      0,
    );
    doc.setFillColor(...background);
    doc.rect(margin, questionTableY, rowWidth, 7, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(30, 42, 63);
    let x = margin;
    values.forEach((value, valueIndex) => {
      const column = questionColumns[valueIndex];
      doc.text(value, x + column.width / 2, questionTableY + 4.8, {
        align: "center",
      });
      x += column.width;
    });
    questionTableY += 7;
  }

  doc.addPage();
  drawContinuationHeader(doc, "Answer key summary");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...muted);
  doc.text("Correct options by question number", margin, 32);
  const answerKeySummary = sortedQuestions
    .map((question) => `Q${question.questionNumber}: ${question.correctAnswer}`)
    .join("   |   ");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...navy);
  doc.text(
    doc.splitTextToSize(answerKeySummary, contentWidth),
    margin,
    39,
  );

  const pageCount = doc.getNumberOfPages();
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
    doc.setPage(pageNumber);
    drawFooter(doc, data.candidateName.trim() || "Candidate", pageNumber, pageCount);
  }
  return doc;
}

export async function downloadCbtResultPdf(data: CbtResultPdfData) {
  const doc = await createCbtResultPdf(data);
  const slug =
    data.attempt.paperName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "practice-test";
  doc.save(`${slug}-result-${data.attempt.attemptedOn}.pdf`);
}
