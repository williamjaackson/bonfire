import type { MessageId } from "@t3tools/contracts/baseSchemas";

/** The on-screen chat owns the speech session and checkpoint operations the deck controls. */
export interface DeckDictationHold {
  release(): void;
  cancel(): void;
}

interface DeckComposer {
  canDictate: boolean;
  dictating: boolean;
  readLevel: (() => number) | null;
  start(sendOnRelease: boolean): DeckDictationHold | null;
  cancel(): void;
}

interface DeckRevert {
  threadKey: string;
  messageId: MessageId;
  turnCount: number;
  confirm(): void;
}

const listeners = new Set<() => void>();
export function subscribeDeckChat(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function chatControl<T>() {
  let current: T | null = null;
  return {
    read: () => current,
    register(value: T) {
      current = value;
      for (const listener of listeners) listener();
      return () => {
        if (current !== value) return;
        current = null;
        for (const listener of listeners) listener();
      };
    },
  };
}

export const deckComposer = chatControl<DeckComposer>();
export const deckRevert = chatControl<DeckRevert>();

export type DeckThreadOperation = "settle" | "pin" | "unpin" | "snooze";
export const deckThreadActions = chatControl<{
  readonly threadKey: string;
  readonly operations: readonly DeckThreadOperation[];
  perform(
    operation: Exclude<DeckThreadOperation, "snooze"> | { snoozedUntil: string },
  ): Promise<void>;
}>();
