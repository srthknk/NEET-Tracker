import type { PracticeAnswer, PracticeSubject } from "@/lib/types";

export type PdfPagePreview = {
  pageNumber: number;
  thumbnail: string;
};

export type ExtractedPracticeQuestion = {
  number: number;
  subject: PracticeSubject;
  image: Blob;
  correctAnswer: PracticeAnswer | null;
};

type PositionedText = {
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
};

type TextLine = {
  x: number;
  y: number;
  height: number;
  text: string;
};

type DetectedQuestionMarker = TextLine & {
  number: number;
  isLabelled: boolean;
};

type QuestionMarker = DetectedQuestionMarker & {
  subject: PracticeSubject;
};

type Column = {
  left: number;
  right: number;
  markers: QuestionMarker[];
};

type PageText = {
  lines: TextLine[];
  questionMarkers: DetectedQuestionMarker[];
};

const MAX_PDF_SIZE = 60 * 1024 * 1024;
const MAX_PDF_PAGES = 400;
const ANSWER_OPTIONS: PracticeAnswer[] = ["A", "B", "C", "D"];
const MAX_QUESTION_RENDER_SCALE = 3;
const MAX_QUESTION_RENDER_DIMENSION = 6000;
const MAX_QUESTION_RENDER_PIXELS = 24_000_000;

async function loadPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  return pdfjs;
}

function assertPdfSize(file: File) {
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    throw new Error(`${file.name} is not a PDF file.`);
  }
  if (file.size > MAX_PDF_SIZE) {
    throw new Error(`${file.name} is larger than the 60 MB upload limit.`);
  }
}

function renderCanvas(
  page: import("pdfjs-dist").PDFPageProxy,
  scale: number,
) {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Your browser could not prepare the PDF page image.");
  }
  return {
    canvas,
    viewport,
    render: page.render({ canvas, canvasContext: context, viewport }).promise,
  };
}

function canvasToBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Could not save an image from the PDF page."));
        }
      },
      "image/png",
    );
  });
}

export async function renderPdfPagePreviews(
  file: File,
  onProgress?: (page: number, total: number) => void,
): Promise<PdfPagePreview[]> {
  assertPdfSize(file);
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
  const pdf = await loadingTask.promise;

  try {
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new Error(`This PDF has more than ${MAX_PDF_PAGES} pages.`);
    }

    const previews: PdfPagePreview[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const rendered = renderCanvas(page, 0.26);
      await rendered.render;
      previews.push({
        pageNumber,
        thumbnail: rendered.canvas.toDataURL("image/jpeg", 0.62),
      });
      rendered.canvas.width = 0;
      rendered.canvas.height = 0;
      page.cleanup();
      onProgress?.(pageNumber, pdf.numPages);
    }
    return previews;
  } finally {
    await loadingTask.destroy();
  }
}

async function getPageText(
  page: import("pdfjs-dist").PDFPageProxy,
  pageWidth: number,
): Promise<PageText> {
  const content = await page.getTextContent();
  const viewport = page.getViewport({ scale: 1 });
  const items: PositionedText[] = [];
  for (const item of content.items) {
    if (
      !("str" in item) ||
      typeof item.str !== "string" ||
      !("transform" in item) ||
      !Array.isArray(item.transform) ||
      item.transform.length < 6
    ) {
      continue;
    }
    const [x, y] = viewport.convertToViewportPoint(
      item.transform[4],
      item.transform[5],
    );
    items.push({
      x,
      y,
      width: item.width,
      height: item.height,
      text: item.str,
    });
  }
  items.sort((a, b) => a.y - b.y || a.x - b.x);
  const questionMarkers = parseQuestionMarkers(items, pageWidth);

  const rows: PositionedText[][] = [];
  for (const item of items) {
    const row = rows.find(
      (candidate) =>
        Math.abs(candidate[0].y - item.y) <=
        Math.max(2.5, Math.min(5, item.height * 0.4)),
    );
    if (row) {
      row.push(item);
    } else {
      rows.push([item]);
    }
  }

  const lines: TextLine[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    let run: PositionedText[] = [];
    const addRun = () => {
      if (run.length === 0) {
        return;
      }
      lines.push({
        x: run[0].x,
        y: Math.min(...run.map((item) => item.y)),
        height: Math.max(...run.map((item) => item.height)),
        text: run.map((item) => item.text).join(" ").replace(/\s+/g, " ").trim(),
      });
      run = [];
    };

    for (const item of row) {
      const previous = run[run.length - 1];
      if (previous && item.x - (previous.x + previous.width) > pageWidth * 0.05) {
        addRun();
      }
      run.push(item);
    }
    addRun();
  }

  return {
    lines: lines.sort((a, b) => a.y - b.y || a.x - b.x),
    questionMarkers,
  };
}

