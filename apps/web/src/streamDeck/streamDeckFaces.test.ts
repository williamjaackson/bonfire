import { EnvironmentId, RuntimeRequestId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { StreamDeckKeyAction } from "@t3tools/contracts/streamDeck";
import { mSource } from "gt-react";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  buildDeckFace,
  deckAttentionThreads,
  type DeckActiveThread,
  type DeckLimitPool,
  type DeckSnapshot,
  type DeckThread,
} from "./streamDeckFaces";
import { availableDeckResets, limitPageKeys, type DeckLimitPage } from "./streamDeckLimits";
import { createThreadKeyGesture, threadBank } from "./streamDeckThreads";
import { choiceMenuKeys, type DeckChoiceMenu } from "./streamDeckMenus";
import { createDeckMic } from "./streamDeckMic";
import {
  applyDeckSettingsPatch,
  DEFAULT_USAGE_GRAPH,
  defaultStreamDeckPages,
  resolveStreamDeckPages,
  revertOptionKeys,
  updateGraphKey,
  usageOptionKeys,
} from "./streamDeckLayout";

const thread = (id: string, fields: Partial<DeckThread> = {}): DeckThread => ({
  environmentId: EnvironmentId.make("environment"),
  threadId: ThreadId.make(id),
  title: id,
  status: "ready",
  unread: false,
  ...fields,
});

const activeThread = (fields: Partial<DeckActiveThread> = {}): DeckActiveThread => ({
  ...thread("active"),
  driver: ProviderDriverKind.make("codex"),
  canOperate: true,
  stoppable: true,
  ...fields,
});

const snapshot = (fields: Partial<DeckSnapshot> = {}): DeckSnapshot => ({
  now: 0,
  activeThread: activeThread(),
  threads: [],
  approval: {
    requestId: RuntimeRequestId.make("approval"),
    requestKind: "command",
    createdAt: new Date(0).toISOString(),
    responseCapability: "live",
  },
  micLevel: null,
  question: {
    requestId: RuntimeRequestId.make("question"),
    questionId: "choice",
    options: [{ label: "Yes", value: "yes" }],
  },
  contextUsedPercent: null,
  limitPools: [],
  composerHasDraft: true,
  canDictate: true,
  dictating: false,
  canRevert: false,
  usageSeries: () => null,
  page: 0,
  pageCount: 1,
  commandShortcut: () => null,
  ...fields,
});

const THREAD_ACTIONS: ReadonlyArray<StreamDeckKeyAction> = [
  { type: "approval", decision: "accept" },
  { type: "approval", decision: "decline" },
  { type: "answer", option: 1 },
  { type: "reply", label: "Continue", text: "Continue." },
  { type: "stop" },
  { type: "send" },
];

describe("buildDeckFace", () => {
  it("lights thread keys only for a connection that may operate the thread on screen", () => {
    const lit = (state: DeckSnapshot) =>
      THREAD_ACTIONS.map((action) => buildDeckFace(action, state, mSource).active);

    const dark = THREAD_ACTIONS.map(() => false);

    expect(lit(snapshot())).toEqual(THREAD_ACTIONS.map(() => true));
    expect(lit(snapshot({ activeThread: activeThread({ canOperate: false }) }))).toEqual(dark);
    expect(lit(snapshot({ activeThread: null, composerHasDraft: null }))).toEqual(dark);
  });

  it("keeps response keys dark until the thread asks", () => {
    const idle = snapshot({
      approval: null,
      question: null,
      activeThread: activeThread({ stoppable: false }),
    });

    expect(THREAD_ACTIONS.map((action) => buildDeckFace(action, idle, mSource).active)).toEqual([
      false,
      false,
      false,
      true,
      false,
      true,
    ]);
  });

  it("turns the send key into stop while the thread runs", () => {
    const send = (state: DeckSnapshot) => buildDeckFace({ type: "send" }, state, mSource);
    const idle = snapshot({ activeThread: activeThread({ stoppable: false }) });

    expect(send(snapshot()).icon).toBe("stop");
    expect(send(idle).icon).toBe("send");
    expect(send({ ...idle, composerHasDraft: false }).active).toBe(false);
  });
});

describe("usage limit keys", () => {
  const pool = (driver: string, session: number) => ({
    driver: ProviderDriverKind.make(driver),
    name: driver,
    accounts: [],
    windows: [
      {
        id: "model",
        label: "Session · Model",
        kind: "session" as const,
        remainingPercent: 5,
        resetsAt: null,
        modelSpecific: true,
      },
      {
        id: "all",
        label: "Session",
        kind: "session" as const,
        remainingPercent: session,
        resetsAt: null,
        modelSpecific: false,
      },
    ],
  });
  const limitPools = [pool("claudeAgent", 80), pool("codex", 40)];
  const shown = (action: StreamDeckKeyAction, state: DeckSnapshot) =>
    buildDeckFace(action, state, mSource).value;

  it("follow the provider of the thread on screen unless the key names one", () => {
    const state = snapshot({ limitPools });

    expect(shown({ type: "usage-limit", window: "session" }, state)).toBe("40%");
    expect(
      shown(
        { type: "usage-limit", window: "session", driver: ProviderDriverKind.make("claudeAgent") },
        state,
      ),
    ).toBe("80%");
    expect(
      shown(
        { type: "usage-limit", window: "session", driver: ProviderDriverKind.make("cursor") },
        state,
      ),
    ).toBe("–");
  });
});

