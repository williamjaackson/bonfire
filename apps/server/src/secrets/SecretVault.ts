import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import {
  SecretVaultError,
  VaultEntry,
  VaultValue,
  type VaultMutation,
} from "@t3tools/contracts/secretVault";
import * as Context from "effect/Context";
import * as Aead from "effect/crypto/Aead";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as ServerSecretStore from "../auth/ServerSecretStore.ts";

const StoredEntry = Schema.Struct({ ...VaultEntry.fields, value: VaultValue });
type StoredEntry = typeof StoredEntry.Type;
const codec = Schema.fromJsonString(Schema.Array(StoredEntry));
const decode = Schema.decodeUnknownOption(codec);
const encode = Schema.encodeEffect(codec);
const storeName = "vault-v1";
const algorithm = Aead.aes256Gcm;
const sharedWith = (entry: VaultEntry, projectId: ProjectId) =>
  entry.projectId === null ? entry.serverWide === true : entry.projectId === projectId;

const metadata = ({ id, name, hint, projectId, serverWide }: StoredEntry): VaultEntry => ({
  id,
  name,
  hint,
  projectId,
  ...(serverWide && { serverWide }),
});

export class SecretVault extends Context.Service<
  SecretVault,
  {
    readonly list: (
      projectId?: ProjectId,
    ) => Effect.Effect<readonly VaultEntry[], SecretVaultError>;
    readonly mutate: (
      input: VaultMutation,
    ) => Effect.Effect<readonly VaultEntry[], SecretVaultError>;
    readonly remember: (
      values: ReadonlyArray<{ name: string; value: string }>,
      serverWide?: true,
    ) => Effect.Effect<readonly string[], SecretVaultError>;
    readonly reveal: (id: string, projectId?: ProjectId) => Effect.Effect<string, SecretVaultError>;
  }
>()("t3/secrets/SecretVault") {}

const make = Effect.gen(function* () {
  const store = yield* ServerSecretStore.ServerSecretStore;
  const random = yield* SecureRandom.SecureRandom;
  const cipher = yield* Aead.Aead;
  const lock = yield* Semaphore.make(1);
  // Neither the schema error (which can contain the entire input) nor the value may cross RPC.
  const unavailable = () => new SecretVaultError({ reason: "unavailable" });
  const key = store.getOrCreateRandom("vault-key-v1", algorithm.keyLength).pipe(
    Effect.flatMap((bytes) => Aead.key(algorithm, bytes)),
    Effect.mapError(unavailable),
  );
  const read = Effect.fn("SecretVault.read")(function* () {
    const data = yield* store.get(storeName).pipe(Effect.mapError(unavailable));
    if (Option.isNone(data)) return [];
    const bytes = data.value;
    const plain = yield* cipher
      .decrypt(yield* key, bytes.subarray(algorithm.nonceLength), {
        nonce: bytes.subarray(0, algorithm.nonceLength),
      })
      .pipe(Effect.mapError(unavailable));
    const entries = decode(new TextDecoder().decode(plain));
    if (Option.isNone(entries)) return yield* unavailable();
    return entries.value;
  });
  const write = Effect.fn("SecretVault.write")(function* (entries: readonly StoredEntry[]) {
    const plain = yield* encode(entries).pipe(Effect.mapError(unavailable));
    const nonce = yield* random
      .randomBytes(algorithm.nonceLength)
      .pipe(Effect.mapError(unavailable));
    const encrypted = yield* cipher
      .encrypt(yield* key, new TextEncoder().encode(plain), { nonce })
      .pipe(Effect.mapError(unavailable));
    const bytes = new Uint8Array(nonce.length + encrypted.length);
    bytes.set(nonce);
    bytes.set(encrypted, nonce.length);
    yield* store.set(storeName, bytes).pipe(Effect.mapError(unavailable));
  });
  const list = Effect.fn("SecretVault.list")(function* (projectId?: ProjectId) {
    const entries = yield* read();
    return (
      projectId === undefined ? entries : entries.filter((entry) => sharedWith(entry, projectId))
    ).map(metadata);
  });
  const reveal = Effect.fn("SecretVault.reveal")(function* (id: string, projectId?: ProjectId) {
    const entry = (yield* read()).find((row) => row.id === id);
    if (!entry || (projectId !== undefined && !sharedWith(entry, projectId))) {
      return yield* new SecretVaultError({ reason: "missing" });
    }
    return entry.value;
  });
  const mutate = Effect.fn("SecretVault.mutate")(function* (input: VaultMutation) {
    const entries = [...(yield* read())];
    const index =
      input.type === "create" ? entries.length : entries.findIndex((row) => row.id === input.id);
    if (index < 0) return yield* new SecretVaultError({ reason: "missing" });
    if (input.type === "delete") {
      entries.splice(index, 1);
    } else {
      const value = input.value ?? entries[index]?.value;
      if (value === undefined) return yield* new SecretVaultError({ reason: "missing" });
      // Rotate the handle on every edit so old references cannot pick up a replacement.
      entries[index] = {
        id: yield* random.uuidV4(),
        name: input.name,
        hint: input.hint,
        projectId: input.projectId,
        ...(input.projectId === null && input.serverWide && { serverWide: input.serverWide }),
        value,
      };
    }
    yield* write(entries);
    return entries.map(metadata);
  }, lock.withPermits(1));
  const remember: SecretVault["Service"]["remember"] = Effect.fn("SecretVault.remember")(function* (
    values,
    serverWide,
  ) {
    const entries = [...(yield* read())];
    const ids: string[] = [];
    for (const { name, value } of values) {
      const label = name.trim().slice(0, 120).trim();
      const previous = entries.find(
        (row) =>
          row.name === label &&
          row.value === value &&
          row.projectId === null &&
          row.serverWide === serverWide,
      );
      if (previous) {
        ids.push(previous.id);
      } else {
        const id = yield* random.uuidV4();
        entries.push({
          id,
          name: label,
          value,
          hint: "",
          projectId: null,
          ...(serverWide && { serverWide }),
        });
        ids.push(id);
      }
    }
    yield* write(entries);
    return ids;
  }, lock.withPermits(1));

  return SecretVault.of({ list, reveal, mutate, remember });
});

export const layer = Layer.effect(SecretVault, make);
