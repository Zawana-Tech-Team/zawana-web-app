import { probeBackend } from "./healthProbe";
import { API_BASE_URL } from "../config/runtime";
import { ConnectivityMonitor } from "./connectivityMonitor";
import { RECONNECTED } from "./protocol";

export class ConnectionError extends TypeError {
  readonly code: string;
  constructor(message: string, code = "CONNECTION_UNAVAILABLE") {
    super(message);
    this.code = code;
  }
}
const monitor = new ConnectivityMonitor({
  onlineHint: () => typeof navigator === "undefined" || navigator.onLine,
  reconnected: () => window.dispatchEvent(new Event(RECONNECTED)),
  probe: () => probeBackend(`${API_BASE_URL}/health`),
});
export const connectivitySnapshot = monitor.snapshot;
export const networkSnapshot = () => monitor.snapshot() === "online";
export const subscribeNetwork = monitor.subscribe;
export const connectionSucceeded = monitor.succeeded;
export const requestEpoch = monitor.requestEpoch;
export const connectionFailed = monitor.failed;
export const checkConnection = () => monitor.check();

let observers = 0;
let stop: (() => void) | undefined;
export function observeNetwork() {
  observers++;
  if (!stop) {
    let timer: ReturnType<typeof setTimeout> | undefined,
      disposed = false,
      retry = 0;
    const schedule = () => {
      if (disposed) return;
      if (networkSnapshot()) {
        clearTimeout(timer);
        timer = undefined;
        retry = 0;
        return;
      }
      if (timer) return;
      const delay = Math.min(60000, 5000 * 2 ** Math.min(retry++, 4));
      timer = setTimeout(() => {
        timer = undefined;
        if (document.hidden) schedule();
        else void monitor.check().finally(schedule);
      }, delay);
    };
    const connected = () => {
      retry = 0;
      clearTimeout(timer);
      timer = undefined;
      void monitor.check(networkSnapshot()).finally(schedule);
    };
    const offline = () => {
      monitor.offlineHint();
    };
    const visible = () => {
      if (!document.hidden) connected();
    };
    const unsubscribe = monitor.subscribe(() => {
      if (monitor.snapshot() !== "reconnecting") schedule();
    });
    window.addEventListener("offline", offline);
    window.addEventListener("online", connected);
    window.addEventListener("focus", visible);
    document.addEventListener("visibilitychange", visible);
    void monitor.check(true).finally(schedule);
    stop = () => {
      disposed = true;
      clearTimeout(timer);
      unsubscribe();
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", connected);
      window.removeEventListener("focus", visible);
      document.removeEventListener("visibilitychange", visible);
    };
  }
  return () => {
    if (--observers === 0) {
      stop?.();
      stop = undefined;
    }
  };
}
