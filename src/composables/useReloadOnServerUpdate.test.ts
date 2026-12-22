import type { api as Api } from "@/plugins/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, type EffectScope } from "vue";

const connection = vi.hoisted(() => ({ handlers: new Set<() => void>() }));

vi.mock("@/plugins/api", () => ({
  default: {
    serverInfo: { value: undefined },
    subscribe: (_type: unknown, handler: () => void) => {
      connection.handlers.add(handler);
      return () => connection.handlers.delete(handler);
    },
  },
}));

let api: typeof Api;

const setServerVersion = (server_version?: string) => {
  api.serverInfo.value = (
    server_version ? { server_version } : undefined
  ) as typeof api.serverInfo.value;
};

const connect = (server_version: string) => {
  setServerVersion(server_version);
  connection.handlers.forEach((handler) => handler());
};

describe("useReloadOnServerUpdate", () => {
  const reload = vi.fn();
  let scope: EffectScope;
  let useReloadOnServerUpdate: () => void;

  const start = (loadedVersion?: string) => {
    setServerVersion(loadedVersion);
    scope = effectScope();
    scope.run(useReloadOnServerUpdate);
  };

  beforeEach(async () => {
    // the loaded version lives as long as the page, so each test loads its own
    vi.resetModules();
    ({ useReloadOnServerUpdate } = await import("./useReloadOnServerUpdate"));
    ({ default: api } = await import("@/plugins/api"));
    reload.mockClear();
    vi.spyOn(window.location, "reload").mockImplementation(reload);
  });

  afterEach(() => {
    scope.stop();
    vi.restoreAllMocks();
  });

  it("reloads when the server comes back on another version", () => {
    start("2.11.1.post1");
    connect("2.11.1.post2");
    expect(reload).toHaveBeenCalledOnce();
  });

  it("stays put when the same version reconnects", () => {
    start("2.11.1.post1");
    connect("2.11.1.post1");
    expect(reload).not.toHaveBeenCalled();
  });

  it("takes the first version it sees as the loaded one", () => {
    start();
    connect("2.11.1.post1");
    expect(reload).not.toHaveBeenCalled();
    connect("2.11.1.post2");
    expect(reload).toHaveBeenCalledOnce();
  });

  it("stops watching once the screen is left", () => {
    start("2.11.1.post1");
    scope.stop();
    connect("2.11.1.post2");
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads when the screen comes back after an update took it down", () => {
    start("2.11.1.post1");
    scope.stop();
    start("2.11.1.post2");
    expect(reload).toHaveBeenCalledOnce();
  });

  it("stays put when the screen comes back on the same version", () => {
    start("2.11.1.post1");
    scope.stop();
    start("2.11.1.post1");
    expect(reload).not.toHaveBeenCalled();
  });
});
