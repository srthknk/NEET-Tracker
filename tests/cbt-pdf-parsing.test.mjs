import assert from "node:assert/strict";
import test from "node:test";
import {
  parseAnswerKeyText,
  parseQuestionMarker,
  parseQuestionMarkers,
} from "../src/lib/cbt-pdf.ts";

test("recognizes question labels used in the uploaded booklet", () => {
  assert.equal(parseQuestionMarker("Q1"), 1);
  assert.equal(parseQuestionMarker("Q 180"), 180);
  assert.equal(parseQuestionMarker("Q12."), 12);
  assert.equal(parseQuestionMarker("12)"), 12);
  assert.equal(parseQuestionMarker("301."), null);
});

test("recognizes question numbers attached to stems in common formats", () => {
  assert.equal(parseQuestionMarker("1. The average of time periods..."), 1);
  assert.equal(parseQuestionMarker("Q. 12) Which option is correct?"), 12);
  assert.equal(parseQuestionMarker("Question No. 180: Select the answer"), 180);
  assert.equal(parseQuestionMarker("13 - Which statement is correct?"), 13);
  assert.equal(parseQuestionMarker("13 Which statement is correct?"), null);
  assert.equal(parseQuestionMarker("(1) Alveoli"), null);
});

test("combines a question label split across adjacent PDF text items", () => {
  const markers = parseQuestionMarkers(
    [
      { x: 20, y: 100, width: 7, height: 10, text: "Q" },
      { x: 28, y: 100, width: 90, height: 10, text: "12. Which option?" },
      { x: 20, y: 80, width: 10, height: 10, text: "13." },
    ],
    612,
  );

  assert.deepEqual(
    markers.map(({ number, isLabelled }) => ({ number, isLabelled })),
    [
      { number: 12, isLabelled: true },
      { number: 13, isLabelled: false },
    ],
  );
});

test("detects attached stems without treating numeric answer options as questions", () => {
  const markers = parseQuestionMarkers(
    [
      { x: 20, y: 100, width: 180, height: 10, text: "1. Which is correct?" },
      { x: 28, y: 85, width: 80, height: 10, text: "(1) First answer" },
      { x: 28, y: 70, width: 80, height: 10, text: "(2) Second answer" },
      { x: 20, y: 55, width: 180, height: 10, text: "2) Choose the next answer" },
    ],
    612,
  );

  assert.deepEqual(
    markers.map(({ number }) => number),
    [1, 2],
  );
});

test("reads parenthesized numeric answers from Q-labelled answer keys", () => {
  assert.deepEqual(
    parseAnswerKeyText("Q1 (1)   Q2 (3)   Q180 (4)"),
    [
      { number: 1, answer: "A" },
      { number: 2, answer: "C" },
      { number: 180, answer: "D" },
    ],
  );
  assert.deepEqual(parseAnswerKeyText("1. A   2) D   Q3: B"), [
    { number: 1, answer: "A" },
    { number: 2, answer: "D" },
    { number: 3, answer: "B" },
  ]);
});
