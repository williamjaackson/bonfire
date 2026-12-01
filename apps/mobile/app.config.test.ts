import { afterEach, expect, it, vi } from "vite-plus/test";

const configured = vi.hoisted(() => ({ env: {} as Record<string, string> }));

// Keep config parsing independent of local env files and build credentials.
vi.mock("../../scripts/lib/public-config.ts", () => ({
  loadRepoEnv: () => ({ ...configured.env, APP_VARIANT: process.env.APP_VARIANT }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  configured.env = {};
});

async function loadConfig(variant: string | undefined, env: Record<string, string> = {}) {
  vi.resetModules();
  vi.stubEnv("APP_VARIANT", variant);
  // app.config.ts copies its env into process.env; stubbing first lets afterEach undo that.
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  configured.env = env;
  return (await import("./app.config.ts")).default;
}

it.each(["prod", ""])("rejects APP_VARIANT=%j before selecting production IDs", async (value) => {
  await expect(loadConfig(value)).rejects.toThrow(
    "APP_VARIANT must be development, preview, or production.",
  );
});

it.each([
  [undefined, "io.github.williamjaackson.bonfire", "bonfire"],
  ["development", "io.github.williamjaackson.bonfire.dev", "bonfire-dev"],
  ["preview", "io.github.williamjaackson.bonfire.preview", "bonfire-preview"],
  ["production", "io.github.williamjaackson.bonfire", "bonfire"],
])(
  "keeps the iOS and Android identifiers for APP_VARIANT=%j",
  async (value, identifier, scheme) => {
    const config = await loadConfig(value);
    expect(config.ios?.bundleIdentifier).toBe(identifier);
    expect(config.android?.package).toBe(identifier);
    expect(config.scheme).toBe(scheme);
    // Bonfire has no hosted app, Clerk instance, Apple team or Expo project of its own, so an
    // unconfigured build claims no domain and names no account.
    expect(config.ios?.associatedDomains).toEqual([]);
    expect(config.android?.intentFilters).toEqual([]);
    expect(config.ios?.appleTeamId).toBeUndefined();
    expect(config.owner).toBeUndefined();
    expect(config.updates?.url).toBeUndefined();
  },
);

it("claims domains and names accounts only from configuration", async () => {
  const config = await loadConfig("production", {
    T3CODE_APPLE_TEAM_ID: "ABCDE12345",
    T3CODE_CLERK_PASSKEY_RP_DOMAINS: "clerk.example.com",
    T3CODE_EAS_PROJECT_ID: "11111111-2222-4333-8444-555555555555",
    T3CODE_EXPO_OWNER: "example-owner",
    T3CODE_HOSTED_APP_URL: "https://app.example.com",
  });
  expect(config.ios?.associatedDomains).toEqual([
    "applinks:clerk.example.com",
    "webcredentials:clerk.example.com",
    "applinks:app.example.com",
  ]);
  expect(config.android?.intentFilters?.[0]?.data).toEqual([
    { scheme: "https", host: "app.example.com", pathPrefix: "/threads/" },
  ]);
  expect(config.ios?.appleTeamId).toBe("ABCDE12345");
  expect(config.owner).toBe("example-owner");
  expect(config.updates?.url).toBe("https://u.expo.dev/11111111-2222-4333-8444-555555555555");
  expect(config.extra?.eas.projectId).toBe("11111111-2222-4333-8444-555555555555");
});
