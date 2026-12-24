import assert from "node:assert/strict";
import test from "node:test";
import {
  listRemotePracticePapers,
  loadRemotePaperImages,
  syncPracticePaper,
} from "../src/lib/cbt-paper-sync.ts";

const remotePaper = {
  id: "c1be5f04-1097-4ffc-9a7f-5439214a893e",
  title: "Scheduled practice paper",
  testType: "custom",
  durationMinutes: 60,
  marksPerCorrect: 4,
  negativeMarksPerWrong: 1,
  answerKeyVerification: {
    verified: true,
    method: "system",
    expectedCount: 2,
    matchedCount: 2,
    verifiedAt: "2026-12-24T05:30:00.000Z",
  },
  questions: [
    {
      id: "b5e3b688-f0dd-4b13-bbfa-6e9a1f3a5fb4",
      number: 1,
      subject: "Physics",
      correctAnswer: "A",
      imageSize: 3,
      imageType: "image/png",
    },
    {
      id: "261de419-687b-4a2d-b91e-ac7d4be73e5b",
      number: 2,
      subject: "Chemistry",
      correctAnswer: "C",
      imageSize: 2,
      imageType: "image/png",
    },
  ],
  createdAt: "2026-12-24T05:30:00.000Z",
  scheduledAttemptDate: "2026-12-25",
  remoteImagesAvailable: true,
};

test("lists shared papers with image metadata for lazy image loading", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json([remotePaper]);
  try {
    const [paper] = await listRemotePracticePapers();
    assert.equal(paper.id, remotePaper.id);
    assert.equal(paper.scheduledAttemptDate, "2026-12-25");
    assert.equal(paper.remoteImagesAvailable, true);
    assert.deepEqual(
      paper.questions.map((question) => question.imageSize),
      [3, 2],
    );
    assert.deepEqual(
      paper.questions.map((question) => question.image.size),
      [0, 0],
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("reads papers created before image type metadata was added", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    Response.json([
      {
        ...remotePaper,
        questions: remotePaper.questions.map((question) => ({
          ...question,
          imageType: undefined,
        })),
      },
    ]);
  try {
    const [paper] = await listRemotePracticePapers();
    assert.deepEqual(
      paper.questions.map((question) => question.imageType),
      ["image/png", "image/png"],
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("loads a shared paper image bundle into its individual question images", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(new Uint8Array([1, 2, 3, 4, 5]), {
      headers: { "Content-Type": "application/octet-stream" },
    });
  try {
    const questions = remotePaper.questions.map((question) => ({
      ...question,
      image: new Blob(),
    }));
    const paper = await loadRemotePaperImages({
      ...remotePaper,
      questions,
    });
    assert.deepEqual(
      await Promise.all(paper.questions.map(async (question) => [...new Uint8Array(await question.image.arrayBuffer())])),
      [[1, 2, 3], [4, 5]],
    );
    assert.equal(paper.remoteImagesAvailable, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("uploads the scheduled date, question metadata, and image bundle together", async () => {
  const originalFetch = globalThis.fetch;
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  const originalDocument = globalThis.document;
  let uploadedMetadata;
  let uploadedImageBytes;
  globalThis.createImageBitmap = async () => ({
    width: 1200,
    height: 900,
    close() {},
  });
  globalThis.document = {
    createElement() {
      return {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage() {} }),
        toBlob(callback, type) {
          callback(new Blob([new Uint8Array([9, 8])], { type }));
        },
      };
    },
  };
  globalThis.fetch = async (_url, init) => {
    const formData = init.body;
    uploadedMetadata = JSON.parse(formData.get("paper"));
    uploadedImageBytes = [
      ...new Uint8Array(await formData.get("images").arrayBuffer()),
    ];
    return Response.json(remotePaper);
  };
  try {
    await syncPracticePaper({
      ...remotePaper,
      remoteImagesAvailable: false,
      questions: remotePaper.questions.map((question, index) => ({
        ...question,
        image: new Blob(
          [
            new Uint8Array(
              index === 0 ? new Array(40_000).fill(1) : [4, 5],
            ),
          ],
          { type: "image/png" },
        ),
      })),
    });
    assert.equal(uploadedMetadata.scheduledAttemptDate, "2026-12-25");
    assert.deepEqual(
      uploadedMetadata.questions.map((question) => question.imageSize),
      [2, 2],
    );
    assert.deepEqual(
      uploadedMetadata.questions.map((question) => question.imageType),
      ["image/webp", "image/png"],
    );
    assert.deepEqual(uploadedImageBytes, [9, 8, 4, 5]);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.createImageBitmap = originalCreateImageBitmap;
    if (originalDocument === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = originalDocument;
    }
  }
});

test("uploads unscheduled papers with unmatched answers", async () => {
  const originalFetch = globalThis.fetch;
  let uploadedMetadata;
  globalThis.fetch = async (_url, init) => {
    uploadedMetadata = JSON.parse(init.body.get("paper"));
    return Response.json({
      ...remotePaper,
      scheduledAttemptDate: undefined,
      answerKeyVerification: undefined,
      questions: remotePaper.questions.map((question) => ({
        ...question,
        correctAnswer: null,
      })),
    });
  };
  try {
    await syncPracticePaper({
      ...remotePaper,
      scheduledAttemptDate: undefined,
      answerKeyVerification: undefined,
      questions: remotePaper.questions.map((question) => ({
        ...question,
        correctAnswer: null,
        image: new Blob([new Uint8Array([1, 2])], { type: "image/png" }),
      })),
    });
    assert.equal("scheduledAttemptDate" in uploadedMetadata, false);
    assert.equal("answerKeyVerification" in uploadedMetadata, false);
    assert.deepEqual(
      uploadedMetadata.questions.map((question) => question.correctAnswer),
      [null, null],
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
