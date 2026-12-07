/// <reference types="w3c-web-hid" />
import type { StreamDeckWeb } from "@elgato-stream-deck/webhid";

const ELGATO_VENDOR_ID = 0x0fd9;
const OWNER_LOCK = "bonfire:stream-deck";
const GRANT_CHANNEL = "bonfire:stream-deck";

export interface StreamDeckKeyGeometry {
  /** The device's own index for this key, which the layout position maps onto. */
  readonly index: number;
  readonly row: number;
  readonly column: number;
  /** Edge of the key's square screen, in pixels. */
  readonly size: number;
}

export type StreamDeckDeviceState =
  /** `elsewhere`: another window of this app holds the deck. */
  | { readonly status: "unsupported" | "disconnected" | "elsewhere" }
  | {
      readonly status: "connected";
      readonly name: string;
      readonly columns: number;
      readonly rows: number;
      /** The keys with a screen, left to right then top to bottom. */
      readonly keys: ReadonlyArray<StreamDeckKeyGeometry>;
    };

function isStreamDeckSupported(): boolean {
  return typeof navigator !== "undefined" && "hid" in navigator;
}

const loadLibrary = () => import("@elgato-stream-deck/webhid");

/**
 * One Stream Deck over WebHID. Two windows writing to one deck would each act on a press, so a
 * Web Lock picks a single owner and the others report `elsewhere` until it closes.
 */
export function createStreamDeckDevice(handlers: {
  readonly onKey: (position: number, pressed: boolean) => void;
  readonly onState: () => void;
}) {
  const supported = isStreamDeckSupported();
  let deck: StreamDeckWeb | null = null;
  let wanted = false;
  let owner = false;
  let opening = false;
  let releaseLock: (() => void) | null = null;
  let lockRequest: AbortController | null = null;
  let state: StreamDeckDeviceState = { status: supported ? "disconnected" : "unsupported" };

  const setState = (next: StreamDeckDeviceState) => {
    if (next.status === state.status && next.status !== "connected") return;
    state = next;
    handlers.onState();
  };
  const idle = (): StreamDeckDeviceState => ({
    status: !supported ? "unsupported" : wanted && !owner ? "elsewhere" : "disconnected",
  });

  const drop = async (showLogo: boolean) => {
    const current = deck;
    if (current === null) return;
    deck = null;
    current.removeAllListeners();
    setState(idle());
    if (showLogo) await current.resetToLogo().catch(() => undefined);
    await current.close().catch(() => undefined);
  };

  const adopt = (next: StreamDeckWeb) => {
    deck = next;
    const keys = next.CONTROLS.flatMap((control) =>
      control.type === "button" && control.feedbackType === "lcd"
        ? [
            {
              index: control.index,
              row: control.row,
              column: control.column,
              size: control.pixelSize.width,
            },
          ]
        : [],
    ).toSorted((left, right) => left.row - right.row || left.column - right.column);
    const position = (index: number) => keys.findIndex((key) => key.index === index);
    next.on("down", (control) => {
      if (control.type === "button" && position(control.index) !== -1) {
        handlers.onKey(position(control.index), true);
      }
    });
    next.on("up", (control) => {
      if (control.type === "button" && position(control.index) !== -1) {
        handlers.onKey(position(control.index), false);
      }
    });
    next.on("error", (error) => {
      console.warn("[stream-deck] device error", error);
      void drop(false);
    });
    setState({
      status: "connected",
      name: next.PRODUCT_NAME,
      columns: Math.max(0, ...keys.map((key) => key.column + 1)),
      rows: Math.max(0, ...keys.map((key) => key.row + 1)),
      keys,
    });
  };

  /** Opens a deck this origin was already granted; a no-op without one. */
  const open = async () => {
    if (!wanted || !owner || deck !== null || opening) return;
    opening = true;
    try {
      const { getStreamDecks } = await loadLibrary();
      const [first, ...rest] = await getStreamDecks();
      for (const extra of rest) void extra.close().catch(() => undefined);
      if (first === undefined) return;
      if (wanted && owner && deck === null) adopt(first);
      else await first.close().catch(() => undefined);
    } catch (error) {
      console.warn("[stream-deck] could not open the device", error);
    } finally {
      opening = false;
    }
  };

  const channel =
    supported && typeof BroadcastChannel !== "undefined"
      ? new BroadcastChannel(GRANT_CHANNEL)
      : null;
  if (channel) channel.onmessage = () => void open();

  const onConnect = (event: HIDConnectionEvent) => {
    if (event.device.vendorId === ELGATO_VENDOR_ID) void open();
  };
  // The event names the browser's device, not ours, so reopening tells which one left.
  const onDisconnect = (event: HIDConnectionEvent) => {
    if (event.device.vendorId === ELGATO_VENDOR_ID) void drop(false).then(open);
  };
  const onPageHide = () => void deck?.resetToLogo().catch(() => undefined);
  if (supported) {
    navigator.hid.addEventListener("connect", onConnect);
    navigator.hid.addEventListener("disconnect", onDisconnect);
    window.addEventListener("pagehide", onPageHide);
  }

  const onWriteError = (error: unknown) => {
    console.warn("[stream-deck] write failed", error);
    void drop(false);
  };

  return {
    state: () => state,
    start: () => {
      if (wanted || !supported) return;
      wanted = true;
      if (!("locks" in navigator)) {
        owner = true;
        void open();
        return;
      }
      setState(idle());
      const request = new AbortController();
      lockRequest = request;
      void navigator.locks
        .request(
          OWNER_LOCK,
          { signal: request.signal },
          () =>
            new Promise<void>((release) => {
              owner = true;
              releaseLock = release;
              setState(idle());
              void open();
            }),
        )
        .catch(() => undefined);
    },
    stop: () => {
      if (!wanted) return;
      wanted = false;
      owner = false;
      lockRequest?.abort();
      lockRequest = null;
      const release = releaseLock;
      releaseLock = null;
      // The lock goes after the logo is back, so the next owner does not draw under it.
      void drop(true).then(() => release?.());
      setState(idle());
    },
    /** Asks the browser for a deck. Needs a user gesture; resolves false when none was picked. */
    request: async (): Promise<boolean> => {
      if (!supported) return false;
      if (deck !== null) return true;
      const { requestStreamDecks } = await loadLibrary();
      try {
        const granted = await requestStreamDecks();
        // Released so the owning window, which may be another one, opens it.
        await Promise.all(granted.map((device) => device.close().catch(() => undefined)));
        if (granted.length === 0) return false;
      } catch (error) {
        console.warn("[stream-deck] request failed", error);
        return false;
      }
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel is scoped to the origin
      channel?.postMessage("granted");
      await open();
      return true;
    },
    draw: (position: number, pixels: Uint8ClampedArray) => {
      const key = state.status === "connected" ? state.keys[position] : undefined;
      if (deck === null || key === undefined) return;
      deck.fillKeyBuffer(key.index, pixels, { format: "rgba" }).catch(onWriteError);
    },
    setBrightness: (percent: number) => {
      deck?.setBrightness(percent).catch(onWriteError);
    },
    dispose: () => {
      if (supported) {
        navigator.hid.removeEventListener("connect", onConnect);
        navigator.hid.removeEventListener("disconnect", onDisconnect);
        window.removeEventListener("pagehide", onPageHide);
      }
      channel?.close();
    },
  };
}

export type StreamDeckDevice = ReturnType<typeof createStreamDeckDevice>;
