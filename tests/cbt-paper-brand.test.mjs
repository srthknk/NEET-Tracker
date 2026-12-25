import assert from "node:assert/strict";
import test from "node:test";
import { getPracticePaperBrand } from "../src/lib/cbt-paper-brand.ts";

test("recognizes Physics Wallah, PW, and NRTS titles", () => {
  assert.equal(getPracticePaperBrand("PW NRTS 03"), "pw");
  assert.equal(getPracticePaperBrand("Physics Wallah Full Test"), "pw");
});

test("recognizes Aakash and AIATS titles", () => {
  assert.equal(getPracticePaperBrand("Aakash AIATS 01"), "aakash");
  assert.equal(getPracticePaperBrand("AIATS Mock Test"), "aakash");
});

test("recognizes Allen, Major, and Minor test titles", () => {
  assert.equal(getPracticePaperBrand("Allen Major Test 01"), "allen");
  assert.equal(getPracticePaperBrand("Minor Test 02"), "allen");
});

test("recognizes NEET PYQ, previous-year, and NEET year titles", () => {
  assert.equal(getPracticePaperBrand("NEET PYQ Biology"), "neet-pyq");
  assert.equal(getPracticePaperBrand("NEET Previous Year Paper"), "neet-pyq");
  assert.equal(getPracticePaperBrand("NEET 2026 Practice Paper"), "neet-pyq");
});

test("does not assign a brand to unrelated paper titles", () => {
  assert.equal(getPracticePaperBrand("Weekly Biology Mock"), null);
});
