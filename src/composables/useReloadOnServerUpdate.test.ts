import api from "@/plugins/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, type EffectScope } from "vue";
import { useReloadOnServerUpdate } from "./useReloadOnServerUpdate";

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

  const start = (loadedVersion?: string) => {
    setServerVersion(loadedVersion);
    scope = effectScope();
    scope.run(useReloadOnServerUpdate);
  };

  beforeEach(() => {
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
});
