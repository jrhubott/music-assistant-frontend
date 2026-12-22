import api from "@/plugins/api";
import { EventType } from "@/plugins/api/interfaces";
import { onScopeDispose } from "vue";

// Kept for the life of the page rather than of the screen: the app takes the
// screen down while a server restart outlasts the reconnect grace, and the
// screen that comes back still runs the code this version served.
let loadedVersion: string | undefined;

/**
 * Reload the page when it reconnects to a server that runs another version.
 *
 * For unattended screens: the server serves the frontend, so an update leaves
 * a page that nobody refreshes running the code it loaded before.
 */
export function useReloadOnServerUpdate(): void {
  const checkVersion = () => {
    const version = api.serverInfo.value?.server_version;
    if (loadedVersion && version && version !== loadedVersion) {
      window.location.reload();
      return;
    }
    loadedVersion ??= version;
  };

  checkVersion();
  onScopeDispose(api.subscribe(EventType.CONNECTED, checkVersion));
}
