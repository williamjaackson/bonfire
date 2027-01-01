import type { LimitAccount } from "@t3tools/shared/usageLimits";
import { DEFAULT_USAGE_GRAPH } from "./streamDeckLayout";
import type { DeckThreadOperation } from "./streamDeckChat";
import type { PendingApproval } from "../session-logic";
import type { ProviderApprovalOption } from "@t3tools/contracts/providerPolicy";
import type { SnoozePreset } from "@t3tools/client-runtime/state/thread-settled";
import type { DeckReset } from "./streamDeckLimits";
import type { ThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import type { EnvironmentId, RuntimeRequestId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { KeybindingCommand } from "@t3tools/contracts/keybindings";
import type { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import type {
  StreamDeckKeyAction,
  StreamDeckUsageDays,
  StreamDeckUsageMetric,
} from "@t3tools/contracts/streamDeck";
import type { UsageProviderKind } from "@t3tools/contracts/usage";
import { formatTokens, formatUsd } from "@t3tools/shared/usageFormat";
import { formatDuration } from "@t3tools/shared/usageLimitsCopy";
import { msg } from "gt-react";

import { commandLabel } from "../components/settings/KeybindingsSettings.logic";
import { PROVIDER_PRESENTATION } from "../components/usage/usageProviders";
import type { MessageResolver } from "../i18n/messages";

export type DeckTone = "neutral" | "info" | "success" | "warning" | "danger";

/** Everything one key draws. Two faces with equal fields draw the same pixels. */
export interface DeckFace {
  readonly icon: DeckIcon | null;
  readonly caption: string;
  /** A provider whose logo leads the caption; `logoName` stands in where it has no logo. */
  readonly logo: ProviderDriverKind | null;
  readonly logoName: string;
  readonly value: string;
  readonly detail: string;
  readonly tone: DeckTone;
  /** A 0 to 1 bar along the bottom edge. */
  readonly meter: number | null;
  /** A line chart in place of the value: one line per series, points 0 to 1, oldest first. */
  readonly lines: ReadonlyArray<DeckLine> | null;
  /** False dims the key: pressing it does nothing right now. */
  readonly active: boolean;
  readonly selected: boolean;
  readonly corner?: string;
  readonly scopeLabel?: string;
  readonly textLines?: readonly string[];
}

export type DeckIcon =
  | "pin"
  | "mic"
  | "send"
  | "stop"
  | "clear"
  | "revert"
  | "check"
  | "chat"
  | "shield"
  | "question"
  | "guest"
  | "clock"
  | "warning"
  | "offline";

export interface DeckLine {
  readonly color: string;
  readonly points: ReadonlyArray<number>;
}

/** A key of the usage graph's options page, which is built for the deck and never saved. */
export type DeckUsageOption =
  | {
      readonly type: "usage-metric";
      readonly selected: boolean;
      readonly metric: StreamDeckUsageMetric;
    }
  | { readonly type: "usage-days"; readonly selected: boolean; readonly days: StreamDeckUsageDays }
  | { readonly type: "back" };

export type DeckKeyAction =
  | StreamDeckKeyAction
  | { readonly type: "send-on-release"; readonly enabled: boolean }
  | { readonly type: "thread-action"; readonly operation: DeckThreadOperation }
  | { readonly type: "snooze-preset"; readonly preset: SnoozePreset }
  | {
      readonly type: "review-detail";
      readonly lines: readonly string[];
      readonly index: number;
      readonly count: number;
    }
  | { readonly type: "menu-title"; readonly text: string }
  | { readonly type: "review-decision"; readonly option: ProviderApprovalOption }
  | { readonly type: "more-options"; readonly index: number; readonly count: number }
  | { readonly type: "thread-title"; readonly title: string }
  | { readonly type: "ask-reset"; readonly reset: DeckReset }
  | { readonly type: "confirm-reset" }
  | { readonly type: "more-limits"; readonly index: number; readonly count: number }
  | { readonly type: "limit-notice"; readonly text: string; readonly detail?: string }
  | DeckUsageOption
  | { readonly type: "revert-prompt" | "confirm-revert" };

export interface DeckThread {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly title: string;
  readonly status: ThreadListStatus;
  readonly unread: boolean;
}

export interface DeckActiveThread extends DeckThread {
  /** The thread's provider, when its environment still lists it. */
  readonly driver: ProviderDriverKind | null;
  /** This connection may send, stop and answer here. */
  readonly canOperate: boolean;
  /** A run is under way that Stop would interrupt. */
  readonly stoppable: boolean;
}

export interface DeckLimitWindow {
  readonly id: string;
  /** The provider's own name for the limit, such as "Weekly · Fable". */
  readonly label: string;
  readonly kind: ServerProviderUsageWindow["kind"];
  /** Quota left across every account in the pool, 0 to 100. */
  readonly remainingPercent: number;
  /** When the next account in the pool resets; null when none reports a clock. */
  readonly resetsAt: number | null;
  /** The limit applies to some models only. */
  readonly modelSpecific: boolean;
}

/** A provider's accounts as the Usage page pools them: native logins and limit sources together. */
export interface DeckLimitPool {
  readonly accounts: ReadonlyArray<LimitAccount>;
  readonly driver: ProviderDriverKind;
  readonly name: string;
  readonly windows: ReadonlyArray<DeckLimitWindow>;
}

export interface DeckUsage {
  readonly metric: StreamDeckUsageMetric;
  readonly days: StreamDeckUsageDays;
  /** Each provider's usage per hour or day of the span, oldest first; null until it is read. */
  readonly series: ReadonlyArray<{
    readonly provider: UsageProviderKind;
    readonly points: ReadonlyArray<{ readonly costUsd: number; readonly totalTokens: number }>;
  }> | null;
}

export interface DeckQuestion {
  readonly requestId: RuntimeRequestId;
  readonly questionId: string;
  readonly options: ReadonlyArray<{ readonly label: string; readonly value: string }>;
}

/** What the keys are drawn from. Thread actions read `activeThread`, the thread on screen. */
export interface DeckSnapshot {
  readonly now: number;
  readonly activeThread: DeckActiveThread | null;
  /** In slot order. */
  readonly threads: ReadonlyArray<DeckThread>;
  readonly approval: PendingApproval | null;
  readonly question: DeckQuestion | null;
  readonly contextUsedPercent: number | null;
  readonly limitPools: ReadonlyArray<DeckLimitPool>;
  /** Whether the composer on screen holds a draft; null when no composer is on screen. */
  readonly micLevel: number | null;
  readonly canDictate: boolean;
  readonly dictating: boolean;
  readonly canRevert: boolean;
  readonly composerHasDraft: boolean | null;
  readonly usageSeries: (days: StreamDeckUsageDays) => DeckUsage["series"];
  readonly page: number;
  readonly pageCount: number;
  /** The shortcut a command key presses, as its label, or null when the command has none. */
  readonly commandShortcut: (command: KeybindingCommand) => string | null;
}

const BLANK_FACE: DeckFace = {
  icon: null,
  caption: "",
  logo: null,
  logoName: "",
  value: "",
  detail: "",
  tone: "neutral",
  meter: null,
  lines: null,
  active: false,
  selected: false,
};

const face = (fields: Partial<DeckFace>): DeckFace => ({ ...BLANK_FACE, active: true, ...fields });

export function deckFaceSignature(value: DeckFace): string {
  return JSON.stringify([
    value.icon,
    value.caption,
    value.logo,
    value.logoName,
    value.value,
    value.detail,
    value.tone,
    value.meter === null ? null : Math.round(value.meter * 100),
    value.lines?.map((line) => [line.color, line.points.map((point) => Math.round(point * 50))]) ??
      null,
    value.active,
    value.selected,
    value.corner,
    value.scopeLabel,
    value.textLines,
  ]);
}

const ATTENTION_RANK: Partial<Record<ThreadListStatus, number>> = {
  approval: 0,
  input: 1,
  action: 1,
  request: 2,
  failed: 3,
  limited: 4,
};

const UNREAD_RANK = 5;

function attentionRank(thread: DeckThread): number | null {
  return ATTENTION_RANK[thread.status] ?? (thread.unread ? UNREAD_RANK : null);
}

/** Sort key for thread keys: threads waiting on the user lead, most urgent first. */
export function deckThreadRank(thread: DeckThread): number {
  return attentionRank(thread) ?? UNREAD_RANK + 1;
}

/** The threads waiting on the user, most urgent first: requests, then failures, then unread. */
export function deckAttentionThreads(
  threads: ReadonlyArray<DeckThread>,
): ReadonlyArray<DeckThread> {
  return threads
    .flatMap((thread) => {
      const rank = attentionRank(thread);
      return rank === null ? [] : [{ thread, rank }];
    })
    .toSorted((left, right) => left.rank - right.rank)
    .map((entry) => entry.thread);
}

function threadStatusFace(thread: DeckThread): Pick<DeckFace, "icon" | "tone"> {
  switch (thread.status) {
    case "approval":
      return { icon: "shield", tone: "warning" };
    case "input":
    case "action":
      return { icon: "question", tone: "info" };
    case "request":
      return { icon: "guest", tone: "info" };
    case "working":
    case "preparing":
      return { icon: "clock", tone: "info" };
    case "waiting":
      return { icon: "clock", tone: "neutral" };
    case "failed":
      return { icon: "warning", tone: "danger" };
    case "limited":
      return { icon: "clock", tone: "warning" };
    case "connecting":
    case "reconnecting":
    case "offline":
      return { icon: "offline", tone: "neutral" };
    case "ready":
      return thread.unread ? { icon: "check", tone: "success" } : { icon: "chat", tone: "neutral" };
  }
}

/** The pool a limit key reads: the provider it names, else the thread's, else the first one. */
export function deckLimitPool(
  action: Extract<StreamDeckKeyAction, { type: "usage-limit" }>,
  snapshot: Pick<DeckSnapshot, "activeThread" | "limitPools">,
): DeckLimitPool | null {
  const { limitPools } = snapshot;
  const byDriver = (driver: ProviderDriverKind | null | undefined) =>
    driver == null ? undefined : limitPools.find((pool) => pool.driver === driver);
  if (action.driver !== undefined) return byDriver(action.driver) ?? null;
  return byDriver(snapshot.activeThread?.driver) ?? limitPools[0] ?? null;
}

/** A pool can hold several windows of one kind; the one for every model wins, then the emptiest. */
function limitWindow(
  pool: DeckLimitPool,
  action: Extract<StreamDeckKeyAction, { type: "usage-limit" }>,
): DeckLimitWindow | null {
  if (action.windowId !== undefined) {
    return pool.windows.find((window) => window.id === action.windowId) ?? null;
  }
  const windows = pool.windows.filter((window) => window.kind === action.window);
  return (
    windows.find((window) => !window.modelSpecific) ??
    windows.toSorted((left, right) => left.remainingPercent - right.remainingPercent)[0] ??
    null
  );
}

function limitFace(
  action: Extract<StreamDeckKeyAction, { type: "usage-limit" }>,
  snapshot: DeckSnapshot,
  resolve: MessageResolver,
): DeckFace {
  const pool = deckLimitPool(action, snapshot);
  const window = pool === null ? null : limitWindow(pool, action);
  const windowLabel =
    action.windowId !== undefined
      ? // "Weekly · Fable" names its model after the separator, which is what tells keys apart.
        (window?.label.split(" · ").at(-1) ?? action.windowId)
      : action.window === "session"
        ? resolve(msg({ context: "five-hour usage limit window, on a hardware key" })`5h`)
        : resolve(msg({ context: "abbreviation of week, a weekly usage limit" })`wk`);
  if (pool === null || window === null) {
    return {
      ...BLANK_FACE,
      caption: windowLabel,
      logo: pool?.driver ?? null,
      logoName: pool?.name ?? "",
      value: "–",
    };
  }
  const group = window.label.split(" · ").slice(0, -1).join(" · ");
  const showGroup =
    action.windowId !== undefined &&
    group &&
    pool.windows.some(
      (other) => other.id !== window.id && other.label.split(" · ").at(-1) === windowLabel,
    );
  const remaining = Math.max(0, Math.min(100, window.remainingPercent));
  const untilReset = window.resetsAt === null ? null : window.resetsAt - snapshot.now;
  return face({
    caption: windowLabel,
    ...(showGroup ? { scopeLabel: group } : {}),
    logo: pool.driver,
    logoName: pool.name,
    value: `${remaining}%`,
    detail:
      untilReset === null
        ? ""
        : untilReset >= 60_000
          ? `↻ ${formatDuration(untilReset, resolve)}`
          : resolve(msg({ context: "a usage limit is about to reset" })`Resetting`),
    tone: remaining <= 10 ? "danger" : remaining <= 30 ? "warning" : "success",
    meter: remaining / 100,
  });
}

// The Usage page's own series colors. Two of them follow the theme there; a key is always dark.
const DARK_SERIES_COLORS: Partial<Record<UsageProviderKind, string>> = {
  codex: "#f4f4f5",
  grok: "#b9b9bf",
};

function usageMetricLabel(metric: StreamDeckUsageMetric, resolve: MessageResolver): string {
  return metric === "cost" ? resolve(msg("Cost")) : resolve(msg("Tokens"));
}

function usageDaysLabel(days: StreamDeckUsageDays, resolve: MessageResolver): string {
  return days === 1
    ? resolve(msg({ context: "abbreviation, the past 24 hours" })`24h`)
    : resolve(msg({ context: "abbreviation, a number of days" })`${{ days }}d`);
}

/** The Usage page's chart at key size: a line per provider from zero, the largest drawn first. */
function usageGraphFace(usage: DeckUsage, resolve: MessageResolver): DeckFace {
  const detail = usageDaysLabel(usage.days, resolve);
  if (usage.series === null) return { ...BLANK_FACE, value: "–", detail };
  const series = usage.series
    .map(({ provider, points }) => {
      const amounts = points.map((point) =>
        usage.metric === "cost" ? point.costUsd : point.totalTokens,
      );
      return { provider, amounts, total: amounts.reduce((sum, amount) => sum + amount, 0) };
    })
    .filter((entry) => entry.total > 0)
    .toSorted((left, right) => right.total - left.total);
  const total = series.reduce((sum, entry) => sum + entry.total, 0);
  const peak = Math.max(0, ...series.flatMap((entry) => entry.amounts));
  return face({
    caption: usage.metric === "cost" ? formatUsd(total) : formatTokens(total),
    detail,
    lines: series.map(({ provider, amounts }) => ({
      color: DARK_SERIES_COLORS[provider] ?? PROVIDER_PRESENTATION[provider].color,
      points: amounts.map((amount) => (peak > 0 ? amount / peak : 0)),
    })),
  });
}

function approvalLabel(
  decision: Extract<StreamDeckKeyAction, { type: "approval" }>["decision"],
  resolve: MessageResolver,
): string {
  if (!decision) return resolve(msg("Review request"));
  if (decision === "accept") {
    return resolve(msg({ context: "verb, approve an agent's request" })`Approve`);
  }
  if (decision === "acceptForSession") {
    return resolve(msg({ context: "approve an agent's requests for this session" })`Approve all`);
  }
  return resolve(msg({ context: "verb, decline an agent's request" })`Decline`);
}

/** The label of a key's action, for the editor's list and for a key with nothing live to show. */
export function deckActionLabel(action: StreamDeckKeyAction, resolve: MessageResolver): string {
  switch (action.type) {
    case "usage-limit":
      return action.windowId !== undefined
        ? resolve(msg("Usage limit"))
        : action.window === "session"
          ? resolve(msg("5-hour limit"))
          : resolve(msg("Weekly limit"));
    case "context":
      return resolve(msg("Context window"));
    case "attention":
      return resolve(msg("Threads needing you"));
    case "thread":
      return resolve(msg`Thread ${{ slot: action.slot }}`);
    case "approval":
      return approvalLabel(action.decision, resolve);
    case "answer":
      return resolve(msg`Answer option ${{ option: action.option }}`);
    case "reply":
      return action.label;
    case "command":
      return commandLabel(action.command, resolve);
    case "dictation":
      return resolve(msg("Dictation"));
    case "revert":
      return resolve(msg("Revert last step"));
    case "stop":
      return resolve(msg({ context: "verb, stop the running agent" })`Stop`);
    case "usage-graph":
      return resolve(msg("Usage graph"));
    case "send":
      return resolve(msg("Send or stop"));
    case "clear":
      return resolve(msg("Clear the message"));
    case "page":
      return action.direction === "next"
        ? resolve(msg("Next page"))
        : resolve(msg("Previous page"));
  }
}

export function buildDeckFace(
  action: DeckKeyAction | null,
  snapshot: DeckSnapshot,
  resolve: MessageResolver,
): DeckFace {
  if (action === null) return BLANK_FACE;
  const { activeThread } = snapshot;
  const canAct = activeThread?.canOperate === true;
  switch (action.type) {
    case "usage-limit":
      return limitFace(action, snapshot, resolve);
    case "context": {
      const caption = resolve(msg({ context: "context window, on a hardware key" })`Context`);
      const used = snapshot.contextUsedPercent;
      if (used === null) return { ...BLANK_FACE, caption, value: "–" };
      return face({
        caption,
        value: `${Math.round(used)}%`,
        tone: used >= 95 ? "danger" : used >= 80 ? "warning" : "neutral",
        meter: used / 100,
      });
    }
    case "attention": {
      const waiting = deckAttentionThreads(snapshot.threads);
      const caption = resolve(msg({ context: "threads waiting on the user" })`Needs you`);
      const top = waiting[0];
      if (top === undefined) return { ...BLANK_FACE, caption, value: "0" };
      return face({
        caption,
        value: String(waiting.length),
        detail: top.title,
        tone: threadStatusFace(top).tone,
      });
    }
    case "thread": {
      const thread = snapshot.threads[action.slot - 1];
      if (thread === undefined) {
        return BLANK_FACE;
      }
      return face({
        ...threadStatusFace(thread),
        value: thread.title,
        selected:
          activeThread?.threadId === thread.threadId &&
          activeThread.environmentId === thread.environmentId,
      });
    }
    case "approval": {
      const value = approvalLabel(action.decision, resolve);
      const approval = snapshot.approval;
      const active =
        canAct &&
        !!approval &&
        (!action.decision ||
          !approval.options ||
          approval.options.some((option) => option.decision === action.decision));
      return face({
        value,
        active,
        icon: action.decision ? null : "shield",
        tone: action.decision === "decline" ? "danger" : "warning",
      });
    }
    case "answer": {
      const option = canAct ? snapshot.question?.options[action.option - 1] : undefined;
      if (option === undefined) {
        return { ...BLANK_FACE, caption: deckActionLabel(action, resolve) };
      }
      return face({ caption: String(action.option), value: option.label, tone: "info" });
    }
    case "reply": {
      const caption = resolve(msg({ context: "noun, a canned reply on a hardware key" })`Reply`);
      const sendable = canAct && action.text.trim().length > 0;
      return sendable
        ? face({ caption, value: action.label, tone: "info" })
        : { ...BLANK_FACE, caption, value: action.label };
    }
    case "command": {
      const value = commandLabel(action.command, resolve);
      const shortcut = snapshot.commandShortcut(action.command);
      return shortcut === null
        ? { ...BLANK_FACE, value, detail: resolve(msg("No shortcut")) }
        : face({ value, detail: shortcut });
    }
    case "dictation":
      return face({
        icon: "mic",
        meter: snapshot.micLevel,
        active: snapshot.canDictate || snapshot.dictating,
        tone: snapshot.dictating ? "danger" : "neutral",
      });
    case "revert":
      return face({ icon: "revert", active: snapshot.canRevert });
    case "send-on-release":
      return face({
        value: resolve(msg("Send on release")),
        detail: action.enabled ? resolve(msg("On")) : resolve(msg("Off")),
        selected: action.enabled,
      });
    case "revert-prompt":
      return face({ value: resolve(msg("Are you sure?")) });
    case "confirm-revert":
      return face({
        icon: "revert",
        value: resolve(msg("Revert")),
        tone: "danger",
        active: snapshot.canRevert,
      });
    case "stop":
      return face({ icon: "stop", tone: "danger", active: canAct && activeThread.stoppable });
    case "usage-graph": {
      const days = action.days ?? DEFAULT_USAGE_GRAPH.days;
      return usageGraphFace(
        {
          metric: action.metric ?? DEFAULT_USAGE_GRAPH.metric,
          days,
          series: snapshot.usageSeries(days),
        },
        resolve,
      );
    }
    case "thread-title":
      return face({ icon: "chat", value: action.title });
    case "thread-action":
      switch (action.operation) {
        case "settle":
          return face({ icon: "check", value: resolve(msg("Settle thread")), tone: "success" });
        case "pin":
          return face({ icon: "pin", value: resolve(msg("Pin thread")), tone: "info" });
        case "unpin":
          return face({ icon: "pin", value: resolve(msg("Unpin thread")), tone: "info" });
        case "snooze":
          return face({ icon: "clock", value: resolve(msg("Snooze")), tone: "warning" });
      }
    case "review-detail":
      return face({
        value: action.lines.join(" "),
        textLines: action.lines,
        ...(action.count > 1 ? { corner: `${action.index + 1}/${action.count} ›` } : {}),
      });
    case "menu-title":
      return face({ value: action.text });
    case "snooze-preset":
      return face({ value: action.preset.label, detail: action.preset.whenLabel, tone: "warning" });
    case "review-decision":
      return face({
        value: action.option.label,
        detail: action.option.warning ?? "",
        tone:
          action.option.decision === "accept"
            ? "success"
            : action.option.decision === "decline"
              ? "danger"
              : "warning",
      });
    case "ask-reset":
      return face({
        caption: `×${action.reset.count}`,
        value: action.reset.label,
        detail: action.reset.account,
        tone: "warning",
      });
    case "confirm-reset":
      return face({ value: resolve(msg("Use reset")), tone: "warning" });
    case "limit-notice":
      return face({ value: action.text, detail: action.detail ?? "" });
    case "more-options":
    case "more-limits":
      return face({ value: "›", detail: `${action.index + 1}/${action.count}` });
    case "usage-metric":
      return face({
        value: usageMetricLabel(action.metric, resolve),
        selected: action.selected,
        tone: action.selected ? "info" : "neutral",
      });
    case "usage-days":
      return face({
        value: usageDaysLabel(action.days, resolve),
        selected: action.selected,
        tone: action.selected ? "info" : "neutral",
      });
    case "back":
      return face({ value: "‹", detail: resolve(msg("Back")) });
    case "send": {
      if (activeThread?.stoppable) return face({ icon: "stop", tone: "danger", active: canAct });
      return face({
        icon: "send",
        tone: "info",
        active: snapshot.composerHasDraft === true && (activeThread === null || canAct),
      });
    }
    case "clear":
      return face({
        icon: "clear",
        active: snapshot.composerHasDraft === true || snapshot.dictating,
      });
    case "page": {
      const value = action.direction === "next" ? "›" : "‹";
      if (snapshot.pageCount < 2) return { ...BLANK_FACE, value };
      return face({ value, detail: `${snapshot.page + 1}/${snapshot.pageCount}` });
    }
  }
}
