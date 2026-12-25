export type PracticePaperBrand = "pw" | "aakash" | "allen" | "neet-pyq";

export function getPracticePaperBrand(
  title: string,
): PracticePaperBrand | null {
  if (/\b(?:pw|physics\s*wallah|nrts)\b/i.test(title)) {
    return "pw";
  }
  if (/\b(?:aakash|aiats)\b/i.test(title)) {
    return "aakash";
  }
  if (/\ballen\b/i.test(title)) {
    return "allen";
  }
  if (
    /\bneet\b.*\bpyq\b/i.test(title) ||
    /\bprevious[\s-]+year[\s-]+papers?\b/i.test(title) ||
    /\bneet\b.*\b20\d{2}\b/i.test(title)
  ) {
    return "neet-pyq";
  }
  if (/\b(?:major|minor)\s+(?:test|exam|assessment|paper)\b/i.test(title)) {
    return "allen";
  }
  return null;
}
