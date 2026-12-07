export type MobileStageLabel = "Dev" | "Nightly";

// Upstream's name, for the attribution TRADEMARK.md asks of forks. Escaped so forklift.yaml's
// rename rules leave it alone.
export const UPSTREAM_APP_NAME = "T\u0033 Code";

export function resolveMobileStageLabel(appVariant: unknown): MobileStageLabel | null {
  // oxlint-disable-next-line t3code/no-untranslated-copy -- release channel names
  if (appVariant === "development") return "Dev";
  // oxlint-disable-next-line t3code/no-untranslated-copy -- release channel names
  if (appVariant === "preview") return "Nightly";
  return null;
}
