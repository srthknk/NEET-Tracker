import assert from "node:assert/strict";
import test from "node:test";
import { chapterWiseChapterList, getChapterWisePracticeSubject } from "../src/lib/cbt-chapters.ts";

test("chapter-wise subject maps to its practice paper section", () => {
  assert.equal(getChapterWisePracticeSubject("Physical Chemistry"), "Chemistry");
  assert.equal(getChapterWisePracticeSubject("Physics"), "Physics");
  assert.equal(getChapterWisePracticeSubject("Botany"), "Botany");
  assert.ok(chapterWiseChapterList.Zoology["Class 12"].includes("Evolution"));
});
