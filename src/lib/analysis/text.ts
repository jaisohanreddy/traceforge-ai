import { ISO_LIKE_GLOBAL } from "./timestamps";

/**
 * Text normalisation shared by anomaly grouping and runbook matching.
 *
 * Two distinct operations:
 * - `toMessageTemplate` collapses request-specific values (IDs, IPs, numbers)
 *   so that "the same failure" repeated with different request IDs groups into
 *   one pattern.
 * - `tokenize` produces the content words used for runbook relevance scoring.
 */

const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?\b/g;
// Five or more hex groups: IPv6 / MAC addresses, but not HH:MM:SS clock times.
const IPV6_OR_MAC = /\b(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{1,4}\b|\b(?:[0-9a-f]{1,4}:)+:(?:[0-9a-f]{1,4})?\b/gi;
const HEX_PREFIXED = /\b0x[0-9a-f]+\b/gi;
// Hex-looking identifiers: at least 6 characters, containing both a digit and a letter.
const HEX_ID = /\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{6,}\b/gi;
const EMAIL = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g;
const NUMBER = /\d+(?:\.\d+)?/g;
// Values of identifier-like keys (request_id=, trace=, user:, txn=...) are request-specific.
const KEYED_ID =
  /\b([a-z]*_?id|trace|span|session|txn|req|request|user|correlation)\s*([=:])\s*["']?[\w.\-/]+["']?/gi;

/** Removes timestamps and request-specific identifiers, keeping words intact. */
export function stripVolatileValues(message: string): string {
  return message
    .replace(KEYED_ID, "$1$2<id>")
    .replace(ISO_LIKE_GLOBAL, " ")
    .replace(UUID, " <uuid> ")
    .replace(EMAIL, " <email> ")
    .replace(IPV4, " <ip> ")
    .replace(IPV6_OR_MAC, " <ip> ")
    .replace(HEX_PREFIXED, " <hex> ")
    .replace(HEX_ID, " <hex> ");
}

/**
 * Canonical template of a log message: volatile values and all digit runs are
 * replaced with placeholders and whitespace is collapsed.
 */
export function toMessageTemplate(message: string): string {
  return stripVolatileValues(message.toLowerCase())
    .replace(NUMBER, "<n>")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP_WORDS = new Set([
  // English function words
  "the", "and", "for", "with", "from", "that", "this", "these", "those",
  "are", "was", "were", "has", "have", "had", "not", "but", "you", "your",
  "into", "when", "then", "than", "its", "our", "out", "all", "any", "can",
  "will", "would", "should", "could", "may", "might", "must", "been", "being",
  "after", "before", "only", "also", "each", "per", "via", "use", "using",
  "who", "what", "which", "where", "while", "there", "their", "them", "they",
  "too", "very", "such", "some", "more", "most", "other", "over", "under",
  "about", "again", "does", "did", "doing", "how", "why", "yes", "one", "two",
  // Log-level and logging vocabulary that carries no diagnostic signal
  "error", "err", "warn", "warning", "info", "debug", "trace", "critical",
  "fatal", "notice", "alert", "emerg", "emergency", "severe", "level", "lvl",
  "severity", "msg", "message", "log", "logs", "logger", "timestamp", "time",
  "event", "detected",
  // Generic operational words that appear in nearly every runbook and log
  "failed", "failure", "fail", "fails", "failing", "service", "system",
  "issue", "problem", "uuid", "hex", "email",
]);

/** Light, deterministic plural folding so "connections" matches "connection". */
function foldPlural(word: string): string {
  if (word.length > 5 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 5 && /(?:ss|x|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (
    word.length > 3 &&
    word.endsWith("s") &&
    !/(?:ss|us|is)$/.test(word)
  ) {
    return word.slice(0, -1);
  }
  return word;
}

/**
 * Splits text into distinct, normalised content terms:
 * camelCase and snake/kebab case are split, "timed out" folds to "timeout",
 * plurals are folded, and stop words / numeric fragments are dropped.
 */
export function tokenize(text: string): string[] {
  const prepared = stripVolatileValues(
    text
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2"),
  )
    .toLowerCase()
    .replace(/<[a-z]+>/g, " ")
    .replace(/\btim(?:e|ed|es)?[\s-]+out\b/g, "timeout");

  const terms = new Set<string>();
  for (const raw of prepared.match(/[a-z][a-z0-9]*/g) ?? []) {
    if (raw.length < 3) continue;
    const digits = raw.replace(/[^0-9]/g, "").length;
    if (digits * 2 >= raw.length) continue;
    const term = foldPlural(raw);
    if (term.length < 3 || STOP_WORDS.has(term) || STOP_WORDS.has(raw)) continue;
    terms.add(term);
  }
  return [...terms];
}
