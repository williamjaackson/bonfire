import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type {
  KeybindingCommand,
  KeybindingShortcut,
  ResolvedKeybindingsConfig,
} from "@t3tools/contracts/keybindings";

import { effectiveShortcutsForCommand, formatShortcutLabel } from "../keybindings";
import { isEditableFocused } from "../lib/editableFocus";
import { isPreviewFocused } from "../lib/previewFocus";
import { isTerminalFocused } from "../lib/terminalFocus";
import { isMacPlatform } from "../lib/utils";
import { isModelPickerOpen } from "../modelPickerVisibility";
import { selectThreadTerminalUiState, useTerminalUiStateStore } from "../terminalUiStateStore";

// Shortcuts store lower-cased key names; handlers that read `event.key` expect the DOM's spelling.
const DOM_KEY_NAMES: Readonly<Record<string, string>> = {
  escape: "Escape",
  enter: "Enter",
  tab: "Tab",
  backspace: "Backspace",
  delete: "Delete",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
  arrowup: "ArrowUp",
  arrowdown: "ArrowDown",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
};

function keyboardEventInit(shortcut: KeybindingShortcut): KeyboardEventInit {
  const mac = isMacPlatform(navigator.platform);
  const { key } = shortcut;
  const code = /^[a-z]$/.test(key)
    ? `Key${key.toUpperCase()}`
    : /^[0-9]$/.test(key)
      ? `Digit${key}`
      : undefined;
  return {
    key: DOM_KEY_NAMES[key] ?? key,
    ...(code === undefined ? {} : { code }),
    metaKey: shortcut.metaKey || (shortcut.modKey && mac),
    ctrlKey: shortcut.ctrlKey || (shortcut.modKey && !mac),
    shiftKey: shortcut.shiftKey,
    altKey: shortcut.altKey,
    bubbles: true,
    cancelable: true,
    composed: true,
  };
}

/** The label of the shortcut a command key would press, or null when the command has none. */
export function readCommandShortcutLabel(
  keybindings: ResolvedKeybindingsConfig,
  command: KeybindingCommand,
): string | null {
  const shortcut = keybindings.findLast((rule) => rule?.command === command)?.shortcut;
  return shortcut === undefined ? null : formatShortcutLabel(shortcut);
}

/**
 * Commands are resolved from key events in many places, so a hardware key runs one the way a
 * keyboard does: it presses the command's shortcut at the focused element. Returns the release,
 * for commands that act while held, or null when no shortcut applies in the current context.
 */
export function pressCommandShortcut(
  keybindings: ResolvedKeybindingsConfig,
  command: KeybindingCommand,
  activeThread: ScopedThreadRef | null,
): (() => void) | null {
  const shortcut = effectiveShortcutsForCommand(keybindings, command, {
    context: {
      terminalFocus: isTerminalFocused(),
      previewFocus: isPreviewFocused(),
      editableFocus: isEditableFocused(),
      modelPickerOpen: isModelPickerOpen(),
      terminalOpen:
        activeThread !== null &&
        selectThreadTerminalUiState(
          useTerminalUiStateStore.getState().terminalUiStateByThreadKey,
          activeThread,
        ).terminalOpen,
    },
  })[0];
  if (shortcut === undefined) return null;
  const target = document.activeElement ?? document.body;
  const init = keyboardEventInit(shortcut);
  target.dispatchEvent(new KeyboardEvent("keydown", init));
  return () => {
    target.dispatchEvent(new KeyboardEvent("keyup", init));
  };
}
