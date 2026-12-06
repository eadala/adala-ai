/**
 * Shared Architecture Lock Dialog-shell detection.
 * Used by ui-audit.mjs and architecture-lock-fixtures.mjs.
 */
export function flagsRawDialogShell(line) {
  const importMatch = line.match(
    /import\s*\{([^}]+)\}\s*from\s*["']@\/components\/ui\/dialog["']/,
  );
  if (!importMatch) return false;
  const names = importMatch[1]
    .split(",")
    .map((part) => part.trim().split(/\s+as\s+/i)[0].trim())
    .filter(Boolean);
  return names.some((name) => name === "Dialog" || name === "DialogContent");
}
