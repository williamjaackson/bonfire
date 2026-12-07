import type * as Electron from "electron";

const ELGATO_VENDOR_ID = 0x0fd9;

const installed = new WeakSet<Electron.Session>();

/**
 * Lets the app's own pages open an Elgato Stream Deck over WebHID. Electron shows no device
 * chooser, so a request finds nothing unless one is picked here. Every other device, and every
 * other origin in this session, stays denied.
 */
export function installStreamDeckHidAccess(
  session: Electron.Session,
  isApplicationUrl: (url: string) => boolean,
): void {
  // Windows share a session, and a second listener would answer the same request twice.
  if (installed.has(session)) return;
  installed.add(session);
  session.setDevicePermissionHandler(
    (details) =>
      details.deviceType === "hid" &&
      "vendorId" in details.device &&
      details.device.vendorId === ELGATO_VENDOR_ID &&
      isApplicationUrl(details.origin),
  );
  session.on("select-hid-device", (event, details, callback) => {
    event.preventDefault();
    const deck = isApplicationUrl(details.frame?.url ?? "")
      ? details.deviceList.find((device) => device.vendorId === ELGATO_VENDOR_ID)
      : undefined;
    callback(deck?.deviceId);
  });
}
