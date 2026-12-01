export type MobileStageLabel = "Beta" | "Dev" | "Nightly";

// Upstream's name, for the attribution TRADEMARK.md asks of forks. Escaped so forklift.yaml's
// rename rules leave it alone.
export const UPSTREAM_APP_NAME = "T\u0033 Code";

export function resolveMobileStageLabel(appVariant: unknown): MobileStageLabel {
  if (appVariant === "development") return "Dev";
  if (appVariant === "preview") return "Nightly";
  return "Beta";
}
