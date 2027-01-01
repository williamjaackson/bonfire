import type { ProviderConsumeResetCreditOutcome } from "@t3tools/contracts/providerUsageLimits";
import { msg } from "gt-react";

export const RESET_CREDIT_OUTCOME: Record<ProviderConsumeResetCreditOutcome, string> = {
  reset: msg("Reset applied. Your windows have cleared."),
  nothingToReset: msg("Nothing to reset right now."),
  noCredit: msg("No reset credit left."),
  alreadyRedeemed: msg("That credit was already redeemed."),
};