describe("deckAttentionThreads", () => {
  it("puts requests ahead of failures and unread completions, and skips the rest", () => {
    const waiting = deckAttentionThreads([
      thread("unread", { unread: true }),
      thread("working", { status: "working" }),
      thread("failed", { status: "failed" }),
      thread("question", { status: "input" }),
      thread("approval", { status: "approval" }),
    ]);

    expect(waiting.map((entry) => entry.threadId)).toEqual([
      "approval",
      "question",
      "failed",
      "unread",
    ]);
  });
});

describe("defaultStreamDeckPages", () => {
  it.each([
    [6, 3],
    [8, 4],
    [15, 5],
    [32, 8],
  ])("gives every page of a %i-key deck a way to the next", (keyCount, columns) => {
    const pages = defaultStreamDeckPages(keyCount, columns);

    expect(pages.every((page) => page.keys.length === keyCount)).toBe(true);
    if (pages.length > 1) {
      expect(pages.every((page) => page.keys.some((key) => key?.type === "page"))).toBe(true);
    }
  });
});

it("requires a different physical key to confirm a rewind and always provides Back", () => {
  for (const count of [2, 6, 15, 32]) {
    for (let opener = 0; opener < count; opener++) {
      const page = revertOptionKeys(count, opener);
      expect(page[opener]?.type).not.toBe("confirm-revert");
      expect(page.filter((key) => key?.type === "confirm-revert")).toHaveLength(1);
      expect(page.filter((key) => key?.type === "back")).toHaveLength(1);
    }
  }
});

