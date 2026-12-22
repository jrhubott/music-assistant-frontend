import api from "@/plugins/api";
import { EventType } from "@/plugins/api/interfaces";
import { onScopeDispose } from "vue";

/**
 * Reload the page when it reconnects to a server that runs another version.
 *
 * For unattended screens: the server serves the frontend, so an update leaves
 * a page that nobody refreshes running the code it loaded before.
 */
export function useReloadOnServerUpdate(): void {
  let loadedVersion = api.serverInfo.value?.server_version;

  const unsubscribe = api.subscribe(EventType.CONNECTED, () => {
    const version = api.serverInfo.value?.server_version;
    if (loadedVersion && version && version !== loadedVersion) {
      window.location.reload();
      return;
    }
    loadedVersion ??= version;
  });
  onScopeDispose(unsubscribe);
}