export function parseQuestionMarkers(
  items: PositionedText[],
  pageWidth: number,
): DetectedQuestionMarker[] {
  const questionMarkers: DetectedQuestionMarker[] = [];
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    let number = parseQuestionMarker(item.text);
    let markerText = item.text;
    let markerHeight = item.height;
    let isLabelled =
      /^Q(?:UESTION)?(?:\s*(?:NO\.?|NUMBER))?\.?\s*[:#-]?\s*[\[(]?\s*\d{1,3}/i.test(
        item.text.trim(),
      );

    if (
      number === null &&
      /^Q(?:UESTION)?(?:\s*(?:NO\.?|NUMBER))?\.?$/i.test(item.text.trim())
    ) {
      const next = items[index + 1];
      const parsedNextNumber = next ? parseQuestionMarker(next.text) : null;
      if (
        next &&
        parsedNextNumber !== null &&
        Math.abs(next.y - item.y) <=
          Math.max(2.5, Math.min(5, item.height * 0.4)) &&
        next.x - (item.x + item.width) <= Math.max(8, pageWidth * 0.025)
      ) {
        number = parsedNextNumber;
        markerText = `${item.text} ${next.text}`;
        markerHeight = Math.max(item.height, next.height);
        isLabelled = true;
        index += 1;
      }
    }

    if (number !== null) {
      questionMarkers.push({
        x: item.x,
        y: item.y,
        height: markerHeight,
        text: markerText,
        number,
        isLabelled,
      });
    }
  }
  return questionMarkers;
}

