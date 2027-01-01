import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  rectIntersection,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  rectSwappingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { STATIC_KEYBINDING_COMMANDS, type KeybindingCommand } from "@t3tools/contracts/keybindings";
import {
  DEFAULT_STREAM_DECK_SETTINGS,
  type StreamDeckApprovalDecision,
  type StreamDeckKeyAction,
  type StreamDeckLimitWindow,
  type StreamDeckPage,
} from "@t3tools/contracts/streamDeck";
import { msg, T, useGT, useMessages } from "gt-react";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useClientSettings } from "../../hooks/useSettings";
import {
  connectStreamDeck,
  getStreamDeckView,
  showStreamDeckPage,
  subscribeStreamDeck,
  updateStreamDeckSettings,
  type StreamDeckView,
} from "../../streamDeck/streamDeckController";
import { deckActionLabel, type DeckFace } from "../../streamDeck/streamDeckFaces";
import {
  DEFAULT_DICTATION_KEY,
  DEFAULT_USAGE_GRAPH,
  updateGraphKey,
  type GraphOptions,
  DEFAULT_REPLY,
  withStreamDeckKey,
} from "../../streamDeck/streamDeckLayout";
import { getDeckLogoVersion, subscribeDeckLogos } from "../../streamDeck/streamDeckLogos";
import { drawDeckFace } from "../../streamDeck/streamDeckRender";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { NumberField, NumberFieldGroup, NumberFieldInput } from "../ui/number-field";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { METRIC_OPTIONS, WINDOW_OPTIONS } from "../usage/usageShortcuts";
import { Textarea } from "../ui/textarea";
import { commitNumberFieldOnEnter } from "./commitNumberFieldOnEnter";
import { commandLabel } from "./KeybindingsSettings.logic";
import { SettingsPageContainer, SettingsRow, SettingsSection } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";

const WHOLE_NUMBER: Intl.NumberFormatOptions = { useGrouping: false };
/** Previews draw at twice a 72px key so they stay sharp on dense displays. */
const PREVIEW_PIXELS = 144;

const ACTION_KINDS = [
  "none",
  "usage-limit",
  "usage-graph",
  "context",
  "attention",
  "thread",
  "approval",
  "answer",
  "reply",
  "command",
  "dictation",
  "revert",
  "stop",
  "send",
  "clear",
  "page",
] as const;
type ActionKind = (typeof ACTION_KINDS)[number];

const ACTION_KIND_LABELS: Readonly<Record<ActionKind, string>> = {
  none: msg("Empty"),
  "usage-limit": msg("Usage limit"),
  "usage-graph": msg("Usage graph"),
  context: msg("Context window"),
  attention: msg("Threads needing you"),
  thread: msg("Open a thread"),
  approval: msg("Answer an approval"),
  answer: msg("Answer a question"),
  reply: msg("Send a reply"),
  dictation: msg("Dictation"),
  revert: msg("Revert last step"),
  command: msg("Run a command"),
  stop: msg("Stop the agent"),
  send: msg("Send the message, or stop"),
  clear: msg("Clear the message"),
  page: msg("Turn the page"),
};

const ACTION_KIND_HELP: Readonly<Record<ActionKind, string>> = {
  none: msg("The key stays dark."),
  "usage-limit": msg(
    "Shows how much of the limit is left and when it resets. Press to see all limits and available resets for this provider.",
  ),
  "usage-graph": msg(
    "Charts usage over time, a line per provider. Press to choose cost or tokens and the time span.",
  ),
  context: msg("Shows how full the context window of the thread on screen is."),
  attention: msg("Counts the threads waiting on you. Press to open the most urgent one."),
  thread: msg(
    "Press to open a thread, or press the current thread for actions. Quickly tap two thread keys in the same row to page through more threads.",
  ),
  approval: msg("Lights up when the thread on screen asks for approval."),
  answer: msg("Lights up with an option when the thread on screen asks a single-choice question."),
  reply: msg("Sends this message to the thread on screen."),
  dictation: msg(
    "Hold to dictate, or double-tap to record hands-free and tap again to finish. Tap once for settings.",
  ),
  revert: msg("Rewinds the last turn after confirmation. Keeps your file changes."),
  command: msg("Presses the command's keyboard shortcut for you."),
  stop: msg("Stops the run in the thread on screen."),
  send: msg("Sends what you have typed. While the thread is running, it stops the run instead."),
  clear: msg("Clears the draft, or cancels dictation and keeps the draft."),
  page: msg("Shows another page of keys."),
};