describe("microphone key gestures", () => {
  it.each(["hold", "double tap"] as const)(
    "Clear discards a %s without a late send or settings page",
    (gesture) => {
      vi.useFakeTimers();
      try {
        const recording = { release: vi.fn(), cancel: vi.fn() };
        const handlers = { start: vi.fn(() => recording), settings: vi.fn(), changed: vi.fn() };
        const mic = createDeckMic(handlers);
        mic.down(1);
        if (gesture === "hold") vi.runOnlyPendingTimers();
        else {
          mic.up(1);
          mic.down(1);
          mic.up(1);
        }
        expect(handlers.start).toHaveBeenCalledTimes(1);
        expect(mic.cancel()).toBe(true);
        expect(recording.cancel).toHaveBeenCalledTimes(1);
        mic.up(1);
        vi.runAllTimers();
        expect(recording.release).not.toHaveBeenCalled();
        expect(handlers.settings).not.toHaveBeenCalled();
        mic.down(1);
        mic.up(1);
        vi.runAllTimers();
        expect(handlers.settings).toHaveBeenCalledExactlyOnceWith(1);
        expect(handlers.start).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    },
  );
});

it("only offers confirmation for the same eligible account and credit on a different key", () => {
  const now = Date.parse("2026-11-01T00:00:00Z");
  const pool: DeckLimitPool = {
    driver: ProviderDriverKind.make("claudeAgent"),
    name: "Claude",
    windows: [],
    accounts: [
      {
        key: "local",
        driver: ProviderDriverKind.make("claudeAgent"),
        displayName: "Work",
        email: undefined,
        sourceLabel: null,
        environments: [],
        plan: undefined,
        accentColor: undefined,
        redeem: {
          environmentId: EnvironmentId.make("desktop"),
          input: { instanceId: ProviderInstanceId.make("claude") },
        },
        limits: {
          checkedAt: new Date(now).toISOString(),
          windows: [],
          resetCredits: {
            availableCount: 2,
            options: [
              {
                creditId: "fable",
                label: "Fable reset",
                description: "Fable",
                availableCount: 2,
                expiresAt: new Date(now + 1000).toISOString(),
              },
            ],
          },
        },
      },
    ],
  };
  const resets = availableDeckResets(pool, now, () => true, mSource);
  expect(resets).toHaveLength(1);
  const reset = resets[0]!;
  expect(reset.input).toEqual({ instanceId: "claude", creditId: "fable" });
  expect(availableDeckResets(pool, now, () => false, mSource)).toEqual([]);
  expect(availableDeckResets(pool, now + 1000, () => true, mSource)).toEqual([]);
  const page: DeckLimitPage = {
    source: { type: "usage-limit", window: "session" },
    index: 0,
    confirmation: null,
    notice: null,
  };
  const menu = limitPageKeys(page, pool, resets, 6, mSource);
  expect(menu.some((key) => key?.type === "ask-reset")).toBe(true);
  expect(menu.some((key) => key?.type === "confirm-reset")).toBe(false);
  for (const opener of [0, 4, 5]) {
    const confirming = { ...page, confirmation: { reset, opener } };
    const keys = limitPageKeys(confirming, pool, resets, 6, mSource);
    expect(keys[opener]?.type).not.toBe("confirm-reset");
    expect(keys.filter((key) => key?.type === "confirm-reset")).toHaveLength(1);
    expect(keys.some((key) => key?.type === "back")).toBe(true);
    const changedAccount = availableDeckResets(
      {
        ...pool,
        accounts: pool.accounts.map((account) => ({ ...account, email: "changed@example.test" })),
      },
      now,
      () => true,
      mSource,
    );
    expect(
      limitPageKeys(confirming, pool, changedAccount, 6, mSource).some(
        (key) => key?.type === "confirm-reset",
      ),
    ).toBe(false);
  }
});

it("treats a sweep as one page change without opening any thread along the way", () => {
  vi.useFakeTimers();
  try {
    const select = vi.fn();
    const swipe = vi.fn();
    const gesture = createThreadKeyGesture(select);
    for (const position of [8, 7, 6])
      gesture.press(position, thread(String(position)), false, 5, true, swipe);
    vi.runAllTimers();
    expect(swipe).toHaveBeenCalledExactlyOnceWith(1);
    expect(select).not.toHaveBeenCalled();
    gesture.press(7, thread("selected"), true, 5, true, swipe);
    vi.runAllTimers();
    expect(select).toHaveBeenCalledExactlyOnceWith(thread("selected"), true, 7);
    const layout = [
      { type: "thread", slot: 2 },
      { type: "clear" },
      { type: "thread", slot: 4 },
    ] as const;
    expect(threadBank(layout, 5, 1, 5).keys).toEqual([
      { type: "thread", slot: 1 },
      { type: "clear" },
      { type: "thread", slot: 3 },
    ]);
    expect(threadBank(layout, 5, 2, 5).keys[0]).toEqual({ type: "thread", slot: 5 });
    expect(threadBank(layout, 5, 1, 2)).toEqual({ count: 1, index: 0, keys: layout });
    const fiveKeys = Array.from({ length: 5 }, (_, i) => ({
      type: "thread" as const,
      slot: i + 1,
    }));
    expect(
      threadBank(fiveKeys, 11, 1, 5).keys.map((key) => key?.type === "thread" && key.slot),
    ).toEqual([6, 7, 8, 9, 10]);
    expect(threadBank(fiveKeys, 11, 2, 5).keys[0]).toEqual({ type: "thread", slot: 11 });
  } finally {
    vi.useRealTimers();
  }
});

it("keeps the review key separate from provider decisions and cannot answer a replacement request", () => {
  const approval = {
    ...snapshot().approval!,
    options: [{ decision: "decline" as const, label: "Deny" }],
  };
  for (const opener of [0, 5]) {
    const menu: DeckChoiceMenu = {
      kind: "approval",
      threadKey: "thread",
      requestId: approval.requestId,
      index: 0,
      opener,
      detailPage: 0,
    };
    const page = choiceMenuKeys(menu, 6, approval, mSource);
    expect(page[opener]?.type).not.toBe("review-decision");
    expect(page.filter((key) => key?.type === "review-decision")).toEqual([
      { type: "review-decision", option: approval.options[0] },
    ]);
    const next = { ...approval, requestId: RuntimeRequestId.make("different") };
    expect(
      choiceMenuKeys(menu, 6, next, mSource).some((key) => key?.type === "review-decision"),
    ).toBe(false);
  }
});

it("keeps the saved span and metric of each graph when migrating a shared layout and editing one key", () => {
  const legacy = {
    enabled: true,
    brightness: 75,
    usageMetric: "cost",
    usageDays: 30,
    pages: [
      { keys: [{ type: "usage-graph" }, { type: "usage-graph" }] },
      { keys: [DEFAULT_USAGE_GRAPH] },
    ],
  } as const;
  const patch = updateGraphKey(legacy.pages, 0, 0, { days: 7 });
  const saved = applyDeckSettingsPatch(legacy, { pages: patch });
  expect(saved.pages?.map((page) => page.keys)).toEqual([
    [
      { type: "usage-graph", metric: "cost", days: 7 },
      { type: "usage-graph", metric: "cost", days: 30 },
    ],
    [DEFAULT_USAGE_GRAPH],
  ]);
  expect(saved).not.toHaveProperty("usageMetric");
  expect(resolveStreamDeckPages({ ...legacy, pages: null }, 15, 5)[0]?.keys[4]).toEqual({
    type: "usage-graph",
    metric: "cost",
    days: 30,
  });
  const next = usageOptionKeys({ columns: 3, rows: 2 }, DEFAULT_USAGE_GRAPH);
  expect(next.some((key) => key?.type === "usage-metric" && key.metric === "cost")).toBe(true);
});
