import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProviderConsumeResetCreditInput } from "@t3tools/contracts/providerUsageLimits";
import type { StreamDeckKeyAction } from "@t3tools/contracts/streamDeck";
import { resetCreditChoices } from "@t3tools/shared/usageLimitsCopy";
import { msg } from "gt-react";

import type { MessageResolver } from "../i18n/messages";
import type { DeckKeyAction, DeckLimitPool } from "./streamDeckFaces";

type LimitKey = Extract<StreamDeckKeyAction, { type: "usage-limit" }>;

export interface DeckReset {
  readonly id: string;
  readonly account: string;
  readonly count: number;
  readonly label: string;
  readonly environmentId: EnvironmentId;
  readonly input: ProviderConsumeResetCreditInput;
}

export interface DeckLimitPage {
  readonly source: LimitKey;
  index: number;
  confirmation: { readonly reset: DeckReset; readonly opener: number } | null;
  notice: string | null;
}

export function availableDeckResets(
  pool: DeckLimitPool | null,
  now: number,
  canRedeem: (environmentId: EnvironmentId) => boolean,
  resolve: MessageResolver,
): DeckReset[] {
  return (pool?.accounts ?? []).flatMap((account) => {
    const { redeem, limits } = account;
    const credits = limits.resetCredits;
    if (!redeem || !credits?.availableCount || !canRedeem(redeem.environmentId)) return [];
    return resetCreditChoices(credits, redeem.input, now, true, resolve).flatMap((choice) => {
      const option = credits.options?.find((entry) => entry.creditId === choice.input.creditId);
      const expires = option ? option.expiresAt : credits.nextExpiresAt;
      if (!choice.availableCount || (expires && Date.parse(expires) <= now)) return [];
      const creditId = choice.input.creditId ?? credits.nextCreditId;
      const input = creditId ? { ...choice.input, creditId } : choice.input;
      return [
        {
          id: JSON.stringify([
            account.key,
            account.email,
            limits.credentialFingerprint,
            redeem.environmentId,
            input,
          ]),
          count: choice.availableCount,
          account:
            account.email ??
            account.displayName ??
            account.sourceLabel ??
            account.environments[0]?.label ??
            account.key,
          label: option?.label ?? resolve(msg("Use reset")),
          environmentId: redeem.environmentId,
          input,
        },
      ];
    });
  });
}

export function limitPageKeys(
  page: DeckLimitPage,
  pool: DeckLimitPool | null,
  resets: readonly DeckReset[],
  keyCount: number,
  resolve: MessageResolver,
): ReadonlyArray<DeckKeyAction | null> {
  const keys = Array<DeckKeyAction | null>(keyCount).fill(null);
  if (keyCount < 2) return keys;
  keys[keyCount - 1] = { type: "back" };
  if (page.notice !== null) {
    keys[0] = { type: "limit-notice", text: page.notice };
    return keys;
  }
  if (page.confirmation) {
    const { reset, opener } = page.confirmation;
    const confirm = opener === keyCount - 2 ? keyCount - 1 : keyCount - 2;
    keys[confirm === keyCount - 1 ? keyCount - 2 : keyCount - 1] = { type: "back" };
    keys[confirm] = resets.some((choice) => choice.id === reset.id)
      ? { type: "confirm-reset" }
      : { type: "limit-notice", text: resolve(msg("No reset credit left.")) };
    const question = keys.indexOf(null);
    if (question !== -1)
      keys[question] = { type: "limit-notice", text: resolve(msg("Are you sure?")) };
    const detail = keys.indexOf(null);
    if (detail !== -1)
      keys[detail] = { type: "limit-notice", text: reset.label, detail: reset.account };
    return keys;
  }
  const widgets: DeckKeyAction[] = (pool?.windows ?? []).map((window) => ({
    ...page.source,
    windowId: window.id,
  }));
  widgets.push(...resets.map((reset) => ({ type: "ask-reset" as const, reset })));
  if (widgets.length === 0)
    widgets.push({ type: "limit-notice", text: resolve(msg("No limits reported.")) });
  const overflow = widgets.length > keyCount - 1;
  const capacity = Math.max(1, keyCount - (overflow ? 2 : 1));
  const count = Math.ceil(widgets.length / capacity);
  const index = Math.min(page.index, count - 1);
  widgets.slice(index * capacity, (index + 1) * capacity).forEach((key, i) => {
    keys[i] = key;
  });
  if (overflow && keyCount > 2) keys[keyCount - 2] = { type: "more-limits", index, count };
  return keys;
}
