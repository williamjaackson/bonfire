import { choiceMenuKeys, approvalOptions, type DeckChoiceMenu } from "./streamDeckMenus";
import { resolveSnoozePresets, pickSnoozePreset } from "../components/Sidebar.snooze";
import { threadBank, threadActionKeys, createThreadKeyGesture } from "./streamDeckThreads";
import { availableDeckResets, limitPageKeys, type DeckLimitPage } from "./streamDeckLimits";
import { RESET_CREDIT_OUTCOME } from "../components/usage/resetCreditOutcome";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { deckComposer, deckRevert, deckThreadActions, subscribeDeckChat } from "./streamDeckChat";
import {
  deriveLatestContextWindowSnapshot,
  latestProviderTurnTokenUsage,
} from "@t3tools/client-runtime/state/context-window";
import { providerClients } from "@t3tools/client-runtime/provider-clients";
import { threadRuntimeIsActive } from "@t3tools/client-runtime/state/models";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import { isAtomCommandInterrupted, runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
} from "@t3tools/client-runtime/state/thread-status";
import { refreshUsageLimits, resetCreditFailureText } from "@t3tools/client-runtime/state/usage";
import { AuthOrchestrationOperateScope, AuthProvidersManageScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type {
  StreamDeckPage,
  StreamDeckSettings,
  StreamDeckUsageDays,
} from "@t3tools/contracts/streamDeck";
import type { UsageSummaryInput } from "@t3tools/contracts/usage";
import { enumerateDays, enumerateHourStarts, makeWindow } from "@t3tools/shared/usageFormat";
import {
  collectLimitAccounts,
  collectLimitPools,
  displayLimitWindows,
  type LimitPresentations,
} from "@t3tools/shared/usageLimits";
import type { AnyRouter } from "@tanstack/react-router";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { mergeAnsweredUsage } from "@t3tools/client-runtime/state/usage-selection";
import { getLocale, getMessages, type M, mSource, msg, onLocaleChange } from "gt-react";

import { toastManager } from "../components/ui/toast";
import {
  type ComposerThreadDraftState,
  type ComposerThreadTarget,
  type DraftId,
  useComposerDraftStore,
} from "../composerDraftStore";
import {
  getClientSettings,
  subscribeClientSettings,
  persistClientSettingsUpdate,
} from "../hooks/useSettings";
import { newMessageId } from "../lib/utils";
import { derivePendingApprovals, derivePendingUserInputs } from "../session-logic";
import { environmentPresentations } from "../state/presentation";
import { primaryServerKeybindingsAtom, serverEnvironment } from "../state/server";
import { environmentSession, readEnvironmentScope } from "../state/session";
import { usageStatusesAtom } from "../state/usage";
import {
  environmentThreadDetails,
  environmentThreadShells,
  threadEnvironment,
} from "../state/threads";
import { pressCommandShortcut, readCommandShortcutLabel } from "./streamDeckCommands";
import {
  createStreamDeckDevice,
  type StreamDeckDevice,
  type StreamDeckDeviceState,
} from "./streamDeckDevice";
import {
  buildDeckFace,
  deckAttentionThreads,
  deckLimitPool,
  deckFaceSignature,
  deckThreadRank,
  type DeckFace,
  type DeckKeyAction,
  type DeckLimitPool,
  type DeckLimitWindow,
  type DeckSnapshot,
  type DeckThread,
  type DeckUsage,
} from "./streamDeckFaces";
import {
  FALLBACK_DECK_GRID,
  resolveStreamDeckPages,
  applyDeckSettingsPatch,
  updateGraphKey,
  DEFAULT_USAGE_GRAPH,
  revertOptionKeys,
  usageOptionKeys,
  withStreamDeckKey,
  dictationOptionKeys,
} from "./streamDeckLayout";
import { getDeckLogoVersion, subscribeDeckLogos } from "./streamDeckLogos";
import { createDeckMic } from "./streamDeckMic";
import { drawDeckFace } from "./streamDeckRender";

/** What the settings page draws: the deck as it is right now. */
export interface StreamDeckView {
  readonly device: StreamDeckDeviceState;
  readonly columns: number;
  readonly rows: number;
  readonly pages: ReadonlyArray<StreamDeckPage>;
  readonly page: number;
  /** False while the deck shows a page of its own making, whose keys are not the layout's. */
  readonly editable: boolean;
  /** What the deck shows, by position. */
  readonly faces: ReadonlyArray<DeckFace>;
  /** The pools and their limits by name, for the editor's pickers. */
  readonly limitPools: ReadonlyArray<{
    readonly driver: DeckLimitPool["driver"];
    readonly name: string;
    readonly windows: ReadonlyArray<Pick<DeckLimitWindow, "id" | "label">>;
  }>;
}

// The deck paints outside React, so it keeps the active locale's loaded catalog here.
let m: M = mSource;

function subscribeDeckMessages(listener: () => void): () => void {
  const refresh = async () => {
    const locale = getLocale();
    const next = await getMessages();
    if (locale !== getLocale()) return;
    m = next;
    listener();
  };
  void refresh();
  return onLocaleChange(() => void refresh());
}

export function updateStreamDeckSettings(
  patch:
    | Partial<StreamDeckSettings>
    | ((settings: StreamDeckSettings) => Partial<StreamDeckSettings>),
) {
  return persistClientSettingsUpdate((current) => ({
    ...current,
    streamDeck: applyDeckSettingsPatch(
      current.streamDeck,
      typeof patch === "function" ? patch(current.streamDeck) : patch,
    ),
  })).catch(async () => {
    const resolve = await getMessages();
    toastManager.add({ type: "error", title: resolve(msg("Could not save. Try again.")) });
    return null;
  });
}

// Thread shells tick while agents stream; one redraw pass covers a burst of them.
const REFRESH_DELAY_MS = 80;
// Reset countdowns show minutes.
const CLOCK_TICK_MS = 30_000;
const USAGE_WINDOW_MS = 10 * 60_000;

const EMPTY_VIEW: StreamDeckView = {
  device: { status: "unsupported" },
  columns: FALLBACK_DECK_GRID.columns,
  rows: FALLBACK_DECK_GRID.rows,
  pages: [],
  page: 0,
  editable: true,
  faces: [],
  limitPools: [],
};

/**
 * The Usage page's pools, so a key and that page agree. Pooling walks every account of every
 * environment and limit source, so the result is kept until the inputs or the clock tick change.
 */
function createLimitPoolReader() {
  let cached: {
    readonly presentations: LimitPresentations;
    readonly tick: number;
    readonly pools: ReadonlyArray<DeckLimitPool>;
  } | null = null;
  return (presentations: LimitPresentations, now: number): ReadonlyArray<DeckLimitPool> => {
    const tick = Math.floor(now / CLOCK_TICK_MS);
    if (cached?.presentations === presentations && cached.tick === tick) return cached.pools;
    const pools = collectLimitPools(collectLimitAccounts(presentations), now).map((pool) => ({
      accounts: pool.accounts,
      driver: pool.driver,
      name: providerClients.get(pool.driver)?.label ?? String(pool.driver),
      windows: displayLimitWindows(pool).map((window) => ({
        id: window.id,
        label: window.label,
        kind: window.kind,
        remainingPercent: window.remainingPercent,
        resetsAt: window.resets.find((reset) => reset.at > now)?.at ?? null,
        modelSpecific: window.members.every((member) => member.window.modelIds !== undefined),
      })),
    }));
    cached = { presentations, tick, pools };
    return pools;
  };
}

const NO_USAGE = { costUsd: 0, totalTokens: 0 };

/**
 * Usage over the deck's span, loaded only while a graph key is on the page shown. The window is
 * kept for a while because each new one has every environment scan its transcripts again.
 */
function createUsageReader(registry: AtomRegistry.AtomRegistry) {
  type Window = {
    builtAt: number;
    input: UsageSummaryInput;
    stop: () => void;
    statuses: unknown;
    series: DeckUsage["series"];
  };
  const windows = new Map<StreamDeckUsageDays, Window>();
  return {
    watch(daysShown: ReadonlySet<StreamDeckUsageDays>, now: number, onChange: () => void) {
      for (const [days, window] of windows) {
        if (!daysShown.has(days)) {
          window.stop();
          windows.delete(days);
        }
      }
      for (const days of daysShown) {
        const previous = windows.get(days);
        if (previous && now - previous.builtAt < USAGE_WINDOW_MS) continue;
        const input = makeWindow(days, new Date(now), days === 1 ? "hour" : "day");
        const stop = registry.subscribe(usageStatusesAtom(input), onChange);
        previous?.stop();
        windows.set(days, {
          builtAt: now,
          input,
          stop,
          statuses: null,
          series: previous?.series ?? null,
        });
      }
    },
    read(days: StreamDeckUsageDays): DeckUsage["series"] {
      const window = windows.get(days);
      if (!window) return null;
      const { input } = window;
      const statuses = registry.get(usageStatusesAtom(input));
      if (window.statuses === statuses) return window.series;
      let series = window.series;
      if (statuses.some((status) => status.summary !== null)) {
        const merged = mergeAnsweredUsage(statuses);
        const hourly = input.sinceTime !== undefined && input.untilTime !== undefined;
        const totals = new Map(
          hourly
            ? merged.hourly.map((entry) => [entry.hourStart, entry.byProvider] as const)
            : merged.daily.map((entry) => [entry.day, entry.byProvider] as const),
        );
        const slots = hourly
          ? enumerateHourStarts(input.sinceTime, input.untilTime)
          : enumerateDays(input.sinceDay, input.untilDay);
        const providers = new Set([...totals.values()].flatMap((entry) => [...entry.keys()]));
        series = Array.from(providers, (provider) => ({
          provider,
          points: slots.map((slot) => totals.get(slot)?.get(provider) ?? NO_USAGE),
        }));
      }
      window.statuses = statuses;
      window.series = series;
      return series;
    },
  };
}

type RouteParams = {
  readonly environmentId?: EnvironmentId;
  readonly threadId?: ThreadId;
  readonly draftId?: DraftId;
};

function hasDraftContent(draft: ComposerThreadDraftState | null): boolean {
  return (
    draft !== null &&
    (draft.prompt.trim().length > 0 || draft.images.length > 0 || draft.files.length > 0)
  );
}

function createStreamDeckController(registry: AtomRegistry.AtomRegistry, router: AnyRouter) {
  const listeners = new Set<() => void>();
  const readLimitPools = createLimitPoolReader();
  const usage = createUsageReader(registry);
  let page = 0;
  /** The usage graph's options stand in for the page shown until Back is pressed. */
  let graphOpener: number | null = null;
  let threadBankIndex = 0;
  let threadBankCount = 1;
  let choiceMenu: DeckChoiceMenu | null = null;
  let shownApproval: { threadKey: string; requestId: string } | null = null;
  let threadMenu: { key: string; opener: number } | null = null;
  const threadGesture = createThreadKeyGesture(async (thread, actions, position) => {
    const key = scopedThreadKey(thread);
    const ref = activeRef();
    if (!ref || scopedThreadKey(ref) !== key) await openThread(thread);
    const current = activeRef();
    if (
      actions &&
      current &&
      scopedThreadKey(current) === key &&
      getClientSettings().streamDeck.enabled &&
      view.editable
    ) {
      threadMenu = { key, opener: position };
      if (thread.status === "approval") {
        const { approval, activeThread } = readSnapshot();
        if (approval && activeThread?.canOperate) openApproval(key, approval.requestId, position);
      }
      refresh();
    }
  });
  let limitPage: DeckLimitPage | null = null;
  let redeeming = false;
  const canRedeem = (environmentId: EnvironmentId) =>
    registry.get(environmentPresentations.presentationsWithProvidersAtom).get(environmentId)
      ?.connection.phase === "connected" &&
    readEnvironmentScope(environmentId, AuthProvidersManageScope);
  let pendingRevert: ReturnType<typeof deckRevert.read> = null;
  let revertOpener = -1;
  let dictationOpener: number | null = null;
  const clearKeysDown = new Set<number>();
  const mic = createDeckMic({
    start(position) {
      const action = shownKeys[position];
      const composer = deckComposer.read();
      return action?.type === "dictation" && composer?.canDictate && !composer.dictating
        ? composer.start(action.sendOnRelease)
        : null;
    },
    settings(position) {
      if (shownKeys[position]?.type !== "dictation" || shownKeys.length < 2) return;
      dictationOpener = position;
      refresh();
    },
    changed: () => schedule(),
  });
  let shownKeys: ReadonlyArray<DeckKeyAction | null> = [];
  let shownThreads: ReadonlyArray<DeckThread> = [];
  let view = EMPTY_VIEW;
  let viewKey = "";
  let drawn: string[] = [];
  let drawnBrightness: number | null = null;
  let canvas: OffscreenCanvas | null = null;
  let refreshTimer: ReturnType<typeof setTimeout> | null = null;
  let stopWatching: (() => void) | null = null;
  const responding = new Set<string>();
  /** Releases of the shortcuts that held command keys are pressing, by key position. */
  const held = new Map<number, () => void>();

  const schedule = () => {
    refreshTimer ??= setTimeout(() => {
      refreshTimer = null;
      refresh();
    }, REFRESH_DELAY_MS);
  };

  const device: StreamDeckDevice = createStreamDeckDevice({
    onKey: (position, pressed) => onKey(position, pressed),
    onState: () => {
      choiceMenu = null;
      threadMenu = null;
      threadBankIndex = 0;
      threadGesture.cancel();
      dictationOpener = null;
      graphOpener = null;
      limitPage = null;
      pendingRevert = null;
      mic.cancel();
      for (const release of held.values()) release();
      held.clear();
      clearKeysDown.clear();
      drawn = [];
      drawnBrightness = null;
      schedule();
    },
  });

  const activeRef = (): ScopedThreadRef | null => {
    const { environmentId, threadId } = (router.state.matches.at(-1)?.params ?? {}) as RouteParams;
    return environmentId !== undefined && threadId !== undefined
      ? { environmentId, threadId }
      : null;
  };

  /** The draft the main composer on screen edits: a thread's, or a new thread's. */
  const composerTarget = (): ComposerThreadTarget | null => {
    const { draftId } = (router.state.matches.at(-1)?.params ?? {}) as RouteParams;
    return activeRef() ?? draftId ?? null;
  };
  const readComposerHasDraft = (): boolean | null => {
    const target = composerTarget();
    return target === null
      ? null
      : hasDraftContent(useComposerDraftStore.getState().getComposerDraft(target));
  };

  const readMicLevel = () => {
    const level = deckComposer.read()?.readLevel?.();
    return level == null ? null : Math.round(Math.max(0, Math.min(1, level)) * 8) / 8;
  };
  const readSnapshot = (): DeckSnapshot => {
    const now = Date.now();
    const ref = activeRef();
    const shells = registry
      .get(environmentThreadShells.liveNavigationThreadShellsAtom)
      .filter(
        (shell) =>
          shell.archivedAt === null &&
          shell.deletedAt === null &&
          shell.settledAt === null &&
          !(shell.snoozedUntil !== null && Date.parse(shell.snoozedUntil) > now),
      );
    const toThread = (shell: (typeof shells)[number]): DeckThread => ({
      environmentId: shell.environmentId,
      threadId: shell.id,
      title: shell.title,
      status: resolveThreadListRowStatus(shell),
      unread: hasUnseenCompletion(shell),
    });
    const sentAt = (shell: (typeof shells)[number]) =>
      shell.latestUserAuthoredMessageAt ?? shell.latestUserMessageAt ?? shell.createdAt;
    // Thread keys are an inbox: what waits on the user leads, then the rest by the last message
    // sent. A working thread needs nothing, so it gives its key to one that does.
    const threads = shells
      .filter((shell) => !isThreadWorking(shell))
      .map((shell) => ({ thread: toThread(shell), sentAt: sentAt(shell) }))
      .filter(({ thread }) => thread.status !== "working" && thread.status !== "preparing")
      .toSorted(
        (left, right) =>
          deckThreadRank(left.thread) - deckThreadRank(right.thread) ||
          right.sentAt.localeCompare(left.sentAt),
      )
      .map(({ thread }) => thread);

    const activeShell =
      ref === null ? null : registry.get(environmentThreadShells.threadShellAtom(ref));
    const pending =
      ref === null ? null : registry.get(environmentThreadDetails.pendingRequestsAtom(ref));
    const approval = derivePendingApprovals(pending?.approvals ?? []).find(
      (request) => request.responseCapability === "live",
    );
    const userInput = derivePendingUserInputs(pending?.userInputs ?? [])[0];
    const onlyQuestion = userInput?.questions.length === 1 ? userInput.questions[0] : undefined;
    // A key can pick one option; anything richer is answered in the app.
    const question =
      userInput !== undefined &&
      userInput.responseCapability !== "not_resumable" &&
      onlyQuestion !== undefined &&
      !onlyQuestion.multiSelect
        ? {
            requestId: userInput.requestId,
            questionId: onlyQuestion.id,
            options: onlyQuestion.options.map((option) => ({
              label: option.label,
              value: option.value ?? option.label.trim(),
            })),
          }
        : null;

    const projection =
      ref === null
        ? null
        : (registry.get(environmentThreadDetails.quietThreadAtom(ref))?.projection ?? null);
    const providerThread = projection?.providerThreads.find(
      (thread) => thread.id === projection.thread.activeProviderThreadId,
    );
    const contextWindow =
      ref === null || projection === null
        ? null
        : deriveLatestContextWindowSnapshot(
            registry.get(environmentThreadDetails.quietVisibleTurnItemsAtom(ref)),
            latestProviderTurnTokenUsage(projection.providerTurns, projection, providerThread),
            providerThread,
          );

    const presentations = registry.get(environmentPresentations.presentationsWithProvidersAtom);

    return {
      now,
      activeThread:
        ref === null || activeShell === null
          ? null
          : {
              ...toThread(activeShell),
              driver:
                presentations
                  .get(ref.environmentId)
                  ?.serverConfig?.providers.find(
                    (provider) => provider.instanceId === activeShell.providerInstanceId,
                  )?.driver ?? null,
              canOperate: readEnvironmentScope(ref.environmentId, AuthOrchestrationOperateScope),
              stoppable: threadRuntimeIsActive(activeShell.runtime),
            },
      threads,
      approval: approval ?? null,
      micLevel: readMicLevel(),
      question,
      contextUsedPercent: contextWindow?.usedPercentage ?? null,
      limitPools: readLimitPools(presentations, now),
      composerHasDraft: readComposerHasDraft(),
      canDictate: deckComposer.read()?.canDictate === true,
      dictating: deckComposer.read()?.dictating === true,
      canRevert: ref !== null && deckRevert.read()?.threadKey === scopedThreadKey(ref),
      usageSeries: usage.read,
      page,
      pageCount: view.pages.length,
      commandShortcut: (command) =>
        readCommandShortcutLabel(registry.get(primaryServerKeybindingsAtom), command),
    };
  };

  const paint = (faces: ReadonlyArray<DeckFace>) => {
    const state = device.state();
    if (state.status !== "connected") return;
    const { brightness } = getClientSettings().streamDeck;
    if (drawnBrightness !== brightness) {
      drawnBrightness = brightness;
      device.setBrightness(brightness);
    }
    state.keys.forEach((key, position) => {
      const face = faces[position];
      if (face === undefined) return;
      // A logo that has since loaded changes the pixels of a face whose fields did not.
      const signature = `${getDeckLogoVersion()}${deckFaceSignature(face)}`;
      if (drawn[position] === signature) return;
      drawn[position] = signature;
      if (canvas === null || canvas.width !== key.size) {
        canvas = new OffscreenCanvas(key.size, key.size);
      }
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (context === null) return;
      drawDeckFace(context, key.size, face);
      device.draw(position, context.getImageData(0, 0, key.size, key.size).data);
    });
  };

  let meterTimer: ReturnType<typeof setInterval> | null = null;
  function watchMeter(active: boolean) {
    if (!active && meterTimer !== null) {
      clearInterval(meterTimer);
      meterTimer = null;
    } else if (active && meterTimer === null) {
      meterTimer = setInterval(() => {
        const meter = readMicLevel();
        if (!view.faces.some((face) => face.icon === "mic" && face.meter !== meter)) return;
        const faces = view.faces.map((face) => (face.icon === "mic" ? { ...face, meter } : face));
        view = { ...view, faces };
        paint(faces);
        for (const listener of listeners) listener();
      }, 100);
    }
  }

  const refresh = () => {
    const state = device.state();
    const grid = state.status === "connected" ? state : FALLBACK_DECK_GRID;
    const keyCount = state.status === "connected" ? state.keys.length : grid.columns * grid.rows;
    const pages = resolveStreamDeckPages(getClientSettings().streamDeck, keyCount, grid.columns);
    page = Math.min(page, Math.max(0, pages.length - 1));
    const target = deckRevert.read();
    if (
      pendingRevert &&
      (target?.threadKey !== pendingRevert.threadKey ||
        target.messageId !== pendingRevert.messageId ||
        target.turnCount !== pendingRevert.turnCount)
    )
      pendingRevert = null;
    const micAction = dictationOpener === null ? null : pages[page]?.keys[dictationOpener];
    if (micAction?.type !== "dictation") dictationOpener = null;
    const graph = graphOpener === null ? null : pages[page]?.keys[graphOpener];
    if (graph?.type !== "usage-graph") graphOpener = null;
    shownKeys =
      micAction?.type === "dictation"
        ? dictationOptionKeys(keyCount, micAction.sendOnRelease)
        : pendingRevert
          ? revertOptionKeys(keyCount, revertOpener)
          : graph?.type === "usage-graph"
            ? usageOptionKeys(grid, graph)
            : (pages[page]?.keys ?? []);
    const snapshot = { ...readSnapshot(), page, pageCount: pages.length };
    const bank = threadBank(
      pages[page]?.keys ?? [],
      snapshot.threads.length,
      threadBankIndex,
      grid.columns,
    );
    threadBankIndex = bank.index;
    threadBankCount = bank.count;
    const currentThread = snapshot.activeThread;
    if (threadMenu && (!currentThread || scopedThreadKey(currentThread) !== threadMenu.key))
      threadMenu = null;
    shownApproval =
      currentThread?.canOperate && snapshot.approval
        ? { threadKey: scopedThreadKey(currentThread), requestId: snapshot.approval.requestId }
        : null;
    if (choiceMenu && (!currentThread || scopedThreadKey(currentThread) !== choiceMenu.threadKey))
      choiceMenu = null;
    if (choiceMenu?.kind === "snooze" && !deckThreadActions.read()?.operations.includes("snooze"))
      choiceMenu = null;
    if (choiceMenu) {
      shownKeys = choiceMenuKeys(
        choiceMenu,
        keyCount,
        currentThread?.canOperate ? snapshot.approval : null,
        m,
      );
    } else if (threadMenu && currentThread) {
      const target = deckThreadActions.read();
      shownKeys = threadActionKeys(
        keyCount,
        currentThread,
        target?.threadKey === threadMenu.key ? target.operations : [],
        threadMenu.opener,
        !!shownApproval,
      );
    } else if (limitPage) {
      const pool = deckLimitPool(limitPage.source, snapshot);
      const resets = redeeming ? [] : availableDeckResets(pool, snapshot.now, canRedeem, m);
      shownKeys = limitPageKeys(limitPage, pool, resets, keyCount, m);
    } else if (graphOpener === null && !pendingRevert && dictationOpener === null)
      shownKeys = bank.keys;
    const spans = new Set(
      shownKeys.flatMap((key) =>
        key?.type === "usage-graph" ? [key.days ?? DEFAULT_USAGE_GRAPH.days] : [],
      ),
    );
    usage.watch(spans, snapshot.now, schedule);
    shownThreads = snapshot.threads;
    const firstThreadKey =
      bank.count > 1 ? shownKeys.findIndex((key) => key?.type === "thread") : -1;
    const faces = shownKeys.map((action, i) => {
      const face = buildDeckFace(action, snapshot, m);
      return i === firstThreadKey ? { ...face, corner: `${bank.index + 1}/${bank.count}` } : face;
    });
    const limitPools = snapshot.limitPools.map(({ driver, name, windows }) => ({
      driver,
      name,
      windows: windows.map(({ id, label }) => ({ id, label })),
    }));
    const nextKey = JSON.stringify([
      state,
      pages,
      page,
      graphOpener,
      limitPage !== null,
      choiceMenu?.kind,
      threadMenu?.key,
      dictationOpener,
      pendingRevert?.messageId,
      faces.map(deckFaceSignature),
      limitPools,
    ]);
    if (nextKey !== viewKey) {
      viewKey = nextKey;
      view = {
        device: state,
        columns: grid.columns,
        rows: grid.rows,
        pages,
        page,
        editable:
          choiceMenu === null &&
          threadMenu === null &&
          limitPage === null &&
          graphOpener === null &&
          pendingRevert === null &&
          dictationOpener === null,
        faces,
        limitPools,
      };
      for (const listener of listeners) listener();
    }
    watchMeter(
      (getClientSettings().streamDeck.enabled || listeners.size > 0) &&
        snapshot.micLevel !== null &&
        faces.some((face) => face.icon === "mic"),
    );
    paint(view.faces);
  };

  /** Subscriptions only run while the deck is on or its settings page is open. */
  const watch = (): (() => void) => {
    let stopThread = () => {};
    let watchedThreadKey = "";
    let watchedHasDraft = readComposerHasDraft();
    const watchActiveThread = () => {
      const ref = activeRef();
      const key = ref === null ? "" : `${ref.environmentId}:${ref.threadId}`;
      if (key !== watchedThreadKey) {
        watchedThreadKey = key;
        stopThread();
        const stops =
          ref === null
            ? []
            : [
                registry.subscribe(environmentThreadShells.threadShellAtom(ref), schedule),
                registry.subscribe(environmentThreadDetails.pendingRequestsAtom(ref), schedule),
                registry.subscribe(environmentThreadDetails.quietThreadAtom(ref), schedule),
                registry.subscribe(
                  environmentThreadDetails.quietVisibleTurnItemsAtom(ref),
                  schedule,
                ),
                registry.subscribe(
                  environmentSession.sessionStateAtom(ref.environmentId),
                  schedule,
                ),
              ];
        stopThread = () => {
          for (const stop of stops) stop();
        };
      }
      schedule();
    };
    const stops = [
      registry.subscribe(environmentThreadShells.liveNavigationThreadShellsAtom, schedule),
      registry.subscribe(environmentPresentations.presentationsWithProvidersAtom, schedule),
      registry.subscribe(primaryServerKeybindingsAtom, schedule),
      router.subscribe("onResolved", watchActiveThread),
      subscribeDeckLogos(schedule),
      subscribeDeckChat(schedule),
      subscribeDeckMessages(schedule),
      router.subscribe("onBeforeNavigate", () => {
        threadGesture.cancel();
        choiceMenu = null;
        threadMenu = null;
        mic.cancel();
        pendingRevert = null;
        schedule();
      }),
      // Drafts change on every keystroke; the keys only care whether there is one.
      useComposerDraftStore.subscribe(() => {
        const hasDraft = readComposerHasDraft();
        if (hasDraft !== watchedHasDraft) {
          watchedHasDraft = hasDraft;
          schedule();
        }
      }),
    ];
    const clock = setInterval(schedule, CLOCK_TICK_MS);
    watchActiveThread();
    return () => {
      clearInterval(clock);
      watchMeter(false);
      for (const stop of stops) stop();
      stopThread();
    };
  };

  const sync = () => {
    const { enabled } = getClientSettings().streamDeck;
    if (enabled) device.start();
    else device.stop();
    const shouldWatch = enabled || listeners.size > 0;
    if (shouldWatch && stopWatching === null) stopWatching = watch();
    if (!shouldWatch && stopWatching !== null) {
      stopWatching();
      stopWatching = null;
      usage.watch(new Set(), Date.now(), schedule);
    }
    if (shouldWatch) schedule();
  };

  const fail = (title: string) => toastManager.add({ type: "error", title });

  const openThread = (thread: Pick<DeckThread, "environmentId" | "threadId">) => {
    window.focus();
    void window.desktopBridge?.revealWindow().catch(() => undefined);
    return router.navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId: thread.environmentId, threadId: thread.threadId },
    });
  };

  const stopThread = async (thread: Pick<DeckThread, "environmentId" | "threadId">) => {
    if (!readEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope)) return;
    const result = await runAtomCommand(
      registry,
      threadEnvironment.interruptTurn,
      { environmentId: thread.environmentId, input: { threadId: thread.threadId } },
      { reportFailure: false },
    );
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      fail(m(msg("Failed to interrupt the current turn.")));
    }
  };

  /** One answer per request: a second press while the first is in flight would answer twice. */
  const respondOnce = async (requestId: string, send: () => Promise<{ readonly _tag: string }>) => {
    if (responding.has(requestId)) return;
    responding.add(requestId);
    const result = await send();
    responding.delete(requestId);
    return result._tag === "Success";
  };

  function openApproval(
    threadKey: string,
    requestId: NonNullable<DeckSnapshot["approval"]>["requestId"],
    opener: number,
  ) {
    choiceMenu = { kind: "approval", threadKey, requestId, opener, index: 0, detailPage: 0 };
  }

  const press = async (
    action: Exclude<DeckKeyAction, { type: "dictation" | "clear" | "thread" }>,
    position: number,
  ) => {
    const snapshot = readSnapshot();
    const { activeThread } = snapshot;
    switch (action.type) {
      case "usage-limit": {
        if (!limitPage && shownKeys.length >= 2) {
          const pool = deckLimitPool(action, snapshot);
          limitPage = {
            source: pool ? { ...action, driver: pool.driver } : action,
            index: 0,
            confirmation: null,
            notice: null,
          };
          refresh();
        }
        // A pool spans environments and limit sources, so each connected one reads again.
        const presentations = registry.get(environmentPresentations.presentationsWithProvidersAtom);
        await Promise.all(
          Array.from(presentations, ([environmentId, presentation]) =>
            presentation.connection.phase === "connected" && presentation.serverConfig !== null
              ? refreshUsageLimits(environmentId, () =>
                  runAtomCommand(
                    registry,
                    serverEnvironment.refreshProviders,
                    { environmentId, input: { limitsOnly: true, fresh: true } },
                    { reportFailure: false },
                  ),
                )
              : undefined,
          ),
        );
        return;
      }
      case "more-limits":
        if (limitPage) limitPage.index = (action.index + 1) % action.count;
        refresh();
        return;
      case "limit-notice":
        return;
      case "ask-reset":
        if (limitPage && !redeeming)
          limitPage.confirmation = { reset: action.reset, opener: position };
        refresh();
        return;
      case "confirm-reset": {
        const menu = limitPage;
        if (!menu?.confirmation || redeeming) return;
        const { reset } = menu.confirmation;
        const eligible = availableDeckResets(
          deckLimitPool(menu.source, snapshot),
          snapshot.now,
          canRedeem,
          m,
        ).find((choice) => choice.id === reset.id);
        menu.confirmation = null;
        if (!eligible) {
          menu.notice = m(msg("No reset credit left."));
          refresh();
          return;
        }
        redeeming = true;
        const progress = m(msg("Using reset credit…"));
        menu.notice = progress;
        refresh();
        try {
          const result = await runAtomCommand(
            registry,
            serverEnvironment.consumeResetCredit,
            {
              environmentId: eligible.environmentId,
              input: eligible.input,
            },
            { reportFailure: false },
          );
          const message =
            result._tag === "Success"
              ? (result.value.warning ?? m(RESET_CREDIT_OUTCOME[result.value.outcome]))
              : resetCreditFailureText(result, m);
          if (limitPage === menu && menu.notice === progress) menu.notice = message;
          else
            toastManager.add({
              type: result._tag === "Success" ? "info" : "error",
              title: message,
            });
        } finally {
          redeeming = false;
          refresh();
        }
        return;
      }
      case "attention": {
        const top = deckAttentionThreads(snapshot.threads)[0];
        if (top !== undefined) openThread(top);
        return;
      }
      case "thread-title":
        return;
      case "thread-action": {
        const target = deckThreadActions.read();
        if (
          !threadMenu ||
          !target ||
          !activeThread ||
          target.threadKey !== threadMenu.key ||
          scopedThreadKey(activeThread) !== threadMenu.key ||
          !target.operations.includes(action.operation)
        )
          return;
        if (action.operation === "snooze") {
          choiceMenu = {
            kind: "snooze",
            threadKey: threadMenu.key,
            opener: position,
            index: 0,
            presets: resolveSnoozePresets(
              new Date(),
              getClientSettings().timestampFormat,
              activeThread.environmentId,
              m,
              true,
            ),
          };
          refresh();
          return;
        }
        threadMenu = null;
        refresh();
        await target.perform(action.operation);
        return;
      }
      case "review-detail":
        if (choiceMenu?.kind === "approval" && action.count > 1) {
          choiceMenu.detailPage = (action.index + 1) % action.count;
          refresh();
        }
        return;
      case "menu-title":
        return;
      case "more-options":
        if (choiceMenu) choiceMenu.index = (action.index + 1) % action.count;
        refresh();
        return;
      case "snooze-preset": {
        const target = deckThreadActions.read();
        if (
          choiceMenu?.kind !== "snooze" ||
          !activeThread ||
          !target ||
          scopedThreadKey(activeThread) !== choiceMenu.threadKey ||
          target.threadKey !== choiceMenu.threadKey ||
          !target.operations.includes("snooze")
        )
          return;
        const picked = pickSnoozePreset(
          choiceMenu.presets,
          action.preset.id,
          getClientSettings().timestampFormat,
          activeThread.environmentId,
          m,
          true,
        );
        choiceMenu = null;
        if (picked) threadMenu = null;
        refresh();
        if (picked) await target.perform({ snoozedUntil: picked.snoozedUntil });
        return;
      }
      case "review-decision":
      case "approval": {
        const request = snapshot.approval;
        if (
          !activeThread?.canOperate ||
          !request ||
          shownApproval?.threadKey !== scopedThreadKey(activeThread) ||
          shownApproval.requestId !== request.requestId
        )
          return;
        const requestId = request.requestId;
        if (action.type === "approval" && !action.decision) {
          openApproval(shownApproval.threadKey, requestId, position);
          refresh();
          return;
        }
        const menu = choiceMenu;
        if (
          action.type === "review-decision" &&
          (menu?.kind !== "approval" ||
            menu.requestId !== requestId ||
            menu.threadKey !== shownApproval.threadKey ||
            !approvalOptions(request, m).some(
              (option) =>
                option.decision === action.option.decision &&
                option.label === action.option.label &&
                option.warning === action.option.warning,
            ))
        )
          return;
        const decision =
          action.type === "review-decision" ? action.option.decision : action.decision;
        if (
          !decision ||
          (request.options && !request.options.some((option) => option.decision === decision))
        )
          return;
        const sent = await respondOnce(requestId, () =>
          runAtomCommand(
            registry,
            threadEnvironment.respondToApproval,
            {
              environmentId: activeThread.environmentId,
              input: { threadId: activeThread.threadId, requestId, decision },
            },
            { reportFailure: false },
          ),
        );
        if (sent && menu && menu === choiceMenu) {
          choiceMenu = null;
          refresh();
        }
        if (sent === false) fail(m(msg("Failed to submit approval decision.")));
        return;
      }
      case "answer": {
        const { question } = snapshot;
        const option = question?.options[action.option - 1];
        if (!activeThread?.canOperate || question === null || option === undefined) return;
        const sent = await respondOnce(question.requestId, () =>
          runAtomCommand(
            registry,
            threadEnvironment.respondToUserInput,
            {
              environmentId: activeThread.environmentId,
              input: {
                threadId: activeThread.threadId,
                requestId: question.requestId,
                answers: { [question.questionId]: option.value },
              },
            },
            { reportFailure: false },
          ),
        );
        if (sent === false) fail(m(msg("Failed to submit the answer.")));
        return;
      }
      case "reply": {
        const text = action.text.trim();
        const shell =
          activeThread === null
            ? null
            : registry.get(environmentThreadShells.threadShellAtom(activeThread));
        if (!activeThread?.canOperate || shell === null || text.length === 0) return;
        const result = await runAtomCommand(
          registry,
          threadEnvironment.startTurn,
          {
            environmentId: activeThread.environmentId,
            input: {
              threadId: activeThread.threadId,
              message: { messageId: newMessageId(), role: "user", text, attachments: [] },
              runtimeMode: shell.runtimeMode,
              interactionMode: shell.interactionMode,
              dispatchMode: activeThread.stoppable ? getClientSettings().followUpBehavior : "auto",
              createdAt: new Date().toISOString(),
            },
          },
          { reportFailure: false },
        );
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          fail(m(msg("Failed to send the reply.")));
        }
        return;
      }
      case "stop":
        if (activeThread?.canOperate && activeThread.stoppable) await stopThread(activeThread);
        return;
      case "send": {
        if (activeThread?.stoppable) {
          if (activeThread.canOperate) await stopThread(activeThread);
          return;
        }
        if (snapshot.composerHasDraft !== true) return;
        // Submitting the form sends exactly what the composer's own button would.
        const form = Array.from(
          document.querySelectorAll<HTMLFormElement>('form[data-chat-composer-form="true"]'),
        ).find((candidate) => candidate.closest("[data-side-chat-pane]") === null);
        form?.requestSubmit();
        return;
      }
      case "send-on-release": {
        const opener = dictationOpener;
        if (opener === null) return;
        const pageIndex = page;
        const keyCount = shownKeys.length;
        const columns = view.columns;
        await updateStreamDeckSettings((settings) => {
          const visible = resolveStreamDeckPages(settings, keyCount, columns);
          const pages = settings.pages?.length ? settings.pages : visible;
          const key = visible[pageIndex]?.keys[opener];
          if (key?.type !== "dictation") return {};
          return {
            pages: withStreamDeckKey(pages, pageIndex, opener, {
              ...key,
              sendOnRelease: !key.sendOnRelease,
            }),
          };
        });
        return;
      }
      case "revert":
        if (!snapshot.canRevert || shownKeys.length < 2) return;
        pendingRevert = deckRevert.read();
        revertOpener = position;
        refresh();
        return;
      case "confirm-revert": {
        const target = deckRevert.read();
        if (
          snapshot.canRevert &&
          target &&
          target.threadKey === pendingRevert?.threadKey &&
          target.messageId === pendingRevert.messageId &&
          target.turnCount === pendingRevert.turnCount
        )
          target.confirm();
        pendingRevert = null;
        refresh();
        return;
      }
      case "revert-prompt":
        return;
      case "usage-graph":
        if (graphOpener === null) graphOpener = position;
        refresh();
        return;
      case "usage-metric":
      case "usage-days": {
        const slot = graphOpener;
        if (slot === null) return;
        const pageIndex = page;
        const keyCount = shownKeys.length;
        const columns = view.columns;
        await updateStreamDeckSettings((settings) => {
          const pages = settings.pages?.length
            ? settings.pages
            : resolveStreamDeckPages(settings, keyCount, columns);
          return {
            pages: updateGraphKey(
              pages,
              pageIndex,
              slot,
              action.type === "usage-metric" ? { metric: action.metric } : { days: action.days },
            ),
          };
        });
        return;
      }
      case "back":
        if (choiceMenu) {
          choiceMenu = null;
          refresh();
          return;
        }
        if (threadMenu) {
          threadMenu = null;
          refresh();
          return;
        }
        if (limitPage) {
          if (limitPage.confirmation || limitPage.notice !== null) {
            limitPage.confirmation = null;
            limitPage.notice = null;
          } else limitPage = null;
          refresh();
          return;
        }
        pendingRevert = null;
        dictationOpener = null;
        graphOpener = null;
        refresh();
        return;
      case "page": {
        threadBankIndex = 0;
        const count = Math.max(1, view.pages.length);
        page = (page + (action.direction === "next" ? 1 : count - 1)) % count;
        refresh();
        return;
      }
      case "context":
      case "command":
        return;
    }
  };

  function onKey(position: number, pressed: boolean) {
    if (!pressed) {
      clearKeysDown.delete(position);
      // A HID report can release Mic and press Clear together, in physical key order.
      // Let Clear discard the recording before a release can submit it.
      queueMicrotask(() => mic.up(position));
      held.get(position)?.();
      held.delete(position);
      return;
    }
    const action = shownKeys[position] ?? null;
    if (action?.type === "thread") {
      mic.clearTimer();
      const thread = shownThreads[action.slot - 1];
      const ref = activeRef();
      const selected = !!thread && !!ref && scopedThreadKey(ref) === scopedThreadKey(thread);
      threadGesture.press(
        position,
        thread,
        selected,
        view.columns,
        threadBankCount > 1,
        (delta) => {
          threadBankIndex = (threadBankIndex + delta + threadBankCount) % threadBankCount;
          refresh();
        },
      );
      return;
    }
    threadGesture.cancel();
    if (action?.type === "clear") {
      clearKeysDown.add(position);
      const composer = deckComposer.read();
      const cancelled = mic.cancel();
      if (cancelled || composer?.dictating) {
        composer?.cancel();
        schedule();
      } else {
        const target = composerTarget();
        if (target !== null) useComposerDraftStore.getState().clearComposerContent(target);
      }
      return;
    }
    if (action?.type === "dictation") {
      if (clearKeysDown.size === 0) mic.down(position);
      return;
    }
    mic.clearTimer();
    if (action === null) return;
    if (action.type === "command") {
      const release = pressCommandShortcut(
        registry.get(primaryServerKeybindingsAtom),
        action.command,
        activeRef(),
      );
      if (release !== null) held.set(position, release);
      return;
    }
    void press(action, position);
  }

  const stopSettings = subscribeClientSettings(sync);
  sync();

  return {
    view: () => view,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      sync();
      return () => {
        listeners.delete(listener);
        sync();
      };
    },
    connect: () => device.request(),
    showPage: (next: number) => {
      mic.clearTimer();
      choiceMenu = null;
      threadMenu = null;
      threadBankIndex = 0;
      threadGesture.cancel();
      dictationOpener = null;
      graphOpener = null;
      limitPage = null;
      pendingRevert = null;
      page = Math.max(0, next);
      refresh();
    },
    dispose: () => {
      threadGesture.cancel();
      mic.cancel();
      stopSettings();
      stopWatching?.();
      stopWatching = null;
      usage.watch(new Set(), Date.now(), schedule);
      if (refreshTimer !== null) clearTimeout(refreshTimer);
      for (const release of held.values()) release();
      held.clear();
      device.stop();
      device.dispose();
    },
  };
}

let controller: ReturnType<typeof createStreamDeckController> | null = null;

/** Drives a connected Stream Deck from app state. Idle until the deck is turned on in settings. */
export function startStreamDeck(
  registry: AtomRegistry.AtomRegistry,
  router: AnyRouter,
): () => void {
  const started = createStreamDeckController(registry, router);
  controller = started;
  return () => {
    started.dispose();
    if (controller === started) controller = null;
  };
}

export function subscribeStreamDeck(listener: () => void): () => void {
  return controller?.subscribe(listener) ?? (() => {});
}

export function getStreamDeckView(): StreamDeckView {
  return controller?.view() ?? EMPTY_VIEW;
}

/** Asks the browser to grant a deck. Call from a click. */
export function connectStreamDeck(): Promise<boolean> {
  return controller?.connect() ?? Promise.resolve(false);
}

export function showStreamDeckPage(page: number): void {
  controller?.showPage(page);
}
