#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off - A one-shot maintenance script; synchronous Node APIs keep it small.
// A GT catalog key is a hash of the English text, and forklift.yaml's `forbid` rules rename
// upstream's product in that text. `gt generate` alone would give each renamed string a new key
// holding English. This asks it for the new keys, then swaps them in where the old ones were.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as Yaml from "yaml";

// Kept in step with scripts/i18n-check.ts, which explains the two ways of running the gt CLI.
const GENERATE: Record<string, readonly [string, ...string[]]> = {
  "apps/web": [process.execPath, "node_modules/gt/bin/main.js", "generate"],
  "apps/mobile": [process.execPath, "node_modules/gt/bin/main.js", "generate"],
  "apps/desktop": [process.execPath, "scripts/i18n-generate.mjs"],
};

// JSX entries (`<T>`) are arrays and objects, so an entry is any JSON value.
type Entry = string | number | boolean | null | Entry[] | { [key: string]: Entry };
type Catalog = Record<string, Entry>;
interface RenameRule {
  readonly pattern: string;
  readonly in?: string | ReadonlyArray<string>;
  readonly replace?: string;
}

const root = NodePath.resolve(import.meta.dirname, "..");
const readJson = (file: string) => JSON.parse(NodeFS.readFileSync(file, "utf8"));
const rules: ReadonlyArray<RenameRule> =
  Yaml.parse(NodeFS.readFileSync(NodePath.join(root, "forklift.yaml"), "utf8")).forbid ?? [];

/** The renames forklift.yaml applies to this file, as one function over its text. */
function renamesFor(file: string): (text: string) => string {
  const applied = rules.flatMap((rule) => {
    const covers = [rule.in ?? "**"].flat().some((glob) => NodePath.matchesGlob(file, glob));
    return covers && rule.replace !== undefined
      ? [[new RegExp(rule.pattern, "g"), rule.replace] as const]
      : [];
  });
  return (text) => applied.reduce((out, [pattern, replace]) => out.replace(pattern, replace), text);
}

function renameEntry(entry: Entry, rename: (text: string) => string): Entry {
  if (typeof entry === "string") return rename(entry);
  if (Array.isArray(entry)) return entry.map((item) => renameEntry(item, rename));
  if (entry === null || typeof entry !== "object") return entry;
  return Object.fromEntries(
    Object.entries(entry).map(([key, value]) => [key, renameEntry(value, rename)]),
  );
}

// The formatter rewraps JSX text, and gt splits a `<T>` entry where the source line breaks, so the
// same sentence can arrive as "in " or as "in", " ". Entries are compared with those joined.
function comparable(entry: Entry): string {
  const join = (value: Entry): Entry => {
    if (Array.isArray(value)) {
      const joined: Entry[] = [];
      for (const item of value.map(join)) {
        const last = joined.at(-1);
        if (typeof item === "string" && typeof last === "string")
          joined[joined.length - 1] = last + item;
        else joined.push(item);
      }
      return joined;
    }
    if (value === null || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, join(child)]));
  };
  return JSON.stringify(join(entry));
}

// A merge can hand this script upstream's copy of a catalog. That copy has no translation for a
// string only this fork has: one it added, or one it reworded beyond what forklift.yaml renames.
// Those come from the catalog as last committed here; during a merge, HEAD is the fork.
function committed(file: string): Catalog {
  const shown = NodeChildProcess.spawnSync(
    "git",
    ["show", `HEAD:${NodePath.relative(root, file).split(NodePath.sep).join("/")}`],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 },
  );
  if (shown.status !== 0) return {};
  try {
    return JSON.parse(shown.stdout) as Catalog;
  } catch {
    return {};
  }
}

let moved = 0;
let kept = 0;
const untranslated: string[] = [];
const written: string[] = [];

