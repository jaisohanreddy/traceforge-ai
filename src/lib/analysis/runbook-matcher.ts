import { tokenize } from "./text";

export interface RunbookInput {
  name: string;
  content: string;
}

export const SECTION_KINDS = ["topic", "symptoms", "investigation", "remediation", "rollback", "escalation"] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

export const ACTION_KINDS = ["investigation", "remediation", "rollback", "general"] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

export interface RunbookStep {
  text: string;
  lineNumber: number;
  /** First lines of a fenced code block immediately following the step. */
  command: string | null;
}

export interface RunbookSection {
  index: number;
  runbook: string;
  heading: string;
  /** Heading depth (1-6); 0 for text before the first heading. */
  level: number;
  /** Line of the heading (or 1 for the preamble). */
  startLine: number;
  /** Last line of this section's own body, before the next heading. */
  endLine: number;
  kind: SectionKind;
  terms: ReadonlySet<string>;
  headingTerms: ReadonlySet<string>;
  steps: RunbookStep[];
  /** Index of the nearest enclosing section with a smaller level, if any. */
  parent: number | null;
}

export interface RunbookIndex {
  sections: RunbookSection[];
  /** Inverse document frequency of each term across all sections. */
  idf: ReadonlyMap<string, number>;
}

export interface RunbookMatch {
  filename: string;
  heading: string;
  sectionKind: SectionKind;
  startLine: number;
  endLine: number;
  matchedTerms: string[];
  /**
   * Share (0–1) of the incident's matchable information, IDF-weighted, that
   * this section covers. "Matchable" terms are those present in at least one
   * uploaded runbook section.
   */
  score: number;
  sectionIndex: number;
}

export interface ExtractedAction {
  text: string;
  kind: ActionKind;
  classifiedBy: "section-heading" | "step-verb" | "unclassified";
  sourceFile: string;
  lineNumber: number;
  sectionHeading: string;
  command: string | null;
  /** True when the step's own section matched the incident. */
  fromMatchedSection: boolean;
}

/** A section must share at least this many distinct terms with the incident. */
export const MIN_MATCHED_TERMS = 2;
/** ...and cover at least this share of the incident's matchable information. */
export const MIN_MATCH_SCORE = 0.2;
export const MAX_MATCHES = 5;
export const MAX_ACTIONS_PER_KIND = 8;

const KIND_PATTERNS: readonly (readonly [SectionKind, RegExp])[] = [
  ["rollback", /\b(?:roll[\s-]?backs?|revert\w*|undo|fail[\s-]?back|back[\s-]?out)\b/i],
  ["remediation", /\b(?:remediat\w*|mitigat\w*|resolution|resolv\w*|fix\w*|recover\w*|restor\w*|workarounds?|repair\w*|response)\b/i],
  ["investigation", /\b(?:investigat\w*|diagnos\w*|triage|troubleshoot\w*|debug\w*|checks?|verification|verify)\b/i],
  ["symptoms", /\b(?:symptoms?|signals?|indicators?|detection|alerts?|impact|overview|summary|description|background)\b/i],
  ["escalation", /\b(?:escalat\w*|contacts?|on[\s-]?call|owners?|communication)\b/i],
];

export function classifyHeading(heading: string): SectionKind {
  for (const [kind, pattern] of KIND_PATTERNS) {
    if (pattern.test(heading)) return kind;
  }
  return "topic";
}

const INVESTIGATION_VERBS = new Set([
  "check", "inspect", "verify", "review", "confirm", "look", "identify",
  "query", "examine", "monitor", "observe", "compare", "list", "describe",
  "determine", "validate", "tail", "grep", "search", "find", "measure",
  "test", "investigate", "diagnose", "analyze", "analyse", "trace", "watch",
  "collect", "capture",
]);
const REMEDIATION_VERBS = new Set([
  "restart", "restore", "scale", "increase", "decrease", "raise", "lower",
  "reduce", "failover", "flush", "clear", "purge", "drain", "apply", "deploy",
  "redeploy", "disable", "enable", "kill", "terminate", "rotate", "reset",
  "reboot", "recreate", "rebuild", "patch", "update", "upgrade", "migrate",
  "promote", "add", "remove", "block", "throttle", "reconnect", "retry",
  "resize", "free", "release", "set", "configure", "tune", "adjust",
  "extend", "replace", "repair", "fix", "resume", "reroute", "evict",
]);
const ROLLBACK_VERBS = new Set(["rollback", "revert", "downgrade", "undo"]);

