import type { PracticeSubject } from "@/lib/types";

export type SubjectQuestionRange = {
  id: string;
  from: string;
  to: string;
  subject: PracticeSubject | "";
};

export function applyQuestionSubjectRanges<T extends { number: number }>(
  questions: T[],
  ranges: SubjectQuestionRange[],
) {
  const invalidRangeIds = ranges
    .filter((range) => {
      const from = Number(range.from);
      const to = Number(range.to);
      return (
        !Number.isInteger(from) ||
        !Number.isInteger(to) ||
        from < 1 ||
        to > 300 ||
        to < from ||
        !range.subject
      );
    })
    .map((range) => range.id);

  const unassignedNumbers: number[] = [];
  const overlappingNumbers: number[] = [];
  const mappedQuestions = questions.map((question) => {
    const matches = ranges.filter((range) => {
      const from = Number(range.from);
      const to = Number(range.to);
      return (
        Number.isInteger(from) &&
        Number.isInteger(to) &&
        from >= 1 &&
        to <= 300 &&
        to >= from &&
        question.number >= from &&
        question.number <= to
      );
    });

    if (matches.length > 1) {
      overlappingNumbers.push(question.number);
    }
    if (matches.length !== 1 || !matches[0].subject) {
      unassignedNumbers.push(question.number);
    }

    return {
      ...question,
      subject: matches.length === 1 ? matches[0].subject || null : null,
    };
  });

  return {
    questions: mappedQuestions,
    unassignedNumbers,
    overlappingNumbers,
    invalidRangeIds,
  };
}
