/**
 * Playback clock shared by the 3D render loop and the transport UI.
 *
 * The 3D loop reads getTime() every frame and advances the clock in useFrame.
 * React components subscribe through useSyncExternalStore, but notifications
 * are throttled so the DOM UI refreshes about 12 times per second instead of
 * once per animation frame.
 */
type Listener = () => void;

const NOTIFY_INTERVAL_MS = 80;

const nowMs = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

class PlaybackClock {
  private time = 0;
  private listeners = new Set<Listener>();
  private lastNotify = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  getTime = (): number => this.time;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /**
   * Set the playhead time.
   * immediate = true is used for user seeks (scrub, restart) so the UI answers at once.
   * immediate = false is used by the playback loop and is throttled.
   */
  setTime(time: number, immediate = false): void {
    this.time = Math.max(0, time);
    if (immediate) {
      this.flush();
    } else {
      this.scheduleNotify();
    }
  }

  stopNotifications(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private scheduleNotify(): void {
    const wait = NOTIFY_INTERVAL_MS - (nowMs() - this.lastNotify);
    if (wait <= 0) {
      this.flush();
    } else if (this.timer === null) {
      this.timer = setTimeout(() => {
        this.timer = null;
        this.flush();
      }, wait);
    }
  }

  private flush(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.lastNotify = nowMs();
    for (const listener of this.listeners) listener();
  }
}

export const playbackClock = new PlaybackClock();
