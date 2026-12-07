import { smoothCurve } from "../components/usage/usageCurve";
import type { DeckFace, DeckIcon, DeckTone } from "./streamDeckFaces";
import { readDeckLogo } from "./streamDeckLogos";

type DeckContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

// A key is its own lit surface, so these do not follow the app theme.
const BACKGROUND = "#0c0c0e";
const TRACK = "#2a2a31";
const TEXT = "#f4f4f5";
const MUTED_TEXT = "#8b8b96";
const DIM_TEXT = "#4f4f59";
const TONE_COLORS: Readonly<Record<DeckTone, string>> = {
  neutral: "#a1a1aa",
  info: "#60a5fa",
  success: "#4ade80",
  warning: "#fbbf24",
  danger: "#f87171",
};

const FONT_FAMILY = '"Inter Variable", -apple-system, "Segoe UI", sans-serif';
/** Sizes below are for a 72px key and scale with the device's key size. */
const REFERENCE_SIZE = 72;

function ellipsize(context: DeckContext, text: string, maxWidth: number): string {
  if (context.measureText(text).width <= maxWidth) return text;
  let cut = text.length;
  while (cut > 1 && context.measureText(`${text.slice(0, cut)}…`).width > maxWidth) cut -= 1;
  return `${text.slice(0, cut).trimEnd()}…`;
}

/** Greedy word wrap; a word wider than the key breaks mid-word and the last line is cut short. */
function wrapLines(
  context: DeckContext,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const lines: string[] = [];
  let line = "";
  const push = (next: string) => {
    lines.push(line);
    line = next;
  };
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = line === "" ? word : `${line} ${word}`;
    if (context.measureText(joined).width <= maxWidth) {
      line = joined;
      continue;
    }
    if (line !== "") push("");
    let rest = word;
    while (context.measureText(rest).width > maxWidth && rest.length > 1) {
      let cut = rest.length - 1;
      while (cut > 1 && context.measureText(rest.slice(0, cut)).width > maxWidth) cut -= 1;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    line = rest;
  }
  if (line !== "") lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = ellipsize(context, `${kept[maxLines - 1]}…`, maxWidth);
  return kept;
}

/**
 * The Usage page's chart at key size: each series a smooth line from the baseline with a faint
 * fill under it, all areas first so no fill covers another series' line.
 */
function drawLines(
  context: DeckContext,
  lines: NonNullable<DeckFace["lines"]>,
  box: {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
    readonly stroke: number;
    readonly dim: boolean;
  },
): void {
  const floor = box.top + box.height;
  context.fillStyle = TRACK;
  context.fillRect(box.left, floor, box.width, 1);
  const curves = lines.map((line) => {
    const step = line.points.length < 2 ? 0 : box.width / (line.points.length - 1);
    const segments = smoothCurve(
      line.points.map((point, index) => ({
        x: box.left + index * step,
        y: floor - Math.max(0, Math.min(1, point)) * box.height,
      })),
    );
    return { color: box.dim ? DIM_TEXT : line.color, segments };
  });
  const trace = (segments: (typeof curves)[number]["segments"]) => {
    const first = segments[0];
    if (first === undefined) return false;
    context.beginPath();
    context.moveTo(first.from.x, first.from.y);
    for (const { c1, c2, to } of segments) {
      context.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, to.x, to.y);
    }
    return true;
  };
  for (const { color, segments } of curves) {
    if (!trace(segments)) continue;
    context.lineTo(box.left + box.width, floor);
    context.lineTo(box.left, floor);
    context.closePath();
    context.globalAlpha = 0.12;
    context.fillStyle = color;
    context.fill();
    context.globalAlpha = 1;
  }
  context.lineWidth = box.stroke;
  context.lineJoin = "round";
  for (const { color, segments } of curves) {
    if (!trace(segments)) continue;
    context.strokeStyle = color;
    context.stroke();
  }
}

