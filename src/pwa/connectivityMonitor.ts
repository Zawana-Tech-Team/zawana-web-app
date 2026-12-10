export type ConnectivityState =
  | "online"
  | "offline"
  | "backend-unavailable"
  | "reconnecting";
type Options = {
  probe: () => Promise<boolean | "backend-unavailable">;
  onlineHint: () => boolean;
  reconnected: () => void;
  sleep?: (milliseconds: number) => Promise<void>;
};

/** Only repeated health failures confirm an outage. No application requests are replayed. */
export class ConnectivityMonitor {
  private state: ConnectivityState = "online";
  private listeners = new Set<() => void>();
  private flight: Promise<boolean> | undefined;
  private successfulRequests = 0;
  private disruption = 0;
  requestEpoch = () => this.disruption;
  private needsRefresh = false;
  private options: Options;
  constructor(options: Options) {
    this.options = options;
  }
  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(state: ConnectivityState) {
    if (state === this.state) return;
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }
  succeeded = (startedAt = this.disruption) => {
    if (startedAt !== this.disruption) return;
    this.successfulRequests++;
    this.publish("online");
    if (this.needsRefresh) {
      this.needsRefresh = false;
      this.options.reconnected();
    }
  };
  failed = () => {
    // Background API polling must not bypass the outage retry/backoff timer.
    if (this.state === 'online') void this.check();
  };
  offlineHint = () => {
    this.disruption++;
    this.needsRefresh = true;
    void this.check();
  };
  check = (quiet = false): Promise<boolean> => {
    if (this.flight) return this.flight;
    const generation = this.successfulRequests;
    if (!quiet) this.publish("reconnecting");
    const run = async () => {
      let reachedServer = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (generation !== this.successfulRequests) return true;
        const epoch = this.disruption;
        try {
          const result = await this.options.probe();
          if (result === true) {
            if (epoch !== this.disruption) { attempt--; continue; }
            this.succeeded();
            return true;
          }
          if (result === "backend-unavailable") reachedServer = true;
        } catch {
          /* Retry failed health reads only. */
        }
        if (generation !== this.successfulRequests) return true;
        this.publish("reconnecting");
        if (attempt < 2)
          await (
            this.options.sleep ||
            ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
          )(500 * 2 ** attempt);
      }
      this.needsRefresh = true;
      this.disruption++;
      this.publish(
        reachedServer || this.options.onlineHint()
          ? "backend-unavailable"
          : "offline",
      );
      return false;
    };
    this.flight = run().finally(() => {
      this.flight = undefined;
    });
    return this.flight;
  };
}