const DEFAULT_ACTIONS: Readonly<Record<ActionKind, StreamDeckKeyAction | null>> = {
  none: null,
  "usage-limit": { type: "usage-limit", window: "session" },
  "usage-graph": DEFAULT_USAGE_GRAPH,
  context: { type: "context" },
  attention: { type: "attention" },
  thread: { type: "thread", slot: 1 },
  approval: { type: "approval" },
  answer: { type: "answer", option: 1 },
  reply: { type: "reply", label: "", text: DEFAULT_REPLY.text },
  dictation: DEFAULT_DICTATION_KEY,
  revert: { type: "revert" },
  command: { type: "command", command: "chat.new" },
  stop: { type: "stop" },
  send: { type: "send" },
  clear: { type: "clear" },
  page: { type: "page", direction: "next" },
};

const LIMIT_WINDOWS: ReadonlyArray<StreamDeckLimitWindow> = ["session", "weekly"];
const LIMIT_WINDOW_LABELS: Readonly<Record<StreamDeckLimitWindow, string>> = {
  session: msg("5-hour limit"),
  weekly: msg("Weekly limit"),
};
const APPROVAL_DECISIONS: ReadonlyArray<StreamDeckApprovalDecision> = [
  "accept",
  "acceptForSession",
  "decline",
];
const APPROVAL_DECISION_LABELS: Readonly<Record<StreamDeckApprovalDecision, string>> = {
  accept: msg("Approve once"),
  acceptForSession: msg("Approve for the session"),
  decline: msg("Decline"),
};
const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
/** The select's value for a limit key that follows the thread on screen. */
const THREAD_PROVIDER = ":thread";
/** Prefix of the limit select's value for one specific limit, ahead of its id. */
const SPECIFIC_LIMIT = "id:";