for (const [app, [command, ...args]] of Object.entries(GENERATE)) {
  const appDir = NodePath.join(root, app);
  const config = readJson(NodePath.join(appDir, "gt.config.json"));
  const catalogFile = (locale: string) =>
    NodePath.join(appDir, config.files.gt.output.replace("[locale]", locale));
  const renamed = (locale: string): Catalog => {
    const rename = renamesFor(NodePath.relative(root, catalogFile(locale)));
    return Object.fromEntries(
      Object.entries(readJson(catalogFile(locale)) as Catalog).map(([key, entry]) => [
        key,
        renameEntry(entry, rename),
      ]),
    );
  };

  // The source catalog alone, to a temp dir: generating in place also reorders every catalog,
  // and a reordered catalog conflicts with each upstream change to it.
  const tmp = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "i18n-rekey-"));
  let source: Catalog;
  try {
    const tmpConfig = NodePath.join(tmp, "gt.config.json");
    NodeFS.writeFileSync(
      tmpConfig,
      JSON.stringify({ ...config, locales: [], files: { gt: { output: `${tmp}/[locale].json` } } }),
    );
    const gt = NodeChildProcess.spawnSync(command, [...args, "--config", tmpConfig], {
      cwd: appDir,
      encoding: "utf8",
    });
    if (gt.status !== 0) {
      console.error(`${app}: gt generate failed\n${gt.stdout}${gt.stderr}`);
      process.exit(1);
    }
    source = readJson(NodePath.join(tmp, `${config.defaultLocale}.json`));
  } finally {
    NodeFS.rmSync(tmp, { recursive: true, force: true });
  }

  // Pair each key the source no longer has with the new key that holds the same English.
  const sourceBefore = renamed(config.defaultLocale);
  const newKeys = new Map<string, string[]>();
  for (const [key, entry] of Object.entries(source)) {
    if (Object.hasOwn(sourceBefore, key)) continue;
    const text = comparable(entry);
    newKeys.set(text, [...(newKeys.get(text) ?? []), key]);
  }
  const rekeyed = new Map<string, string>();
  for (const [key, entry] of Object.entries(sourceBefore)) {
    if (Object.hasOwn(source, key)) continue;
    const next = newKeys.get(comparable(entry))?.shift();
    if (next !== undefined) rekeyed.set(key, next);
  }
  const placed = new Set(rekeyed.values());
  const own = new Map<string, Catalog>(
    (config.locales as string[]).map((locale) => [locale, committed(catalogFile(locale))]),
  );
  // A key is a hash of the English, so this fork's entry under the same key translates the same text.
  const ownTranslation = (locale: string, key: string): Entry | undefined => {
    const entry = own.get(locale)?.[key];
    return entry !== undefined && comparable(entry) !== comparable(source[key]!)
      ? entry
      : undefined;
  };
  for (const [key, entry] of Object.entries(source)) {
    if (Object.hasOwn(sourceBefore, key) || placed.has(key)) continue;
    if ((config.locales as string[]).some((locale) => ownTranslation(locale, key) !== undefined)) {
      continue;
    }
    untranslated.push(`${app}: ${key} ${JSON.stringify(entry)}`);
  }

  for (const locale of [config.defaultLocale, ...config.locales]) {
    const catalog: Catalog = {};
    for (const [key, entry] of Object.entries(renamed(locale))) {
      const target = Object.hasOwn(source, key) ? key : rekeyed.get(key);
      if (target === undefined) continue;
      catalog[target] = locale === config.defaultLocale ? source[target]! : entry;
      if (target !== key && locale !== config.defaultLocale) moved += 1;
    }
    for (const [key, entry] of Object.entries(source)) {
      if (Object.hasOwn(catalog, key)) continue;
      const translation = ownTranslation(locale, key);
      catalog[key] = translation ?? entry;
      if (translation !== undefined) kept += 1;
    }
    NodeFS.writeFileSync(catalogFile(locale), `${JSON.stringify(catalog, null, 2)}\n`);
    written.push(catalogFile(locale));
  }
}

const vp = NodePath.join(
  NodePath.dirname(NodeURL.fileURLToPath(import.meta.resolve("vite-plus/package.json"))),
  "bin/vp",
);
const fmt = NodeChildProcess.spawnSync(process.execPath, [vp, "fmt", ...written], {
  cwd: root,
  encoding: "utf8",
});
if (fmt.status !== 0) {
  console.error(`vp fmt failed\n${fmt.stdout}${fmt.stderr}`);
  process.exit(1);
}

console.log(`Moved ${moved} translations to new keys.`);
if (kept > 0) console.log(`Kept ${kept} translations only this fork has.`);
if (untranslated.length > 0) {
  console.log(
    `${untranslated.length} new strings hold English in every locale until translated:\n${untranslated.join("\n")}`,
  );
}
