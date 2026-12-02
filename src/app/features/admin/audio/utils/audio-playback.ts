import { signal } from '@angular/core';

/**
 * Playback state for the timestamp editor.
 *
 * Depends on the narrow {@link PlayableMedia} shape rather than on `HTMLAudioElement`, so the
 * rules about seeking and position can be tested with a plain object — and so nothing here
 * assumes a browser. An `<audio>` element satisfies the shape structurally.
 */

/** The only parts of a media element this needs. */
export interface PlayableMedia {
  paused: boolean;
  /** Seconds, as the media API reports it. */
  currentTime: number;
  /** Seconds. `NaN` until metadata has loaded, `Infinity` for a stream. */
  readonly duration?: number;
  /** True once playback reached the end of the media. */
  readonly ended?: boolean;
  play(): Promise<void>;
  pause(): void;
  playbackRate?: number;
  preservesPitch?: boolean;
}

/** Animation-frame scheduling, injectable so the frame loop is testable without a browser. */
export interface FrameScheduler {
  request(callback: () => void): number;
  cancel(handle: number): void;
}

const browserFrames: FrameScheduler = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
};

export type PlaybackRate = 0.75 | 1 | 1.25 | 1.5;
export const PLAYBACK_RATES: readonly PlaybackRate[] = [0.75, 1, 1.25, 1.5];

interface PlayRange {
  fromMs: number;
  toMs: number;
  loop: boolean;
}

const MS_PER_SECOND = 1_000;

export class AudioPlayback {
  private media: PlayableMedia | null = null;
  private range: PlayRange | null = null;
  private frame: number | null = null;

  constructor(private readonly frames: FrameScheduler = browserFrames) {}

  /** True while a bounded play (ayah, boundary, loop) is running. */
  readonly rangeActive = signal(false);
  readonly looping = signal(false);
  readonly rate = signal<PlaybackRate>(1);

  readonly isPlaying = signal(false);
  /** Where playback currently sits, in milliseconds. */
  readonly positionMs = signal(0);
  /** What the element reports once its metadata lands, in ms — null while still unknown. */
  readonly mediaDurationMs = signal<number | null>(null);
  /** True once the element has loaded its metadata or given up — whatever length it knows is in. */
  readonly mediaSettled = signal(false);

  /** Called once the template's element exists. */
  attach(media: PlayableMedia | null): void {
    this.media = media;
    if (media) this.applyRate();
  }

  setRate(rate: PlaybackRate): void {
    this.rate.set(rate);
    this.applyRate();
  }

  /**
   * Plays `[fromMs, toMs]` and stops at its end (or starts over, with `loop`). The end is checked
   * every animation frame, so playback stops within one frame of the boundary.
   */
  playRange(fromMs: number, toMs: number, opts: { loop?: boolean } = {}): void {
    // A saved end may sit a little past the real media end; the media stops there anyway.
    const mediaEnd = this.mediaDurationMs();
    if (mediaEnd != null) toMs = Math.min(toMs, mediaEnd);
    if (!this.media || toMs <= fromMs) return;
    this.range = { fromMs, toMs, loop: !!opts.loop };
    this.rangeActive.set(true);
    this.looping.set(!!opts.loop);
    this.media.currentTime = fromMs / MS_PER_SECOND;
    this.positionMs.set(Math.round(fromMs));
    void this.media.play().catch(() => this.isPlaying.set(false));
  }

  cancelRange(): void {
    this.range = null;
    this.rangeActive.set(false);
    this.looping.set(false);
  }

  pause(): void {
    this.cancelRange();
    this.media?.pause();
  }

  /** Stops the frame loop; call when the page goes away. */
  dispose(): void {
    this.stopFrames();
    this.cancelRange();
  }

  toggle(): void {
    if (!this.media) return;

    if (this.media.paused) {
      // A rejected play() is normal — autoplay policy, or a source that never loaded.
      void this.media.play().catch(() => this.isPlaying.set(false));
    } else {
      this.cancelRange();
      this.media.pause();
    }
  }

  /** Moves playback to an absolute position, clamped to the track. */
  seekTo(ms: number, durationMs: number): void {
    const clamped = Math.min(Math.max(ms, 0), Math.max(durationMs, 0));

    if (this.range && (clamped < this.range.fromMs || clamped > this.range.toMs))
      this.cancelRange();
    this.positionMs.set(clamped);
    if (this.media) this.media.currentTime = clamped / MS_PER_SECOND;
  }

  seekBy(deltaMs: number, durationMs: number): void {
    this.seekTo(this.positionMs() + deltaMs, durationMs);
  }

  // --- media element callbacks ---

  onPlay(): void {
    this.isPlaying.set(true);
    this.startFrames();
  }

  /**
   * The element paused. A loop that ran into the end of the media starts over; any other pause
   * (media keys, the element's own controls, the end of the track) ends the range, so the next
   * L or P starts afresh instead of finding a stale loop.
   */
  onPause(): void {
    const range = this.range;
    if (range?.loop && this.media?.ended) {
      this.media.currentTime = range.fromMs / MS_PER_SECOND;
      this.positionMs.set(range.fromMs);
      void this.media.play().catch(() => this.isPlaying.set(false));
      return;
    }
    this.cancelRange();
    this.isPlaying.set(false);
    this.stopFrames();
  }

  onTimeUpdate(): void {
    if (this.media) this.positionMs.set(Math.round(this.media.currentTime * MS_PER_SECOND));
  }

  /**
   * The element is the last resort for track length, used when the catalogue row carries none.
   * A stream reports `Infinity` and an unloaded source `NaN`; neither is a duration.
   */
  onLoadedMetadata(): void {
    const seconds = this.media?.duration;

    this.mediaDurationMs.set(
      typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
        ? Math.round(seconds * MS_PER_SECOND)
        : null
    );
    this.mediaSettled.set(true);
  }

  /** A source that failed to load will report no length either. */
  onMediaError(): void {
    this.mediaSettled.set(true);
  }

  // --- frame loop: a smooth playhead and exact range ends ---

  private startFrames(): void {
    if (this.frame != null) return;
    this.frame = this.frames.request(() => this.tick());
  }

  private stopFrames(): void {
    if (this.frame == null) return;
    this.frames.cancel(this.frame);
    this.frame = null;
  }

  private tick(): void {
    this.frame = null;
    const media = this.media;
    if (!media || media.paused) return;

    const ms = Math.round(media.currentTime * MS_PER_SECOND);
    const range = this.range;
    if (range && ms >= range.toMs) {
      if (range.loop) {
        media.currentTime = range.fromMs / MS_PER_SECOND;
        this.positionMs.set(range.fromMs);
      } else {
        this.cancelRange();
        media.pause();
        media.currentTime = range.toMs / MS_PER_SECOND;
        this.positionMs.set(range.toMs);
        return;
      }
    } else {
      this.positionMs.set(ms);
    }
    this.startFrames();
  }

  private applyRate(): void {
    if (!this.media) return;
    this.media.playbackRate = this.rate();
    this.media.preservesPitch = true;
  }
}