export function StreamDeckSettingsPanel() {
  const gt = useGT();
  const messages = useMessages();
  const searchableSetting = useSearchableSetting();
  const settings = useClientSettings((client) => client.streamDeck);
  const view = useSyncExternalStore(subscribeStreamDeck, getStreamDeckView);
  const [selectedKey, setSelectedKey] = useState<number | null>(null);
  // A logo loads after a key's first paint, so its arrival repaints the previews.
  const logoVersion = useSyncExternalStore(subscribeDeckLogos, getDeckLogoVersion);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], end: ["Space", "Enter", "Tab"], cancel: ["Escape"] },
    }),
  );
  const slots = view.faces.map((_, index) => index + 1);
  const { device } = view;
  const supported = device.status !== "unsupported";
  const save = (patch: Partial<typeof settings>) => void updateStreamDeckSettings(patch);
  const editPages = (
    edit: (pages: ReadonlyArray<StreamDeckPage>) => ReadonlyArray<StreamDeckPage>,
  ) =>
    updateStreamDeckSettings((current) => ({
      pages: edit(current.pages?.length ? current.pages : view.pages),
    }));
  const selectedAction =
    selectedKey === null ? null : (view.pages[view.page]?.keys[selectedKey] ?? null);
  const setSelectedAction = (action: StreamDeckKeyAction | null) => {
    if (selectedKey !== null) {
      void editPages((pages) => withStreamDeckKey(pages, view.page, selectedKey, action));
    }
  };
  const showPage = (page: number) => {
    setSelectedKey(null);
    showStreamDeckPage(page);
  };

  const deviceStatus =
    device.status === "connected"
      ? device.name
      : device.status === "elsewhere"
        ? gt`Another Bonfire window is using the Stream Deck.`
        : gt`No Stream Deck connected.`;

  return (
    <SettingsPageContainer>
      <SettingsSection id="stream-deck" title={gt`Stream Deck`}>
        <SettingsRow
          {...searchableSetting("stream-deck-enabled")}
          devicePreference
          description={
            supported
              ? gt`Show usage limits, thread status and quick controls on an Elgato Stream Deck plugged into this computer. Quit Elgato's Stream Deck app first, because only one app can use the deck at a time.`
              : gt`This browser can't reach USB devices. Use the desktop app, or a browser built on Chromium such as Chrome or Edge.`
          }
          control={
            <Switch
              checked={settings.enabled}
              disabled={!supported}
              onCheckedChange={(checked) => save({ enabled: Boolean(checked) })}
              aria-label={gt`Use a Stream Deck`}
            />
          }
        />
        {settings.enabled && supported ? (
          <SettingsRow
            {...searchableSetting("stream-deck-device")}
            devicePreference
            description={deviceStatus}
            control={
              device.status === "disconnected" ? (
                <Button size="sm" variant="outline" onClick={() => void connectStreamDeck()}>
                  <T>Connect</T>
                </Button>
              ) : null
            }
          />
        ) : null}
        <SettingsRow
          {...searchableSetting("stream-deck-brightness")}
          devicePreference
          description={gt`How bright the keys are, from 0 to 100.`}
          control={
            <div className="w-24">
              <NumberField
                value={settings.brightness}
                min={0}
                max={100}
                format={WHOLE_NUMBER}
                size="sm"
                onValueCommitted={(value) => {
                  if (value === null || !Number.isInteger(value)) return;
                  save({ brightness: value });
                }}
              >
                <NumberFieldGroup>
                  <NumberFieldInput
                    aria-label={gt`Brightness`}
                    onKeyDown={commitNumberFieldOnEnter}
                  />
                </NumberFieldGroup>
              </NumberField>
            </div>
          }
        />
      </SettingsSection>

      <SettingsSection
        {...{ id: searchableSetting("stream-deck-keys").id }}
        title={gt`Keys`}
        description={gt`Select a key to edit it. Drag it onto another key to swap their positions.`}
        headerAction={
          settings.pages === null ? null : (
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                setSelectedKey(null);
                save({ pages: DEFAULT_STREAM_DECK_SETTINGS.pages });
              }}
            >
              <T>Reset keys</T>
            </Button>
          )
        }
      >
        <div className="flex flex-col gap-3 px-3 py-4 sm:px-4">
          <div className="flex flex-wrap items-center gap-1">
            {view.pages.map((_, page) => (
              <Button
                // oxlint-disable-next-line react/no-array-index-key -- pages have no identity but their position
                key={page}
                size="xs"
                variant={page === view.page ? "secondary" : "ghost"}
                aria-pressed={page === view.page}
                aria-label={gt`Page ${{ number: page + 1 }}`}
                onClick={() => showPage(page)}
              >
                {page + 1}
              </Button>
            ))}
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={gt`Add a page`}
              onClick={async () => {
                const keyCount = view.columns * view.rows;
                const keys = Array.from({ length: keyCount }, (_, index) =>
                  index === keyCount - 1 ? DEFAULT_ACTIONS.page : null,
                );
                const saved = await editPages((pages) => [...pages, { keys }]);
                if (saved?.streamDeck.pages) showPage(saved.streamDeck.pages.length - 1);
              }}
            >
              <PlusIcon />
            </Button>
            {view.pages.length > 1 ? (
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={gt`Remove this page`}
                onClick={async () => {
                  const saved = await editPages((pages) =>
                    pages.filter((_, page) => page !== view.page),
                  );
                  if (saved) showPage(Math.max(0, view.page - 1));
                }}
              >
                <Trash2Icon />
              </Button>
            ) : null}
          </div>
          <DndContext
            key={`${view.page}:${view.editable}:${slots.length}`}
            sensors={sensors}
            collisionDetection={rectIntersection}
            onDragEnd={({ active, over }) => {
              if (!view.editable || !over || active.id === over.id) return;
              const from = Number(active.id) - 1;
              const to = Number(over.id) - 1;
              void editPages((pages) => {
                const keys = pages[view.page]?.keys;
                const moved = keys?.[from];
                if (!moved) return pages;
                const next = withStreamDeckKey(pages, view.page, from, keys[to] ?? null);
                return withStreamDeckKey(next, view.page, to, moved);
              });
              if (selectedKey === from) setSelectedKey(to);
              else if (selectedKey === to) setSelectedKey(from);
            }}
          >
            <SortableContext items={slots} strategy={rectSwappingStrategy}>
              <div
                className="grid w-fit max-w-full gap-2 rounded-xl bg-black p-3"
                style={{ gridTemplateColumns: `repeat(${view.columns}, minmax(0, 4.5rem))` }}
              >
                {view.faces.map((face, position) => {
                  const action = view.pages[view.page]?.keys[position] ?? null;
                  return (
                    <DeckKeyButton
                      // oxlint-disable-next-line react/no-array-index-key -- the slot is the key's identity
                      key={position}
                      slot={position + 1}
                      face={face}
                      logoVersion={logoVersion}
                      editable={view.editable}
                      empty={action === null}
                      selected={view.editable && position === selectedKey}
                      label={
                        !view.editable
                          ? gt`Key ${{ number: position + 1 }}`
                          : action === null
                            ? gt`Key ${{ number: position + 1 }}, empty`
                            : gt`Key ${{ number: position + 1 }}, ${{ action: deckActionLabel(action, messages) }}`
                      }
                      onSelect={() => setSelectedKey(position === selectedKey ? null : position)}
                    />
                  );
                })}
              </div>
            </SortableContext>
          </DndContext>
        </div>
        {view.editable ? null : (
          <p className="px-3 pb-4 text-xs text-muted-foreground sm:px-4">
            <T>Press Back on the deck to edit its keys.</T>
          </p>
        )}
        {selectedKey === null || !view.editable ? null : (
          <KeyEditor
            key={`${view.page}:${selectedKey}`}
            action={selectedAction}
            limitPools={view.limitPools}
            onGraphChange={(patch) => {
              void editPages((pages) => updateGraphKey(pages, view.page, selectedKey, patch));
            }}
            onChange={setSelectedAction}
          />
        )}
      </SettingsSection>
    </SettingsPageContainer>
  );
}

