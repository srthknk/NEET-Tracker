import assert from "node:assert/strict";
import test from "node:test";
import { createCbtPdfFormatSample } from "../src/lib/cbt-pdf-format.ts";

test("question sample PDF has selectable subject and separated question labels", async () => {
  const pdf = await createCbtPdfFormatSample("questions");
  const content = new TextDecoder().decode(pdf.output("arraybuffer"));

  assert.match(content, /^%PDF-/);
  assert.match(content, /BIOLOGY/);
  assert.match(content, /Q1\./);
  assert.match(content, /Q2\./);
  assert.equal(pdf.getNumberOfPages(), 1);
});

test("answer-key sample PDF lists one question and answer per line", async () => {
  const pdf = await createCbtPdfFormatSample("answer-key");
  const content = new TextDecoder().decode(pdf.output("arraybuffer"));

  assert.match(content, /^%PDF-/);
  assert.match(content, /Q1\. A/);
  assert.match(content, /Q2\. A/);
  assert.equal(pdf.getNumberOfPages(), 1);
});
