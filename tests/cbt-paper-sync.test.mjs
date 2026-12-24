import assert from "node:assert/strict";
import test from "node:test";
import {
  listRemoteScheduledPapers,
  loadRemotePaperImages,
  syncScheduledPracticePaper,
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
    },
    {
      id: "261de419-687b-4a2d-b91e-ac7d4be73e5b",
      number: 2,
      subject: "Chemistry",
      correctAnswer: "C",
      imageSize: 2,
    },
  ],
  createdAt: "2026-12-24T05:30:00.000Z",
  scheduledAttemptDate: "2026-12-25",
  remoteImagesAvailable: true,
};

test("lists shared scheduled papers with image metadata for lazy image loading", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json([remotePaper]);
  try {
    const [paper] = await listRemoteScheduledPapers();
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
  let uploadedMetadata;
  let uploadedImageBytes;
  globalThis.fetch = async (_url, init) => {
    const formData = init.body;
    uploadedMetadata = JSON.parse(formData.get("paper"));
    uploadedImageBytes = [
      ...new Uint8Array(await formData.get("images").arrayBuffer()),
    ];
    return Response.json(remotePaper);
  };
  try {
    await syncScheduledPracticePaper({
      ...remotePaper,
      remoteImagesAvailable: false,
      questions: remotePaper.questions.map((question, index) => ({
        ...question,
        image: new Blob(
          [new Uint8Array(index === 0 ? [1, 2, 3] : [4, 5])],
          {
          type: "image/png",
          },
        ),
      })),
    });
    assert.equal(uploadedMetadata.scheduledAttemptDate, "2026-12-25");
    assert.deepEqual(
      uploadedMetadata.questions.map((question) => question.imageSize),
      [3, 2],
    );
    assert.deepEqual(uploadedImageBytes, [1, 2, 3, 4, 5]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