function DeckKeyButton(props: {
  readonly slot: number;
  readonly face: DeckFace;
  readonly logoVersion: number;
  readonly editable: boolean;
  readonly empty: boolean;
  readonly selected: boolean;
  readonly label: string;
  readonly onSelect: () => void;
}) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: props.slot,
    disabled: { draggable: !props.editable || props.empty, droppable: !props.editable },
  });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...(props.editable && !props.empty ? attributes : {})}
      {...listeners}
      aria-label={props.label}
      aria-pressed={props.selected}
      disabled={!props.editable}
      onClick={props.onSelect}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative aspect-square touch-none overflow-hidden rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${isDragging ? "z-10 cursor-grabbing" : props.empty ? "cursor-pointer" : "cursor-grab"}`}
    >
      <DeckKeyPreview key={props.logoVersion} face={props.face} />
      {props.selected ? (
        <span className="absolute right-1 top-1 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground">
          <PencilIcon className="size-2.5" />
        </span>
      ) : null}
    </button>
  );
}

function DeckKeyPreview({ face }: { readonly face: DeckFace }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- paints the key's face onto its canvas
  useEffect(() => {
    const context = canvasRef.current?.getContext("2d");
    if (context) drawDeckFace(context, PREVIEW_PIXELS, face);
  }, [face]);
  return (
    <canvas
      ref={canvasRef}
      width={PREVIEW_PIXELS}
      height={PREVIEW_PIXELS}
      className="size-full"
      aria-hidden
    />
  );
}

function KeyEditor({
  action,
  limitPools,
  onGraphChange,
  onChange,
}: {
  readonly action: StreamDeckKeyAction | null;
  readonly limitPools: StreamDeckView["limitPools"];
  readonly onGraphChange: (patch: Partial<GraphOptions>) => void;
  readonly onChange: (action: StreamDeckKeyAction | null) => void;
}) {
  const gt = useGT();
  const messages = useMessages();
  const kind: ActionKind = action?.type ?? "none";
  const specificLimits =
    action?.type === "usage-limit"
      ? limitPools
          .filter((pool) => !action.driver || pool.driver === action.driver)
          .flatMap((pool) =>
            pool.windows.map((window) => ({
              value: `${SPECIFIC_LIMIT}${pool.driver}:${window.id}`,
              driver: pool.driver,
              id: window.id,
              label: action.driver ? window.label : `${pool.name} · ${window.label}`,
            })),
          )
      : [];

  return (
    <>
      <SettingsRow
        title={gt`Action`}
        description={messages(ACTION_KIND_HELP[kind])}
        control={
          <Select
            value={kind}
            onValueChange={(next) => {
              if (next === null || next === kind) return;
              const fresh = DEFAULT_ACTIONS[next];
              onChange(
                fresh?.type === "reply"
                  ? { ...fresh, label: messages(DEFAULT_REPLY.label) }
                  : fresh,
              );
            }}
          >
            <SelectTrigger size="sm" className="w-full sm:w-56" aria-label={gt`Action`}>
              <SelectValue>
                {(value: ActionKind) => messages(ACTION_KIND_LABELS[value])}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              {ACTION_KINDS.map((value) => (
                <SelectItem key={value} hideIndicator value={value}>
                  {messages(ACTION_KIND_LABELS[value])}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        }
      />
      {action?.type === "usage-graph" ? (
        <>
          <SettingsRow
            title={gt`Usage metric`}
            control={
              <ToggleGroup
                aria-label={gt`Usage metric`}
                value={[action.metric ?? DEFAULT_USAGE_GRAPH.metric]}
                onValueChange={([metric]) => {
                  if (metric === "cost" || metric === "tokens") onGraphChange({ metric });
                }}
              >
                {METRIC_OPTIONS.filter((option) => option.value !== "limits").map((option) => (
                  <Toggle key={option.value} value={option.value}>
                    {messages(option.label)}
                  </Toggle>
                ))}
              </ToggleGroup>
            }
          />
          <SettingsRow
            title={gt`Usage period`}
            control={
              <ToggleGroup
                aria-label={gt`Usage period`}
                value={[String(action.days ?? DEFAULT_USAGE_GRAPH.days)]}
                onValueChange={([value]) => {
                  const option = WINDOW_OPTIONS.find((option) => String(option.days) === value);
                  if (option) onGraphChange({ days: option.days });
                }}
              >
                {WINDOW_OPTIONS.map((option) => (
                  <Toggle key={option.days} value={String(option.days)}>
                    {messages(option.label)}
                  </Toggle>
                ))}
              </ToggleGroup>
            }
          />
        </>
      ) : null}
      {action?.type === "usage-limit" ? (
        <>
          <SettingsRow
            title={gt`Limit`}
            control={
              <Select
                value={
                  action.windowId === undefined
                    ? action.window
                    : `${SPECIFIC_LIMIT}${action.driver ?? THREAD_PROVIDER}:${action.windowId}`
                }
                onValueChange={(next) => {
                  if (next === null) return;
                  const { windowId: _, ...rest } = action;
                  const limit = specificLimits.find((option) => option.value === next);
                  if (limit) {
                    onChange({ ...rest, driver: limit.driver, windowId: limit.id });
                  } else if (next === "session" || next === "weekly") {
                    onChange({ ...rest, window: next });
                  }
                }}
              >
                <SelectTrigger size="sm" className="w-full sm:w-56" aria-label={gt`Limit`}>
                  <SelectValue>
                    {(value: string) =>
                      value === "session" || value === "weekly"
                        ? messages(LIMIT_WINDOW_LABELS[value])
                        : (specificLimits.find((limit) => limit.value === value)?.label ??
                          action.windowId)
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup align="end" alignItemWithTrigger={false}>
                  {LIMIT_WINDOWS.map((value) => (
                    <SelectItem key={value} hideIndicator value={value}>
                      {messages(LIMIT_WINDOW_LABELS[value])}
                    </SelectItem>
                  ))}
                  {specificLimits.map((limit) => (
                    <SelectItem key={limit.value} hideIndicator value={limit.value}>
                      {limit.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            }
          />
          <SettingsRow
            title={gt`Provider`}
            description={gt`Shows every account of the provider together, as the Usage page does, including accounts from limit sources such as CLIProxyAPI.`}
            control={
              <Select
                value={action.driver ?? THREAD_PROVIDER}
                onValueChange={(next) => {
                  if (next === null) return;
                  // A model's limit belongs to its provider, so another provider starts without one.
                  const { driver: _, windowId: __, ...rest } = action;
                  const pool = limitPools.find((entry) => entry.driver === next);
                  onChange(pool ? { ...rest, driver: pool.driver } : rest);
                }}
              >
                <SelectTrigger size="sm" className="w-full sm:w-56" aria-label={gt`Provider`}>
                  <SelectValue>
                    {(value: string) =>
                      value === THREAD_PROVIDER
                        ? gt`The thread's provider`
                        : (limitPools.find((entry) => entry.driver === value)?.name ?? value)
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup align="end" alignItemWithTrigger={false}>
                  <SelectItem hideIndicator value={THREAD_PROVIDER}>
                    <T>The thread's provider</T>
                  </SelectItem>
                  {limitPools.map((pool) => (
                    <SelectItem key={pool.driver} hideIndicator value={pool.driver}>
                      {pool.name}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            }
          />
          <SettingsRow
            title={gt`Custom limit ID`}
            control={
              <div className="w-full sm:w-56">
                <Input
                  key={`${action.driver}:${action.windowId ?? ""}`}
                  size="sm"
                  aria-label={gt`Custom limit ID`}
                  defaultValue={action.windowId ?? ""}
                  placeholder="seven_day_fable"
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                  }}
                  onBlur={(event) => {
                    const id = event.currentTarget.value.trim();
                    if (id === (action.windowId ?? "")) return;
                    const { windowId: _, ...rest } = action;
                    onChange(id ? { ...rest, windowId: id } : rest);
                  }}
                />
              </div>
            }
          />
        </>
      ) : null}
      {action?.type === "thread" ? (
        <NumberRow
          title={gt`Thread`}
          description={gt`Threads waiting on you come first, then the rest by when you last messaged them.`}
          value={action.slot}
          onChange={(slot) => onChange({ ...action, slot })}
        />
      ) : null}
      {action?.type === "answer" ? (
        <NumberRow
          title={gt`Option`}
          value={action.option}
          onChange={(option) => onChange({ ...action, option })}
        />
      ) : null}
      {action?.type === "approval" ? (
        <SettingsRow
          title={gt`Decision`}
          control={
            <Select<StreamDeckApprovalDecision | "review">
              value={action.decision ?? "review"}
              onValueChange={(decision) => {
                if (decision === "review") onChange({ type: "approval" });
                else if (decision !== null) onChange({ ...action, decision });
              }}
            >
              <SelectTrigger size="sm" className="w-full sm:w-56" aria-label={gt`Decision`}>
                <SelectValue>
                  {(value: StreamDeckApprovalDecision | "review") =>
                    value === "review"
                      ? gt`Review request`
                      : messages(APPROVAL_DECISION_LABELS[value])
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectPopup align="end" alignItemWithTrigger={false}>
                <SelectItem value="review" hideIndicator>{gt`Review request`}</SelectItem>
                {APPROVAL_DECISIONS.map((value) => (
                  <SelectItem key={value} hideIndicator value={value}>
                    {messages(APPROVAL_DECISION_LABELS[value])}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          }
        />
      ) : null}
      {action?.type === "reply" ? (
        <>
          <SettingsRow
            title={gt`Label`}
            description={gt`What the key shows.`}
            control={
              <div className="w-full sm:w-56">
                <Input
                  size="sm"
                  maxLength={24}
                  defaultValue={action.label}
                  aria-label={gt`Label`}
                  onBlur={(event) => onChange({ ...action, label: event.currentTarget.value })}
                />
              </div>
            }
          />
          <SettingsRow title={gt`Message`} description={gt`What the key sends.`}>
            <div className="pb-3">
              <Textarea
                size="sm"
                maxLength={4000}
                defaultValue={action.text}
                aria-label={gt`Message`}
                onBlur={(event) => onChange({ ...action, text: event.currentTarget.value })}
              />
            </div>
          </SettingsRow>
        </>
      ) : null}
      {action?.type === "dictation" ? (
        <SettingsRow
          title={gt`Send on release`}
          control={
            <Switch
              aria-label={gt`Send on release`}
              checked={action.sendOnRelease}
              onCheckedChange={(sendOnRelease) => onChange({ ...action, sendOnRelease })}
            />
          }
        />
      ) : null}
      {action?.type === "command" ? (
        <SettingsRow
          title={gt`Command`}
          description={gt`A command needs a keyboard shortcut to run from a key. Add one in Keybindings.`}
          control={
            <Select
              value={action.command}
              onValueChange={(command) => {
                if (command !== null) onChange({ ...action, command });
              }}
            >
              <SelectTrigger size="sm" className="w-full sm:w-56" aria-label={gt`Command`}>
                <SelectValue>
                  {(value: KeybindingCommand) => commandLabel(value, messages)}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup align="end" alignItemWithTrigger={false}>
                {STATIC_KEYBINDING_COMMANDS.filter(
                  (command) => command !== "composer.dictation",
                ).map((value) => (
                  <SelectItem key={value} hideIndicator value={value}>
                    {commandLabel(value, messages)}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          }
        />
      ) : null}
      {action?.type === "page" ? (
        <SettingsRow
          title={gt`Direction`}
          control={
            <Select
              value={action.direction}
              onValueChange={(direction) => {
                if (direction !== null) onChange({ ...action, direction });
              }}
            >
              <SelectTrigger size="sm" className="w-full sm:w-56" aria-label={gt`Direction`}>
                <SelectValue>
                  {(value: "next" | "previous") =>
                    value === "next" ? gt`Next page` : gt`Previous page`
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectPopup align="end" alignItemWithTrigger={false}>
                <SelectItem hideIndicator value="next">
                  <T>Next page</T>
                </SelectItem>
                <SelectItem hideIndicator value="previous">
                  <T>Previous page</T>
                </SelectItem>
              </SelectPopup>
            </Select>
          }
        />
      ) : null}
    </>
  );
}

function NumberRow({
  title,
  description,
  value,
  onChange,
}: {
  readonly title: string;
  readonly description?: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
}) {
  return (
    <SettingsRow
      title={title}
      description={description}
      control={
        <Select
          value={value}
          onValueChange={(next) => {
            if (next !== null) onChange(next);
          }}
        >
          <SelectTrigger size="sm" className="w-full sm:w-56" aria-label={title}>
            <SelectValue>{(shown: number) => shown}</SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            {(SLOTS.some((slot) => slot === value) ? SLOTS : [...SLOTS, value]).map((slot) => (
              <SelectItem key={slot} hideIndicator value={slot}>
                {slot}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      }
    />
  );
}
