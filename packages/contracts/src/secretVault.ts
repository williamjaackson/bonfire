import * as Schema from "effect/Schema";
import { SecretRef, ProjectId, TrimmedNonEmptyString, TrimmedString } from "./baseSchemas.ts";

export const VaultEntryId = Schema.String.check(Schema.isUUID());
const details = {
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(120)),
  hint: TrimmedString.check(Schema.isMaxLength(500)),
  projectId: Schema.NullOr(ProjectId),
  serverWide: Schema.optionalKey(Schema.Literal(true)),
};

export const VaultEntry = Schema.Struct({ id: VaultEntryId, ...details });
export type VaultEntry = typeof VaultEntry.Type;
export const VaultValue = Schema.String.check(Schema.isNonEmpty(), Schema.isMaxLength(65536));

export const VaultMutation = Schema.Union([
  Schema.Struct({ type: Schema.Literal("create"), ...details, value: VaultValue }),
  Schema.Struct({
    type: Schema.Literal("update"),
    ...VaultEntry.fields,
    value: Schema.optionalKey(VaultValue),
  }),
  Schema.Struct({ type: Schema.Literal("delete"), id: VaultEntryId }),
]);
export type VaultMutation = typeof VaultMutation.Type;

export class SecretVaultError extends Schema.TaggedError<SecretVaultError>()("SecretVaultError", {
  reason: Schema.Literals(["unavailable", "missing"]),
}) {
  override get message() {
    return this.reason === "missing"
      ? "This secret is no longer available. Refresh and try again."
      : "Could not access the secret vault.";
  }
}

export const ProjectSecretsInput = Schema.Struct({
  id: Schema.optional(VaultEntryId),
  delivery: Schema.optional(Schema.Literals(["file", "secretRef"])),
});
export type ProjectSecretsInput = typeof ProjectSecretsInput.Type;
export const ProjectSecretsResult = Schema.Union([
  Schema.Struct({
    secrets: Schema.Array(
      Schema.Struct({ id: VaultEntryId, name: details.name, hint: details.hint }),
    ),
  }),
  Schema.Struct({ file: Schema.String }),
  Schema.Struct({ secretRef: SecretRef }),
]);
export type ProjectSecretsResult = typeof ProjectSecretsResult.Type;
