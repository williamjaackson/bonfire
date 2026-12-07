import type { DeckDictationHold } from "./streamDeckChat";

const HOLD_MS = 280;
const DOUBLE_TAP_MS = 320;

type Gesture =
  | { mode: "down" | "waiting"; position: number; timer: ReturnType<typeof setTimeout> }
  | { mode: "held" | "hands-free"; position: number; recording: DeckDictationHold };

/** A tap is only a settings request once the interval for a second tap has passed. */
export function createDeckMic(handlers: {
  start(position: number): DeckDictationHold | null;
  settings(position: number): void;
  changed(): void;
}) {
  let gesture: Gesture | null = null;

  function clearTimer() {
    if (gesture?.mode === "down" || gesture?.mode === "waiting") {
      clearTimeout(gesture.timer);
      gesture = null;
    }
  }

  function start(position: number, mode: "held" | "hands-free") {
    clearTimer();
    const recording = handlers.start(position);
    if (recording) gesture = { mode, position, recording };
    handlers.changed();
  }

  function finish() {
    if (gesture?.mode !== "held" && gesture?.mode !== "hands-free") return;
    const { recording } = gesture;
    gesture = null;
    recording.release();
    handlers.changed();
  }

  return {
    down(position: number) {
      if (gesture?.mode === "hands-free") {
        finish();
      } else if (gesture?.mode === "waiting" && gesture.position === position) {
        start(position, "hands-free");
      } else if (gesture === null || gesture.mode === "waiting") {
        clearTimer();
        gesture = {
          mode: "down",
          position,
          timer: setTimeout(() => start(position, "held"), HOLD_MS),
        };
      }
    },
    up(position: number) {
      if (gesture?.position !== position) return;
      if (gesture.mode === "held") finish();
      else if (gesture.mode === "down") {
        clearTimer();
        gesture = {
          mode: "waiting",
          position,
          timer: setTimeout(() => {
            gesture = null;
            handlers.settings(position);
          }, DOUBLE_TAP_MS),
        };
      }
    },
    clearTimer,

    cancel() {
      const pending = gesture !== null;
      clearTimer();
      if (gesture?.mode === "held" || gesture?.mode === "hands-free") gesture.recording.cancel();
      gesture = null;
      return pending;
    },
  };
}
