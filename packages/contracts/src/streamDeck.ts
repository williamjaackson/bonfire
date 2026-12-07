import * as Schema from "effect/Schema";

import { ForwardCompatibleNullable, PositiveInt, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { KeybindingCommand } from "./keybindings.ts";
import { ProviderDriverKind } from "./providerInstance.ts";

export const StreamDeckLimitWindow = Schema.Literals(["session", "weekly"]);
export type StreamDeckLimitWindow = typeof StreamDeckLimitWindow.Type;

export const StreamDeckApprovalDecision = Schema.Literals([
  "accept",
  "acceptForSession",
  "decline",
]);
export type StreamDeckApprovalDecision = typeof StreamDeckApprovalDecision.Type;

export const StreamDeckUsageMetric = Schema.Literals(["cost", "tokens"]);
export type StreamDeckUsageMetric = typeof StreamDeckUsageMetric.Type;

/** The spans the Usage page offers; one day is charted by the hour. */
export const StreamDeckUsageDays = Schema.Literals([1, 7, 30, 90]);
export type StreamDeckUsageDays = typeof StreamDeckUsageDays.Type;

/** What one key shows and does. Thread actions act on the thread on screen. */
export const StreamDeckKeyAction = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("usage-limit"),
    window: StreamDeckLimitWindow,
    /** Whose pooled accounts to show. Absent follows the provider of the thread on screen. */
    driver: Schema.optionalKey(ProviderDriverKind),
    /** One limit by its id, such as a model's weekly limit. When present it replaces `window`. */
    windowId: Schema.optionalKey(TrimmedNonEmptyString),
  }),
  Schema.Struct({ type: Schema.Literal("context") }),
  Schema.Struct({ type: Schema.Literal("attention") }),
  Schema.Struct({ type: Schema.Literal("thread"), slot: PositiveInt }),
  Schema.Struct({
    type: Schema.Literal("approval"),
    decision: Schema.optionalKey(StreamDeckApprovalDecision),
  }),
  Schema.Struct({ type: Schema.Literal("answer"), option: PositiveInt }),
  Schema.Struct({
    type: Schema.Literal("reply"),
    label: Schema.String.check(Schema.isMaxLength(24)),
    text: Schema.String.check(Schema.isMaxLength(4_000)),
  }),
  Schema.Struct({ type: Schema.Literal("command"), command: KeybindingCommand }),
  Schema.Struct({ type: Schema.Literal("dictation"), sendOnRelease: Schema.Boolean }),
  Schema.Struct({ type: Schema.Literal("revert") }),
  Schema.Struct({ type: Schema.Literal("stop") }),
  /** Submits the composer's draft, or stops the thread while it runs. */
  Schema.Struct({ type: Schema.Literal("send") }),
  /** Empties the composer's draft. */
  Schema.Struct({ type: Schema.Literal("clear") }),
  /** Charts usage over time; a press opens a page of its options. */
  Schema.Struct({
    type: Schema.Literal("usage-graph"),
    metric: Schema.optionalKey(StreamDeckUsageMetric),
    days: Schema.optionalKey(StreamDeckUsageDays),
  }),
  Schema.Struct({ type: Schema.Literal("page"), direction: Schema.Literals(["next", "previous"]) }),
]);
export type StreamDeckKeyAction = typeof StreamDeckKeyAction.Type;

export const StreamDeckPage = Schema.Struct({
  /**
   * By key index, left to right then top to bottom; null is an empty key. An action this build
   * cannot read becomes an empty key: a failed decode would take every client setting with it.
   */
  keys: Schema.Array(ForwardCompatibleNullable(StreamDeckKeyAction)),
});
export type StreamDeckPage = typeof StreamDeckPage.Type;

export const StreamDeckSettings = Schema.Struct({
  enabled: Schema.Boolean,
  brightness: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
  /** Null until the layout is edited; the client then draws its default for the connected model. */
  pages: Schema.NullOr(Schema.Array(StreamDeckPage)),
  // Older layouts stored graph options once per deck, including when pages was null.
  usageMetric: Schema.optionalKey(StreamDeckUsageMetric),
  usageDays: Schema.optionalKey(StreamDeckUsageDays),
});
export type StreamDeckSettings = typeof StreamDeckSettings.Type;

export const DEFAULT_STREAM_DECK_SETTINGS: StreamDeckSettings = {
  enabled: false,
  brightness: 100,
  pages: null,
};