const ICON_PATHS: Record<DeckIcon, string> = {
  pin: "M16 3l5 5-3 1-4 5v3l-7-7h3l5-4z M10 14l-7 7",
  mic: "M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 10v2a7 7 0 0 0 14 0v-2 M12 19v3 M8 22h8",
  send: "M3 3l18 9-18 9 3-9z M6 12h15",
  stop: "M5 5h14v14H5z",
  clear: "M2 12l7-7h12v14H9z M11 9l6 6 M17 9l-6 6",
  revert: "M8 4l-5 5 5 5 M4 9h10a6 6 0 0 1 0 12h-4",
  check: "M4 12l5 5L20 6",
  chat: "M21 11a8 8 0 0 1-8 8H9l-6 3 1.5-6A8 8 0 1 1 21 11z",
  shield: "M12 2l8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5z M8 11l3 3 5-6",
  question: "M3 11a9 9 0 1 1 5 8l-5 2 1-5z M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 3 M12 16h.01",
  guest: "M15 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M3 21v-2a7 7 0 0 1 11-6 M18 13v8 M14 17h8",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z M12 6v6l4 2",
  warning: "M12 3L2 21h20z M12 9v5 M12 17h.01",
  offline:
    "M3 3l18 18 M7 11a8 8 0 0 1 2-1 M4 7a15 15 0 0 1 2-1 M10 5a15 15 0 0 1 11 3 M10 15a4 4 0 0 1 4 0 M12 19h.01",
};
const paths = new Map<DeckIcon, Path2D>();

function drawIcon(
  context: DeckContext,
  icon: DeckIcon,
  x: number,
  y: number,
  size: number,
  color: string,
) {
  let path = paths.get(icon);
  if (!path) {
    path = new Path2D(ICON_PATHS[icon]);
    paths.set(icon, path);
  }
  context.save();
  context.translate(x - size / 2, y - size / 2);
  context.scale(size / 24, size / 24);
  context.lineWidth = 2;
  context.lineJoin = "round";
  context.lineCap = "round";
  context.strokeStyle = color;
  if (icon === "stop") {
    context.fillStyle = color;
    context.fill(path);
  } else context.stroke(path);
  context.restore();
}