export function parseQuestionMarker(text: string): number | null {
  const trimmed = text.trim();
  const match =
    trimmed.match(
      /^Q(?:UESTION)?(?:\s*(?:NO\.?|NUMBER))?\.?\s*[:#-]?\s*[\[(]?\s*(\d{1,3})\s*[\])]?(?=$|\s|[.):\]-])/i,
    ) ??
    trimmed.match(
      /^(\d{1,3})(?:\.(?=\s|$)|\)(?=\s|[A-Za-z(\[]|$)|\s*[:\-]\s*(?=\S|$))/,
    );
  if (!match) {
    return null;
  }
  const number = Number(match[1]);
  return number >= 1 && number <= 300 ? number : null;
}

function getSubjectHeading(text: string): PracticeSubject | null {
  if (text.length > 70) {
    return null;
  }
  const heading = text.replace(/^\s*SUBJECT\s*:\s*/i, "").trim();
  if (/^PHYSICS\s*:?\s*$/i.test(heading)) {
    return "Physics";
  }
  if (/^CHEMISTRY\s*:?\s*$/i.test(heading)) {
    return "Chemistry";
  }
  if (/^BOTANY\s*:?\s*$/i.test(heading)) {
    return "Botany";
  }
  if (/^ZOOLOGY\s*:?\s*$/i.test(heading)) {
    return "Zoology";
  }
  if (/^BIOLOGY\s*:?\s*$/i.test(heading)) {
    return "Biology";
  }
  return null;
}

function getDefaultSubject(questionNumber: number): PracticeSubject {
  if (questionNumber <= 45) {
    return "Physics";
  }
  if (questionNumber <= 90) {
    return "Chemistry";
  }
  if (questionNumber <= 135) {
    return "Botany";
  }
  if (questionNumber <= 180) {
    return "Zoology";
  }
  return "Other";
}

function getColumns(markers: QuestionMarker[], pageWidth: number): Column[] {
  const xPositions = markers.map((marker) => marker.x).sort((a, b) => a - b);
  let splitIndex = -1;
  let largestGap = pageWidth * 0.2;
  for (let index = 1; index < xPositions.length; index += 1) {
    const gap = xPositions[index] - xPositions[index - 1];
    if (gap > largestGap) {
      largestGap = gap;
      splitIndex = index;
    }
  }

  if (splitIndex < 0) {
    return [{ left: 0, right: pageWidth, markers }];
  }

  const boundary = pageWidth / 2;
  return [
    {
      left: 0,
      right: boundary,
      markers: markers.filter((marker) => marker.x < boundary),
    },
    {
      left: boundary,
      right: pageWidth,
      markers: markers.filter((marker) => marker.x >= boundary),
    },
  ];
}

export function parseAnswerKeyText(text: string) {
  const answers: Array<{ number: number; answer: PracticeAnswer }> = [];
  const pattern =
    /(?:^|[^\w])(?:Q(?:UESTION)?\.?\s*)?(\d{1,3})(?:\s*[.):\]-]\s*|\s+|\s*(?=\())\(?\s*([A-D1-4])\s*\)?(?=$|[^\w])/gi;
  for (const match of text.matchAll(pattern)) {
    const number = Number(match[1]);
    if (number < 1 || number > 300) {
      continue;
    }
    const option = match[2].toUpperCase();
    const optionIndex = /^[1-4]$/.test(option)
      ? Number(option) - 1
      : ANSWER_OPTIONS.findIndex((answer) => answer === option);
    const answer = ANSWER_OPTIONS[optionIndex];
    if (answer) {
      answers.push({ number, answer });
    }
  }
  return answers;
}

function isAnswerSolutionsHeading(text: string) {
  const normalized = text.replace(/\s+/g, " ").trim();
  return (
    normalized.length <= 40 &&
    /^(?:(?:HINTS?|TEXT)\s*(?:&|AND)\s*)?SOLUTIONS?(?:\s*(?:&|AND)\s*HINTS?)?$/i.test(
      normalized,
    )
  );
}

export async function buildQuestionImages(
  questionFile: File,
  questionPageNumbers: number[],
  answerFile: File,
  answerPageNumbers: number[],
  onProgress?: (label: string, page: number, total: number) => void,
): Promise<ExtractedPracticeQuestion[]> {
  assertPdfSize(questionFile);
  assertPdfSize(answerFile);
  const pdfjs = await loadPdfJs();
  const questionLoadingTask = pdfjs.getDocument({
    data: await questionFile.arrayBuffer(),
  });
  const answerLoadingTask = pdfjs.getDocument({
    data: await answerFile.arrayBuffer(),
  });
  const questionPdf = await questionLoadingTask.promise;
  const answerPdf = await answerLoadingTask.promise;

  try {
    const answerKey = new Map<number, PracticeAnswer>();
    let answerSectionEnded = false;
    for (const pageNumber of [...answerPageNumbers].sort((a, b) => a - b)) {
      if (answerSectionEnded) {
        break;
      }
      const page = await answerPdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const { lines } = await getPageText(page, viewport.width);
      for (const line of lines) {
        if (isAnswerSolutionsHeading(line.text)) {
          answerSectionEnded = true;
          break;
        }
        for (const { number, answer } of parseAnswerKeyText(line.text)) {
          if (!answerKey.has(number)) {
            answerKey.set(number, answer);
          }
        }
      }
      page.cleanup();
      onProgress?.("Reading answer key", pageNumber, answerPageNumbers.length);
    }

    const questions: ExtractedPracticeQuestion[] = [];
    let currentSubject: PracticeSubject = "Other";
    const selectedPages = [...questionPageNumbers].sort((a, b) => a - b);
    let hasLabelledQuestions = false;

    for (const pageNumber of selectedPages) {
      const page = await questionPdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const { questionMarkers } = await getPageText(page, viewport.width);
      page.cleanup();
      if (questionMarkers.some((marker) => marker.isLabelled)) {
        hasLabelledQuestions = true;
        break;
      }
    }

    for (let pageIndex = 0; pageIndex < selectedPages.length; pageIndex += 1) {
      const pageNumber = selectedPages[pageIndex];
      const page = await questionPdf.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const { lines, questionMarkers } = await getPageText(
        page,
        baseViewport.width,
      );
      const pageMarkers: QuestionMarker[] = [];
      const pageEvents: Array<
        | { type: "heading"; x: number; y: number; subject: PracticeSubject }
        | { type: "question"; marker: DetectedQuestionMarker }
      > = [];

      for (const line of lines) {
        const heading = getSubjectHeading(line.text);
        if (heading) {
          pageEvents.push({ type: "heading", ...line, subject: heading });
        }
      }

      const selectedMarkers = hasLabelledQuestions
        ? questionMarkers.filter((marker) => marker.isLabelled)
        : questionMarkers;
      for (const marker of selectedMarkers) {
        pageEvents.push({ type: "question", marker });
      }

      pageEvents.sort((a, b) => {
        const aLine = a.type === "heading" ? a : a.marker;
        const bLine = b.type === "heading" ? b : b.marker;
        return aLine.y - bLine.y || aLine.x - bLine.x;
      });

      for (const event of pageEvents) {
        if (event.type === "heading") {
          currentSubject = event.subject;
          continue;
        }
        pageMarkers.push({
          ...event.marker,
          subject:
            currentSubject === "Other"
              ? getDefaultSubject(event.marker.number)
              : currentSubject,
        });
      }

      if (pageMarkers.length === 0) {
        page.cleanup();
        onProgress?.("Finding questions", pageIndex + 1, selectedPages.length);
        continue;
      }

      const columns = getColumns(pageMarkers, baseViewport.width);
      const renderArea = baseViewport.width * baseViewport.height;
      const renderScale = Math.min(
        MAX_QUESTION_RENDER_SCALE,
        MAX_QUESTION_RENDER_DIMENSION / baseViewport.width,
        MAX_QUESTION_RENDER_DIMENSION / baseViewport.height,
        Math.sqrt(MAX_QUESTION_RENDER_PIXELS / renderArea),
      );
      const rendered = renderCanvas(page, renderScale);
      await rendered.render;
      const actualRenderScale = rendered.viewport.width / baseViewport.width;
      const sourceContext = rendered.canvas.getContext("2d");
      if (!sourceContext) {
        throw new Error("Your browser could not render a question page.");
      }

      for (const column of columns) {
        const markers = [...column.markers].sort((a, b) => a.y - b.y);
        for (let index = 0; index < markers.length; index += 1) {
          const marker = markers[index];
          const nextMarker = markers[index + 1];
          const sourceX = Math.max(0, Math.floor((column.left - 5) * actualRenderScale));
          const sourceRight = Math.min(
            rendered.canvas.width,
            Math.ceil((column.right + 5) * actualRenderScale),
          );
          const sourceY = Math.max(0, Math.floor((marker.y - 18) * actualRenderScale));
          const sourceBottom = nextMarker
            ? Math.min(
                rendered.canvas.height,
                Math.ceil(
                  (nextMarker.y - Math.max(12, nextMarker.height) - 5) *
                    actualRenderScale,
                ),
              )
            : rendered.canvas.height;
          const sourceWidth = Math.max(1, sourceRight - sourceX);
          const sourceHeight = Math.max(1, sourceBottom - sourceY);
          const crop = document.createElement("canvas");
          crop.width = Math.ceil(sourceWidth);
          crop.height = Math.ceil(sourceHeight);
          const cropContext = crop.getContext("2d");
          if (!cropContext) {
            throw new Error("Your browser could not crop a question image.");
          }
          cropContext.drawImage(
            rendered.canvas,
            sourceX,
            sourceY,
            sourceWidth,
            sourceHeight,
            0,
            0,
            crop.width,
            crop.height,
          );
          const image = await canvasToBlob(crop);
          questions.push({
            number: marker.number,
            subject: marker.subject,
            image,
            correctAnswer: answerKey.get(marker.number) ?? null,
          });
          crop.width = 0;
          crop.height = 0;
        }
      }

      rendered.canvas.width = 0;
      rendered.canvas.height = 0;
      page.cleanup();
      onProgress?.("Extracting questions", pageIndex + 1, selectedPages.length);
    }

    if (questions.length === 0) {
      throw new Error(
        "No numbered questions were detected in the selected pages. Check that the PDF contains selectable text and that the correct pages are selected.",
      );
    }

    return questions.sort(
      (a, b) => a.number - b.number,
    );
  } finally {
    await Promise.all([
      questionLoadingTask.destroy(),
      answerLoadingTask.destroy(),
    ]);
  }
}

export function getPracticeAnswerOptions(): PracticeAnswer[] {
  return [...ANSWER_OPTIONS];
}
