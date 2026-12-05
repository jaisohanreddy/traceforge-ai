
import type { CorrelatedGroup } from "./correlator";

export interface RunbookInput {
  name: string;
  content: string;
}

export interface RunbookMatch {
  filename: string;
  heading: string;
  startLine: number;
  endLine: number;
  excerpt: string;
  matchedTerms: string[];
  score: number;
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "from", "that", "this",
  "are", "was", "were", "has", "have", "not", "but",
  "you", "your", "into", "when", "then", "than",
  "error", "failed", "failure", "service", "system",
]);

function tokenize(value: string): string[] {
  return [...new Set(
    value.toLowerCase().match(/[a-z][a-z0-9_-]{2,}/g) ?? [],
  )].filter((word) => !STOP_WORDS.has(word));
}

function splitSections(content: string) {
  const lines = content.split(/\r?\n/);
  const sections: {
    heading: string;
    startLine: number;
    endLine: number;
    content: string;
  }[] = [];

  let heading = "General guidance";
  let startLine = 1;
  let body: string[] = [];

  const saveSection = (endLine: number) => {
    const text = body.join("\n").trim();

    if (text) {
      sections.push({
        heading,
        startLine,
        endLine,
        content: text,
      });
    }
  };

  lines.forEach((line, index) => {
    const match = line.match(/^#{1,6}\s+(.+)$/);

    if (match) {
      saveSection(index);

      heading = match[1]!.trim();
      startLine = index + 1;
      body = [];
    } else {
      body.push(line);
    }
  });

  saveSection(lines.length);

  return sections;
}

export function matchRunbooks(
  group: CorrelatedGroup,
  runbooks: RunbookInput[],
): RunbookMatch[] {
  const searchText = [
    group.service,
    ...group.anomalies.map((item) => item.event.message),
    ...group.anomalies.map((item) => item.description),
  ].join(" ");

  const searchTerms = tokenize(searchText);

  if (searchTerms.length === 0) return [];

  const results: RunbookMatch[] = [];

  for (const runbook of runbooks) {
    const sections = splitSections(runbook.content);

    for (const section of sections) {
      const sectionTerms = new Set(
        tokenize(`${section.heading} ${section.content}`),
      );

      const matchedTerms = searchTerms.filter((term) =>
        sectionTerms.has(term),
      );

      if (matchedTerms.length === 0) continue;

      results.push({
        filename: runbook.name,
        heading: section.heading,
        startLine: section.startLine,
        endLine: section.endLine,
        excerpt: section.content.slice(0, 1200),
        matchedTerms,
        score: matchedTerms.length / searchTerms.length,
      });
    }
  }

  return results.sort((a, b) => b.score - a.score).slice(0, 5);
}
