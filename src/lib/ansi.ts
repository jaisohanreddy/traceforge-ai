/**
 * Removes ANSI terminal escape sequences (colours, cursor movement, OSC
 * hyperlinks/titles) that container runtimes and CI systems commonly embed in
 * log output. Must run before control-character validation, otherwise the ESC
 * (0x1B) byte would cause an otherwise valid log to be rejected.
 */
const ANSI_PATTERN = new RegExp(
  [
    // OSC sequences: ESC ] ... terminated by BEL or ESC \
    "\\u001B\\][^\\u0007\\u001B]*(?:\\u0007|\\u001B\\\\)",
    // CSI sequences: ESC [ params intermediates final-byte
    "\\u001B\\[[0-?]*[ -/]*[@-~]",
    // 8-bit CSI
    "\\u009B[0-?]*[ -/]*[@-~]",
    // Remaining two-character escape sequences
    "\\u001B[@-Z\\\\-_]",
  ].join("|"),
  "g",
);

export function stripAnsi(text: string): string {
  if (!text.includes("\u001B") && !text.includes("\u009B")) return text;
  return text.replace(ANSI_PATTERN, "");
}