/** Classifies a step by its leading verb ("Restart ..." → remediation). */
export function classifyStepByVerb(text: string): ActionKind | null {
  const plain = text.replace(/[*_`[\]]/g, "").trim().toLowerCase();
  if (/^roll\s+back\b/.test(plain)) return "rollback";
  const verb = (/^[a-z-]+/.exec(plain)?.[0] ?? "").replace(/(?:s|ing|ed)$/, "");
  const candidates = [verb, `${verb}e`];
  for (const candidate of candidates) {
    if (ROLLBACK_VERBS.has(candidate)) return "rollback";
    if (REMEDIATION_VERBS.has(candidate)) return "remediation";
    if (INVESTIGATION_VERBS.has(candidate)) return "investigation";
  }
  return null;
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const STEP = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.+)$/;

interface DraftSection {
  heading: string;
  level: number;
  startLine: number;
  body: string[];
  steps: RunbookStep[];
}

/**
 * Splits a Markdown runbook into heading sections. Headings, steps and
 * structure inside fenced code blocks are ignored (a `# comment` in a shell
 * snippet is not a heading). A fenced block directly after a step is attached
 * to that step as its command.
 */
export function splitRunbookSections(
  runbook: RunbookInput,
): Omit<RunbookSection, "index" | "terms" | "headingTerms" | "parent">[] {
  const lines = runbook.content.replace(/\r\n?/g, "\n").split("\n");
  const drafts: { draft: DraftSection; endLine: number }[] = [];
  let current: DraftSection = {
    heading: "General guidance",
    level: 0,
    startLine: 1,
    body: [],
    steps: [],
  };

  let fence: string | null = null;
  let fenceLines: string[] = [];
  let stepAwaitingCommand: RunbookStep | null = null;

  const close = (endLine: number) => {
    if (current.level > 0 || current.body.some((line) => line.trim())) {
      drafts.push({ draft: current, endLine });
    }
  };

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const fenceMatch = FENCE.exec(line);

    if (fence) {
      current.body.push(line);
      if (fenceMatch && fenceMatch[1]!.startsWith(fence[0]!) && fenceMatch[1]!.length >= fence.length) {
        if (stepAwaitingCommand && fenceLines.length > 0) {
          const command = fenceLines.slice(0, 3).join("\n");
          stepAwaitingCommand.command = command.length > 300 ? `${command.slice(0, 299)}…` : command;
        }
        fence = null;
        fenceLines = [];
        stepAwaitingCommand = null;
      } else if (line.trim()) {
        fenceLines.push(line.trim());
      }
      return;
    }

    if (fenceMatch) {
      fence = fenceMatch[1]!;
      fenceLines = [];
      current.body.push(line);
      return;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      close(lineNumber - 1);
      current = {
        heading: heading[2]!.trim(),
        level: heading[1]!.length,
        startLine: lineNumber,
        body: [],
        steps: [],
      };
      stepAwaitingCommand = null;
      return;
    }

    current.body.push(line);
    const step = STEP.exec(line);
    if (step) {
      const text = step[1]!.trim();
      const entry: RunbookStep = { text, lineNumber, command: null };
      current.steps.push(entry);
      stepAwaitingCommand = entry;
    } else if (line.trim()) {
      stepAwaitingCommand = null;
    }
  });
  close(lines.length);

  return drafts.map(({ draft, endLine }) => ({
    runbook: runbook.name,
    heading: draft.heading,
    level: draft.level,
    startLine: draft.startLine,
    endLine: Math.max(endLine, draft.startLine),
    kind: draft.level === 0 ? "topic" : classifyHeading(draft.heading),
    steps: draft.steps,
  }));
}

/** Parses and indexes all runbooks once per analysis. */
export function indexRunbooks(runbooks: readonly RunbookInput[]): RunbookIndex {
  const sections: RunbookSection[] = [];

  for (const runbook of runbooks) {
    const stack: number[] = [];
    const lines = runbook.content.replace(/\r\n?/g, "\n").split("\n");
    for (const raw of splitRunbookSections(runbook)) {
      while (stack.length > 0 && sections[stack[stack.length - 1]!]!.level >= raw.level) {
        stack.pop();
      }
      const index = sections.length;
      const bodyText = lines
        .slice(raw.startLine - 1, raw.endLine)
        .join("\n");
      const headingTerms = new Set(tokenize(raw.heading));
      sections.push({
        ...raw,
        index,
        terms: new Set([...tokenize(bodyText), ...headingTerms]),
        headingTerms,
        parent: raw.level > 0 && stack.length > 0 ? stack[stack.length - 1]! : null,
      });
      if (raw.level > 0) stack.push(index);
    }
  }

  const documentFrequency = new Map<string, number>();
  for (const section of sections) {
    for (const term of section.terms) {
      documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
    }
  }
  const idf = new Map<string, number>();
  for (const [term, df] of documentFrequency) {
    idf.set(term, Math.log(1 + sections.length / df));
  }

  return { sections, idf };
}

/**
 * Scores runbook sections against an incident's terms. Only terms that came
 * from log evidence (never engine-generated descriptions) should be passed in.
 *
 * A section qualifies when it shares at least {@link MIN_MATCHED_TERMS}
 * distinct terms and covers at least {@link MIN_MATCH_SCORE} of the incident's
 * matchable IDF weight. Terms in a section heading count 1.5×.
 */
