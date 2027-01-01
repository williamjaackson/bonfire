import { providerClients } from "@t3tools/client-runtime/provider-clients";
import type { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import type { ProviderIcon } from "@t3tools/provider-core/client";
import { createElement } from "react";

import { bundledProviderIcon, providerLogoColor } from "../components/chat/ProviderInstanceIcon";

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
/** A key is always dark, so a logo that follows the theme takes its dark-theme color. */
const THEMED_LOGO_COLOR = "#ffffff";
/** Rasterized well above any key's logo size, so one image serves every deck. */
const LOGO_PIXELS = 128;

const logos = new Map<ProviderDriverKind, HTMLImageElement | null>();
const listeners = new Set<() => void>();
let version = 0;

const attribute = (value: string | number) =>
  String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

function packageIconMarkup(icon: ProviderIcon): string {
  const gradients = icon.paths
    .map((path, index) =>
      path.gradient
        ? `<linearGradient id="g${index}" gradientUnits="userSpaceOnUse" x1="${path.gradient.x1}" y1="${path.gradient.y1}" x2="${path.gradient.x2}" y2="${path.gradient.y2}">${path.gradient.stops
            .map((stop) => `<stop offset="${stop.offset}" stop-color="${attribute(stop.color)}"/>`)
            .join("")}</linearGradient>`
        : "",
    )
    .join("");
  const paths = icon.paths
    .map((path, index) => {
      const fill = path.gradient ? `url(#g${index})` : (path.fill?.dark ?? icon.fill.dark);
      return `<path d="${attribute(path.d)}" fill="${attribute(fill)}"${path.fillRule ? ` fill-rule="${path.fillRule}"` : ""}/>`;
    })
    .join("");
  return `<svg xmlns="${SVG_NAMESPACE}" viewBox="${attribute(icon.viewBox)}"><defs>${gradients}</defs>${paths}</svg>`;
}

/**
 * The app's bundled logos take their color from CSS classes, which an image has no stylesheet
 * for, so the color is set on the root once the component is rendered to markup.
 */
async function bundledIconMarkup(driver: ProviderDriverKind): Promise<string | null> {
  const Icon = bundledProviderIcon(driver);
  if (Icon === null) return null;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const svg = new DOMParser().parseFromString(
    renderToStaticMarkup(createElement(Icon)),
    "image/svg+xml",
  ).documentElement;
  svg.setAttribute("xmlns", SVG_NAMESPACE);
  svg.setAttribute("fill", providerLogoColor(driver) ?? THEMED_LOGO_COLOR);
  return new XMLSerializer().serializeToString(svg);
}

async function loadLogo(driver: ProviderDriverKind): Promise<void> {
  const packageIcon = providerClients.get(driver)?.icon;
  const markup = packageIcon ? packageIconMarkup(packageIcon) : await bundledIconMarkup(driver);
  if (markup === null) return;
  const sized = markup.replace("<svg ", `<svg width="${LOGO_PIXELS}" height="${LOGO_PIXELS}" `);
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sized)}`;
  await image.decode();
  logos.set(driver, image);
  version += 1;
  for (const listener of listeners) listener();
}

/**
 * A provider's logo as an image a key can draw, or null while it loads and for a provider
 * without one. The first read starts the load; subscribers hear when it lands.
 */
export function readDeckLogo(driver: ProviderDriverKind): HTMLImageElement | null {
  if (!logos.has(driver)) {
    logos.set(driver, null);
    void loadLogo(driver).catch(() => undefined);
  }
  return logos.get(driver) ?? null;
}

export function subscribeDeckLogos(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Changes whenever a logo finishes loading, for anything that caches drawn keys. */
export function getDeckLogoVersion(): number {
  return version;
}
