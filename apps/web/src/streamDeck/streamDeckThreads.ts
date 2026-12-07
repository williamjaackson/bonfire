import type { DeckKeyAction, DeckThread } from "./streamDeckFaces";
import type { DeckThreadOperation } from "./streamDeckChat";

export function threadBank(
  keys: ReadonlyArray<DeckKeyAction | null>,
  threadCount: number,
  requested: number,
  columns: number,
) {
  const positions = keys.flatMap((key, i) => (key?.type === "thread" ? [i] : []));
  if (
    !positions.some(
      (pos, i) => i > 0 && Math.floor(pos / columns) === Math.floor(positions[i - 1]! / columns),
    )
  )
    return { count: 1, index: 0, keys };
  const slots = [
    ...new Set(keys.flatMap((key) => (key?.type === "thread" ? [key.slot] : []))),
  ].toSorted((a, b) => a - b);
  const configured = new Set(slots);
  const remainingCount = threadCount - slots.filter((slot) => slot <= threadCount).length;
  const count = 1 + Math.ceil(remainingCount / slots.length);
  const index = Math.min(requested, count - 1);
  if (index === 0) return { count, index, keys };
  const remaining = Array.from({ length: threadCount }, (_, i) => i + 1).filter(
    (slot) => !configured.has(slot),
  );
  return {
    count,
    index,
    keys: keys.map((key) =>
      key?.type === "thread"
        ? {
            ...key,
            slot:
              remaining[(index - 1) * slots.length + slots.indexOf(key.slot)] ?? threadCount + 1,
          }
        : key,
    ),
  };
}

export function createThreadKeyGesture(
  select: (thread: DeckThread, actions: boolean, position: number) => void,
) {
  let pending: {
    position: number;
    thread: DeckThread | undefined;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  let sweep: { position: number; direction: number; at: number } | null = null;
  function cancel() {
    sweep = null;
    if (pending) clearTimeout(pending.timer);
    pending = null;
  }
  return {
    cancel,
    press(
      position: number,
      thread: DeckThread | undefined,
      selected: boolean,
      columns: number,
      canPage: boolean,
      swipe: (delta: number) => void,
    ) {
      const now = performance.now();
      const direction = sweep ? Math.sign(position - sweep.position) : 0;
      if (
        sweep &&
        now - sweep.at < 280 &&
        direction === sweep.direction &&
        Math.floor(position / columns) === Math.floor(sweep.position / columns)
      ) {
        sweep = { position, direction, at: now };
        return;
      }
      const previous = pending;
      cancel();
      if (
        previous &&
        previous.position !== position &&
        canPage &&
        Math.floor(previous.position / columns) === Math.floor(position / columns)
      ) {
        sweep = { position, direction: Math.sign(position - previous.position), at: now };
        swipe(-sweep.direction);
        return;
      }
      if (
        previous &&
        previous.position === position &&
        previous.thread &&
        thread?.threadId === previous.thread.threadId &&
        thread.environmentId === previous.thread.environmentId
      ) {
        select(thread, true, position);
        return;
      }
      if (!canPage) {
        if (thread) select(thread, selected, position);
        return;
      }
      pending = {
        position,
        thread,
        timer: setTimeout(() => {
          pending = null;
          if (thread) select(thread, selected, position);
        }, 280),
      };
    },
  };
}

export function threadActionKeys(
  keyCount: number,
  thread: DeckThread,
  operations: readonly DeckThreadOperation[],
  opener: number,
  reviewApproval: boolean,
): ReadonlyArray<DeckKeyAction | null> {
  const keys = Array<DeckKeyAction | null>(keyCount).fill(null);
  if (keyCount < 2) return keys;
  keys[keyCount - 1] = { type: "back" };
  keys[opener === keyCount - 1 ? 0 : opener] = { type: "thread-title", title: thread.title };
  if (reviewApproval && keys.includes(null)) keys[keys.indexOf(null)] = { type: "approval" };
  for (const operation of operations) {
    const at = keys.indexOf(null);
    if (at < 0) break;
    keys[at] = { type: "thread-action", operation };
  }
  return keys;
}
