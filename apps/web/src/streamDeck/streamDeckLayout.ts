import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import type {
  StreamDeckKeyAction,
  StreamDeckPage,
  StreamDeckSettings,
} from "@t3tools/contracts/streamDeck";
import { msg } from "gt-react";

import type { DeckKeyAction } from "./streamDeckFaces";

/** The grid drawn in settings before a device has been connected: a Stream Deck MK.2. */
export const FALLBACK_DECK_GRID = { columns: 5, rows: 3 } as const;

/** A key's label follows the app's language; what it sends to the agent stays English. */
export const DEFAULT_REPLY = {
  label: msg({ context: "verb, tells the agent to carry on" })`Continue`,
  // oxlint-disable-next-line t3code/no-untranslated-copy -- sent to the agent, which reads English
  text: "Continue.",
} as const;

export const DEFAULT_DICTATION_KEY = { type: "dictation", sendOnRelease: true } as const;

export const DEFAULT_USAGE_GRAPH = { type: "usage-graph", metric: "tokens", days: 1 } as const;
type GraphKey = Extract<StreamDeckKeyAction, { type: "usage-graph" }>;
export type GraphOptions = Required<Pick<GraphKey, "metric" | "days">>;

function resolveGraph(
  key: GraphKey,
  settings: Pick<StreamDeckSettings, "usageMetric" | "usageDays">,
) {
  return {
    type: key.type,
    metric: key.metric ?? settings.usageMetric ?? DEFAULT_USAGE_GRAPH.metric,
    days: key.days ?? settings.usageDays ?? DEFAULT_USAGE_GRAPH.days,
  };
}

const DEFAULT_ROWS = [
  [
    { type: "usage-limit", driver: ProviderDriverKind.make("claudeAgent"), window: "session" },
    { type: "usage-limit", driver: ProviderDriverKind.make("codex"), window: "weekly" },
    { type: "usage-limit", driver: ProviderDriverKind.make("antigravity"), window: "session" },
    null,
    { type: "usage-graph" },
  ],
  [1, 2, 3, 4, 5].map((slot) => ({ type: "thread", slot })),
  [{ type: "revert" }, { type: "send" }, DEFAULT_DICTATION_KEY, { type: "clear" }],
] as const satisfies ReadonlyArray<ReadonlyArray<StreamDeckKeyAction | null>>;

export function defaultStreamDeckPages(
  keyCount: number,
  columns: number,
): ReadonlyArray<StreamDeckPage> {
  if (keyCount <= 0) return [];
  if (columns >= 5 && keyCount >= columns * 2 + DEFAULT_ROWS[2].length) {
    return [
      {
        keys: padKeys(
          DEFAULT_ROWS.flatMap((row) => padKeys(row, columns)),
          keyCount,
        ),
      },
    ];
  }
  if (keyCount === 1) return [{ keys: [DEFAULT_ROWS[0][0]] }];
  const perPage = keyCount - 1;
  return DEFAULT_ROWS.flatMap((row) => {
    const actions = row.filter((key) => key !== null);
    const pages: StreamDeckPage[] = [];
    for (let start = 0; start < actions.length; start += perPage) {
      pages.push({
        keys: [
          ...padKeys(actions.slice(start, start + perPage), perPage),
          { type: "page", direction: "next" },
        ],
      });
    }
    return pages;
  });
}

function padKeys(
  keys: ReadonlyArray<StreamDeckKeyAction | null>,
  keyCount: number,
): ReadonlyArray<StreamDeckKeyAction | null> {
  return Array.from({ length: keyCount }, (_, index) => {
    const key = keys[index];
    // Layouts saved before the microphone key bound the dictation keyboard shortcut.
    return key?.type === "command" && key.command === "composer.dictation"
      ? { type: "dictation", sendOnRelease: false }
      : (key ?? null);
  });
}

/** The pages to draw: the saved layout fitted to this deck's key count, or the default. */
export function resolveStreamDeckPages(
  settings: Pick<StreamDeckSettings, "pages" | "usageMetric" | "usageDays">,
  keyCount: number,
  columns: number,
): ReadonlyArray<StreamDeckPage> {
  const pages = settings.pages?.length ? settings.pages : defaultStreamDeckPages(keyCount, columns);
  return pages.map((page) => ({
    keys: padKeys(page.keys, keyCount).map((key) =>
      key?.type === "usage-graph" ? resolveGraph(key, settings) : key,
    ),
  }));
}

