import type { SnoozePreset } from "@t3tools/client-runtime/state/thread-settled";
import { approvalTextParts } from "@t3tools/client-runtime/state/thread-requests";
import type { ProviderApprovalOption } from "@t3tools/contracts/providerPolicy";
import { msg } from "gt-react";
import type { MessageResolver } from "../i18n/messages";
import type { PendingApproval } from "../session-logic";
import type { DeckKeyAction } from "./streamDeckFaces";

export type DeckChoiceMenu = {
  readonly threadKey: string;
  readonly opener: number;
  index: number;
} & (
  | { readonly kind: "snooze"; readonly presets: readonly SnoozePreset[] }
  | {
      readonly kind: "approval";
      readonly requestId: PendingApproval["requestId"];
      detailPage: number;
    }
);

export function approvalOptions(
  request: PendingApproval,
  resolve: MessageResolver,
): readonly ProviderApprovalOption[] {
  return (
    request.options ?? [
      { decision: "accept", label: resolve(msg("Approve once")) },
      { decision: "decline", label: resolve(msg("Decline")) },
    ]
  );
}

function approvalDetail(
  request: PendingApproval,
  resolve: MessageResolver,
  page: number,
): DeckKeyAction {
  const fields = [
    request.appName,
    request.detail,
    request.reason,
    ...(request.options ?? []).flatMap((option) =>
      option.warning ? [option.label + "\n" + option.warning] : [],
    ),
  ].filter(Boolean);
  const labels = {
    command: msg("Command approval"),
    "file-change": msg("File change approval"),
    "file-read": msg("File read approval"),
    permission: msg("App permission approval"),
    "mcp-elicitation": msg("App access approval"),
  };
  const detail = fields.join("\n") || resolve(labels[request.requestKind]);
  const { parts, tail, hiddenLength } = approvalTextParts(detail, {
    length: 1600,
    tailLength: 100,
    namedRuns: 40,
    tailNamedRuns: 5,
  });
  const text =
    parts.map((p) => p.text).join("") +
    (hiddenLength ? " … " : "") +
    tail.map((p) => p.text).join("");
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      if (line && (line + " " + word).length <= 11) {
        line += " " + word;
        continue;
      }
      if (line) lines.push(line);
      const chunks = word.match(/.{1,11}/gu) ?? [];
      line = chunks.pop() ?? "";
      lines.push(...chunks);
    }
    if (line) lines.push(line);
  }
  const count = Math.max(1, Math.ceil(lines.length / 4));
  const index = page % count;
  return { type: "review-detail", lines: lines.slice(index * 4, index * 4 + 4), index, count };
}

export function choiceMenuKeys(
  menu: DeckChoiceMenu,
  count: number,
  approval: PendingApproval | null,
  resolve: MessageResolver,
): ReadonlyArray<DeckKeyAction | null> {
  const keys = Array<DeckKeyAction | null>(count).fill(null);
  if (count < 2) return keys;
  keys[count - 1] = { type: "back" };
  const header = menu.opener === count - 1 ? 0 : menu.opener;
  const current =
    menu.kind === "approval" && approval?.requestId === menu.requestId ? approval : null;
  keys[header] =
    current && menu.kind === "approval"
      ? approvalDetail(current, resolve, menu.detailPage)
      : {
          type: "menu-title",
          text:
            menu.kind === "snooze" ? resolve(msg("Snooze")) : resolve(msg("No pending approval")),
        };
  const choices: DeckKeyAction[] =
    menu.kind === "snooze"
      ? menu.presets.map((preset) => ({ type: "snooze-preset", preset }))
      : current
        ? approvalOptions(current, resolve).map((option) => ({ type: "review-decision", option }))
        : [];
  const positions = keys.flatMap((key, i) => (key === null ? [i] : []));
  const more =
    choices.length > positions.length && positions.length > 1 ? positions.pop() : undefined;
  const pages = Math.max(1, Math.ceil(choices.length / Math.max(1, positions.length)));
  const index = menu.index % pages;
  if (more !== undefined) keys[more] = { type: "more-options", index, count: pages };
  positions.forEach((position, i) => {
    keys[position] = choices[index * positions.length + i] ?? null;
  });
  return keys;
}
