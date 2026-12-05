/**
 * Best-effort redaction of sensitive values in log and runbook text before it
 * is sent to an AI provider. It replaces values that match known shapes
 * (credentials, tokens, keys, emails, IP addresses, card numbers, long opaque
 * identifiers) with labelled placeholders.
 *
 * It is pattern-based, so it cannot be complete: secrets with no recognisable
 * shape, names, or business data in free text can pass through. The user
 * reviews the exact redacted text before anything is sent.
 */

export type RedactionKind =
  | "private-key"
  | "url-credentials"
  | "authorization"
  | "jwt"
  | "api-key"
  | "secret"
  | "email"
  | "ip"
  | "card"
  | "token";

export interface RedactionResult {
  text: string;
  count: number;
}

const placeholder = (kind: RedactionKind) => `[redacted-${kind}]`;
/** Lookahead that skips a value which is already a placeholder, so redacting twice changes nothing. */
const NOT_PLACEHOLDER = "(?![\"']?\\[redacted-)";

/** Names whose values are treated as secrets in `name=value` and `"name": "value"` pairs. */
const SECRET_NAMES =
  "pass(?:word|wd|phrase)?|pwd|secret|client[_-]?secret|token|access[_-]?token|refresh[_-]?token|id[_-]?token|auth[_-]?token|api[_-]?key|apikey|access[_-]?key(?:[_-]?id)?|secret[_-]?key|private[_-]?key|credentials?|session(?:[_-]?id)?|sid|cookie|set-cookie|x-api-key|signature|sig";

function luhnValid(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let value = digits.charCodeAt(index) - 48;
    if (double) {
      value *= 2;
      if (value > 9) value -= 9;
    }
    sum += value;
    double = !double;
  }
  return sum % 10 === 0;
}

function validIpv4(candidate: string): boolean {
  return candidate.split(".").every((part) => Number(part) <= 255);
}

type Rule = { kind: RedactionKind; pattern: RegExp; replace?: (match: string, ...groups: string[]) => string | null };

/** Applied in order; earlier, more specific rules win. */
const RULES: readonly Rule[] = [
  {
    kind: "private-key",
    pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  },
  // scheme://user:password@host → scheme://[redacted]@host
  {
    kind: "url-credentials",
    pattern: /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi,
    replace: (_match, scheme) => `${scheme}${placeholder("url-credentials")}@`,
  },
  // Authorization: Bearer xyz / Basic xyz / any scheme and value
  {
    kind: "authorization",
    pattern: new RegExp(
      `\\b((?:proxy-)?authorization["']?\\s*[:=]\\s*["']?)${NOT_PLACEHOLDER}(?:(?:bearer|basic|digest|token|negotiate)\\s+)?[^\\s"',;]+`,
      "gi",
    ),
    replace: (_match, prefix) => `${prefix}${placeholder("authorization")}`,
  },
  { kind: "authorization", pattern: /\bbearer\s+[A-Za-z0-9._~+/=-]{8,}/gi },
  { kind: "jwt", pattern: /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g },
  // Well-known credential formats.
  {
    kind: "api-key",
    pattern:
      /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{35}\b|\bgh[pousr]_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{30,}\b|\bxox[abposr]-[A-Za-z0-9-]{10,}\b|\b[sr]k_(?:live|test)_[A-Za-z0-9]{10,}\b|\bsk-[A-Za-z0-9_-]{20,}\b|\bglpat-[A-Za-z0-9_-]{20,}\b|\bnpm_[A-Za-z0-9]{36}\b/g,
  },
  // password=..., "token": "...", api_key: ..., also in query strings.
  {
    kind: "secret",
    pattern: new RegExp(`(["']?\\b(?:${SECRET_NAMES})\\b["']?\\s*[:=]\\s*)${NOT_PLACEHOLDER}("[^"]*"|'[^']*'|[^\\s,;&"'}\\]]+)`, "gi"),
    replace: (_match, prefix, value) => {
      const quote = value.startsWith('"') || value.startsWith("'") ? value[0] : "";
      return `${prefix}${quote}${placeholder("secret")}${quote}`;
    },
  },
  { kind: "email", pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  {
    kind: "ip",
    pattern: /(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?![\w.]*\d)/g,
    replace: (match) => (validIpv4(match) ? placeholder("ip") : null),
  },
  // IPv6: full form, or compressed with "::". Plain clock times never contain "::".
  {
    kind: "ip",
    pattern: /(?<![\w:])(?:(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){1,7}:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})?|::(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6}))(?![\w:])/gi,
    replace: (match) => (match === "::" ? null : placeholder("ip")),
  },
  {
    kind: "card",
    pattern: /\b\d(?:[ -]?\d){12,18}\b/g,
    replace: (match) => (luhnValid(match.replace(/\D/g, "")) ? placeholder("card") : null),
  },
  // Long opaque strings: hex digests, session ids, base64 secrets. Mixed
  // letters and digits only, so ordinary words and numbers are kept.
  {
    kind: "token",
    pattern: /(?<![\w-])(?=[A-Za-z0-9+/_-]*\d)(?=[A-Za-z0-9+/_-]*[A-Za-z])[A-Za-z0-9+/_-]{32,}={0,2}(?![\w-])/g,
  },
];

export function redact(input: string): RedactionResult {
  let text = input;
  let count = 0;
  for (const rule of RULES) {
    text = text.replace(rule.pattern, (match: string, ...rest: unknown[]) => {
      const groups = rest.filter((value): value is string => typeof value === "string");
      const replacement = rule.replace ? rule.replace(match, ...groups) : placeholder(rule.kind);
      if (replacement === null) return match;
      count += 1;
      return replacement;
    });
  }
  return { text, count };
}

/** Redacts strings with a shared counter. */
export class Redactor {
  count = 0;

  /** Redacts, then clips, so a value is never cut in a way that hides a secret from the rules. */
  text(value: string, maxChars?: number): string {
    const result = redact(value);
    this.count += result.count;
    if (maxChars === undefined || result.text.length <= maxChars) return result.text;
    return `${result.text.slice(0, maxChars - 1)}…`;
  }

  /**
   * Returns a copy of a JSON-like value with every string redacted, however
   * deeply nested, so a field added to a payload later is covered too. Ids,
   * enum values and ISO timestamps contain nothing the rules match, so they
   * pass through unchanged.
   */
  deep<T>(value: T): T {
    const walk = (node: unknown): unknown => {
      if (typeof node === "string") return this.text(node);
      if (Array.isArray(node)) return node.map(walk);
      if (node !== null && typeof node === "object") {
        return Object.fromEntries(Object.entries(node).map(([key, child]) => [key, walk(child)]));
      }
      return node;
    };
    // `walk` preserves the shape: it only replaces strings with strings.
    return walk(value) as T;
  }
}