export function updateGraphKey(
  pages: ReadonlyArray<StreamDeckPage>,
  page: number,
  slot: number,
  patch: Partial<GraphOptions>,
) {
  const key = pages[page]?.keys[slot];
  return key?.type === "usage-graph"
    ? withStreamDeckKey(pages, page, slot, { ...key, ...patch })
    : pages;
}

export function applyDeckSettingsPatch(
  settings: StreamDeckSettings,
  patch: Partial<StreamDeckSettings>,
): StreamDeckSettings {
  if (patch.pages === undefined) return { ...settings, ...patch };
  const { usageMetric: _oldMetric, usageDays: _oldDays, ...rest } = settings;
  const pages =
    patch.pages?.map((page) => ({
      keys: page.keys.map((key) =>
        key?.type === "usage-graph" ? resolveGraph(key, settings) : key,
      ),
    })) ?? null;
  return { ...rest, ...patch, pages };
}

const USAGE_METRICS = [
  { type: "usage-metric", metric: "cost" },
  { type: "usage-metric", metric: "tokens" },
] as const;
const USAGE_SPANS = [
  { type: "usage-days", days: 1 },
  { type: "usage-days", days: 7 },
  { type: "usage-days", days: 30 },
  { type: "usage-days", days: 90 },
] as const;

/**
 * The page a usage graph key opens: the graph, what it can chart, the spans, and a way back in
 * the last key. A deck too small for a row of each runs them together, and compact decks offer the next metric
 * or span when individual choices cannot fit.
 */
export function usageOptionKeys(
  grid: {
    readonly columns: number;
    readonly rows: number;
  },
  graph: GraphKey,
): ReadonlyArray<DeckKeyAction | null> {
  const keyCount = grid.columns * grid.rows;
  const keys: Array<DeckKeyAction | null> = Array.from({ length: keyCount }, () => null);
  if (keyCount === 0) return keys;
  const metrics = USAGE_METRICS.map((key) => ({ ...key, selected: key.metric === graph.metric }));
  const spans = USAGE_SPANS.map((key) => ({ ...key, selected: key.days === graph.days }));
  const rowsFit = grid.columns >= USAGE_SPANS.length && grid.rows >= 3;
  if (rowsFit) {
    [graph, ...metrics].forEach((key, column) => (keys[column] = key));
    spans.forEach((key, column) => (keys[grid.columns + column] = key));
  } else {
    const nextMetric = metrics.find((key) => !key.selected)!;
    const nextSpan = spans[(spans.findIndex((key) => key.selected) + 1) % spans.length]!;
    const options =
      keyCount >= 8
        ? [graph, ...metrics, ...spans]
        : keyCount === 7
          ? [...metrics, ...spans]
          : keyCount === 6
            ? [nextMetric, ...spans]
            : [nextMetric, nextSpan];
    options.slice(0, keyCount - 1).forEach((key, at) => {
      keys[at] = key;
    });
  }
  keys[keyCount - 1] = { type: "back" };
  return keys;
}

export function dictationOptionKeys(
  keyCount: number,
  enabled: boolean,
): ReadonlyArray<DeckKeyAction | null> {
  const keys = Array<DeckKeyAction | null>(keyCount).fill(null);
  if (keyCount >= 2) {
    keys[0] = { type: "send-on-release", enabled };
    keys[keyCount - 1] = { type: "back" };
  }
  return keys;
}

export function revertOptionKeys(
  keyCount: number,
  opener: number,
): ReadonlyArray<DeckKeyAction | null> {
  const keys = Array<DeckKeyAction | null>(keyCount).fill(null);
  if (keyCount < 2) return keys;
  // A double press on the original key must never confirm.
  const confirm = opener === keyCount - 2 ? keyCount - 1 : keyCount - 2;
  keys[confirm] = { type: "confirm-revert" };
  keys[confirm === keyCount - 1 ? keyCount - 2 : keyCount - 1] = { type: "back" };
  const prompt = keys.indexOf(null);
  if (prompt !== -1) keys[prompt] = { type: "revert-prompt" };
  return keys;
}

export function withStreamDeckKey(
  pages: ReadonlyArray<StreamDeckPage>,
  pageIndex: number,
  keyIndex: number,
  action: StreamDeckKeyAction | null,
): ReadonlyArray<StreamDeckPage> {
  return pages.map((page, index) =>
    index === pageIndex
      ? {
          keys: Array.from({ length: Math.max(page.keys.length, keyIndex + 1) }, (_, at) =>
            at === keyIndex ? action : (page.keys[at] ?? null),
          ),
        }
      : page,
  );
}