export function matchRunbooks(
  incidentTerms: readonly string[],
  index: RunbookIndex,
): RunbookMatch[] {
  const matchable = incidentTerms.filter((term) => index.idf.has(term));
  const totalWeight = matchable.reduce((sum, term) => sum + index.idf.get(term)!, 0);
  if (matchable.length < MIN_MATCHED_TERMS || totalWeight === 0) return [];

  const results: (RunbookMatch & { rank: number })[] = [];
  for (const section of index.sections) {
    const matchedTerms: string[] = [];
    let covered = 0;
    let rank = 0;
    for (const term of matchable) {
      if (!section.terms.has(term)) continue;
      const weight = index.idf.get(term)!;
      matchedTerms.push(term);
      covered += weight;
      rank += section.headingTerms.has(term) ? weight * 1.5 : weight;
    }
    const score = covered / totalWeight;
    if (matchedTerms.length < MIN_MATCHED_TERMS || score < MIN_MATCH_SCORE) continue;

    matchedTerms.sort((a, b) => index.idf.get(b)! - index.idf.get(a)! || a.localeCompare(b));
    results.push({
      filename: section.runbook,
      heading: section.heading,
      sectionKind: section.kind,
      startLine: section.startLine,
      endLine: section.endLine,
      matchedTerms,
      score: Math.round(score * 1000) / 1000,
      sectionIndex: section.index,
      rank,
    });
  }

  return results
    .sort(
      (a, b) =>
        b.rank - a.rank ||
        a.filename.localeCompare(b.filename) ||
        a.startLine - b.startLine,
    )
    .slice(0, MAX_MATCHES)
    .map(({ rank: _rank, ...match }) => match);
}

/**
 * Finds the "chapter" a matched section belongs to: the section itself when it
 * is a topic heading, otherwise its nearest topic ancestor. Procedural
 * headings (Investigation, Remediation…) thus resolve to the incident topic
 * that contains them, and sibling procedures in that chapter are included.
 * Returns null when there is no topic ancestor (the whole runbook applies).
 */
function chapterRoot(section: RunbookSection, index: RunbookIndex): RunbookSection | null {
  let cursor: RunbookSection | null = section;
  while (cursor) {
    if (cursor.kind === "topic" && cursor.level > 0) return cursor;
    cursor = cursor.parent === null ? null : index.sections[cursor.parent]!;
  }
  return null;
}

function chapterSections(root: RunbookSection | null, matched: RunbookSection, index: RunbookIndex): RunbookSection[] {
  if (!root) {
    return index.sections.filter((section) => section.runbook === matched.runbook);
  }
  const result = [root];
  for (let i = root.index + 1; i < index.sections.length; i += 1) {
    const section = index.sections[i]!;
    if (section.runbook !== root.runbook || section.level <= root.level) break;
    result.push(section);
  }
  return result;
}

/**
 * Extracts actionable steps for matched runbook chapters, separated into
 * investigation, remediation and rollback. A step is classified by its
 * section heading when that heading is procedural, otherwise by its leading
 * verb; steps under Symptoms / Escalation headings are not actions.
 */
export function extractActions(
  matches: readonly RunbookMatch[],
  index: RunbookIndex,
): Record<ActionKind, ExtractedAction[]> {
  const actions: Record<ActionKind, ExtractedAction[]> = {
    investigation: [],
    remediation: [],
    rollback: [],
    general: [],
  };
  const seen = new Set<string>();
  const matchedSectionIndexes = new Set(matches.map((match) => match.sectionIndex));

  for (const match of matches) {
    const matched = index.sections[match.sectionIndex]!;
    for (const section of chapterSections(chapterRoot(matched, index), matched, index)) {
      if (section.kind === "symptoms" || section.kind === "escalation") continue;
      for (const step of section.steps) {
        const key = `${section.runbook}:${step.lineNumber}`;
        if (seen.has(key)) continue;
        seen.add(key);

        let kind: ActionKind;
        let classifiedBy: ExtractedAction["classifiedBy"];
        if (section.kind === "investigation" || section.kind === "remediation" || section.kind === "rollback") {
          kind = section.kind;
          classifiedBy = "section-heading";
        } else {
          const byVerb = classifyStepByVerb(step.text);
          kind = byVerb ?? "general";
          classifiedBy = byVerb ? "step-verb" : "unclassified";
        }

        const bucket = actions[kind];
        if (bucket.length >= MAX_ACTIONS_PER_KIND) continue;
        bucket.push({
          text: step.text,
          kind,
          classifiedBy,
          sourceFile: section.runbook,
          lineNumber: step.lineNumber,
          sectionHeading: section.heading,
          command: step.command,
          fromMatchedSection: matchedSectionIndexes.has(section.index),
        });
      }
    }
  }

  return actions;
}