/** Paints one key. `size` is the key's edge in device pixels. */
export function drawDeckFace(context: DeckContext, size: number, face: DeckFace): void {
  const scale = size / REFERENCE_SIZE;
  const px = (value: number) => Math.round(value * scale);
  const padding = px(5);
  const width = size - padding * 2;
  const tone = TONE_COLORS[face.tone];
  const font = (weight: number, points: number) =>
    `${weight} ${Math.max(1, points * scale)}px ${FONT_FAMILY}`;

  context.fillStyle = face.selected ? "#24446a" : BACKGROUND;
  context.fillRect(0, 0, size, size);

  context.textAlign = "center";
  context.textBaseline = "middle";
  const center = size / 2;
  if (face.corner) {
    context.font = font(600, 8);
    context.fillStyle = MUTED_TEXT;
    context.textAlign = "right";
    context.fillText(face.corner, size - px(3), px(6));
    context.textAlign = "center";
  }
  if (face.textLines) {
    context.font = font(600, 10.5);
    context.fillStyle = TEXT;
    context.textAlign = "left";
    face.textLines.forEach((line, i) => context.fillText(line, padding, px(19 + 13 * i), width));
    return;
  }
  if (face.icon !== null) {
    const labelled = face.value !== "";
    drawIcon(
      context,
      face.icon,
      center,
      labelled ? px(23) : face.meter !== null ? px(29) : center,
      px(labelled ? 24 : 33),
      face.active ? tone : DIM_TEXT,
    );
    if (face.icon === "mic" && face.meter !== null) {
      const lit = Math.round(face.meter * 8);
      for (let i = 0; i < 8; i++) {
        const height = px(4 + i);
        context.fillStyle =
          i >= lit
            ? TRACK
            : i < 5
              ? TONE_COLORS.success
              : i < 7
                ? TONE_COLORS.warning
                : TONE_COLORS.danger;
        context.fillRect(px(9 + i * 7), px(62) - height, px(5), height);
      }
    }
    if (labelled) {
      context.font = font(600, 11.5);
      context.fillStyle = face.active ? TEXT : DIM_TEXT;
      const lines = wrapLines(context, face.value, width, 2);
      lines.forEach((line, i) =>
        context.fillText(line, center, px(51 + (i - (lines.length - 1) / 2) * 13)),
      );
    }
    return;
  }

  const logo = face.logo === null ? null : readDeckLogo(face.logo);
  if (logo !== null) {
    // The logo and its label sit side by side, centered as one.
    const logoSize = px(14);
    const gap = face.caption === "" ? 0 : px(4);
    context.font = font(700, 11);
    const label = ellipsize(context, face.caption, width - logoSize - gap);
    const left = center - (logoSize + gap + context.measureText(label).width) / 2;
    context.globalAlpha = face.active ? 1 : 0.35;
    context.drawImage(logo, left, px(11) - logoSize / 2, logoSize, logoSize);
    context.globalAlpha = 1;
    context.textAlign = "left";
    context.fillStyle = face.active ? tone : DIM_TEXT;
    context.fillText(label, left + logoSize + gap, px(11.5));
    context.textAlign = "center";
  } else {
    const caption = [face.logoName, face.caption].filter(Boolean).join(" ");
    if (caption !== "") {
      context.font = font(600, 10);
      context.fillStyle = face.active ? tone : DIM_TEXT;
      context.fillText(ellipsize(context, caption, width), center, px(11));
    }
  }

  if (face.scopeLabel) {
    context.font = font(600, 9);
    context.fillStyle = MUTED_TEXT;
    context.fillText(ellipsize(context, face.scopeLabel, width), center, px(22));
  }
  const hasMeter = face.meter !== null;
  const detailY = hasMeter ? px(54) : px(61);
  if (face.detail !== "") {
    context.font = font(500, 10);
    context.fillStyle = face.active ? MUTED_TEXT : DIM_TEXT;
    context.fillText(ellipsize(context, face.detail, width), center, detailY);
  }

  if (face.meter !== null) {
    const height = px(5);
    const top = size - padding - height;
    context.fillStyle = TRACK;
    context.fillRect(padding, top, width, height);
    context.fillStyle = face.active ? tone : DIM_TEXT;
    context.fillRect(
      padding,
      top,
      Math.round(width * Math.max(0, Math.min(1, face.meter))),
      height,
    );
  }

  const top = face.scopeLabel ? px(29) : face.caption === "" && face.logo === null ? px(8) : px(19);
  const bottom = face.detail !== "" ? detailY - px(7) : hasMeter ? px(58) : size - px(8);

  if (face.lines !== null) {
    drawLines(context, face.lines, {
      left: padding,
      top: top + px(2),
      width,
      height: bottom - top - px(2),
      stroke: Math.max(1, 1.5 * scale),
      dim: !face.active,
    });
    return;
  }

  if (face.value === "") return;
  const middle = (top + bottom) / 2;
  context.fillStyle = face.active ? TEXT : DIM_TEXT;

  // One word takes the largest size that fits on a line; a phrase or title wraps instead.
  if (!/\s/.test(face.value)) {
    for (const points of face.scopeLabel ? [18, 14] : [24, 18, 14]) {
      context.font = font(700, points);
      if (context.measureText(face.value).width <= width) {
        context.fillText(face.value, center, middle);
        return;
      }
    }
  }
  context.font = font(600, 11.5);
  const lineHeight = px(13);
  const lines = wrapLines(
    context,
    face.value,
    width,
    Math.max(1, Math.floor((bottom - top) / lineHeight)),
  );
  const first = middle - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, index) => context.fillText(line, center, first + index * lineHeight));
}
