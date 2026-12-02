import { AudioPlayback, type PlayableMedia } from './audio-playback';

const DURATION_MS = 60_000;

/** A stand-in for `<audio>`: the interface is narrow enough to implement honestly. */
function fakeMedia(overrides: Partial<PlayableMedia> = {}): PlayableMedia & { plays: number } {
  return {
    paused: true,
    currentTime: 0,
    plays: 0,
    play() {
      this.plays++;
      this.paused = false;
      return Promise.resolve();
    },
    pause() {
      this.paused = true;
    },
    ...overrides,
  };
}

describe('AudioPlayback', () => {
  it('starts paused at the beginning', () => {
    const playback = new AudioPlayback();

    expect(playback.isPlaying()).toBeFalse();
    expect(playback.positionMs()).toBe(0);
  });

  it('does nothing before an element is attached', () => {
    const playback = new AudioPlayback();

    expect(() => playback.toggle()).not.toThrow();
    expect(playback.isPlaying()).toBeFalse();
  });

  it('starts playback when paused', () => {
    const media = fakeMedia();
    const playback = new AudioPlayback();
    playback.attach(media);

    playback.toggle();

    expect(media.plays).toBe(1);
  });

  it('pauses playback when playing', () => {
    const media = fakeMedia({ paused: false });
    const playback = new AudioPlayback();
    playback.attach(media);

    playback.toggle();

    expect(media.paused).toBeTrue();
  });

  it('reports not playing when the browser refuses to play', async () => {
    const media = fakeMedia({ play: () => Promise.reject(new Error('blocked')) });
    const playback = new AudioPlayback();
    playback.attach(media);
    playback.onPlay();

    playback.toggle();
    await Promise.resolve();

    expect(playback.isPlaying()).toBeFalse();
  });

  it('seeks the element in seconds while reporting milliseconds', () => {
    const media = fakeMedia();
    const playback = new AudioPlayback();
    playback.attach(media);

    playback.seekTo(21_480, DURATION_MS);

    expect(playback.positionMs()).toBe(21_480);
    expect(media.currentTime).toBe(21.48);
  });

  it('refuses to seek before the start of the track', () => {
    const playback = new AudioPlayback();
    playback.attach(fakeMedia());

    playback.seekTo(-5_000, DURATION_MS);

    expect(playback.positionMs()).toBe(0);
  });

  it('refuses to seek past the end of the track', () => {
    const playback = new AudioPlayback();
    playback.attach(fakeMedia());

    playback.seekTo(90_000, DURATION_MS);

    expect(playback.positionMs()).toBe(DURATION_MS);
  });

  it('seeks relative to where it already is', () => {
    const playback = new AudioPlayback();
    playback.attach(fakeMedia());

    playback.seekTo(10_000, DURATION_MS);
    playback.seekBy(-1_000, DURATION_MS);

    expect(playback.positionMs()).toBe(9_000);
  });

  it('follows the element as it plays', () => {
    const media = fakeMedia({ currentTime: 12.345 });
    const playback = new AudioPlayback();
    playback.attach(media);

    playback.onTimeUpdate();

    expect(playback.positionMs()).toBe(12_345);
  });

  it('reads the track length from the element once metadata lands', () => {
    const media = fakeMedia({ duration: 61.5 });
    const playback = new AudioPlayback();
    playback.attach(media);

    playback.onLoadedMetadata();

    expect(playback.mediaDurationMs()).toBe(61_500);
  });

  it('reports no duration for a source that has not loaded or does not end', () => {
    const playback = new AudioPlayback();
    playback.attach(fakeMedia({ duration: NaN }));

    playback.onLoadedMetadata();
    expect(playback.mediaDurationMs()).toBeNull();

    playback.attach(fakeMedia({ duration: Infinity }));
    playback.onLoadedMetadata();
    expect(playback.mediaDurationMs()).toBeNull();
  });

  it('counts the media as settled once metadata lands or the source fails', () => {
    const loaded = new AudioPlayback();
    loaded.attach(fakeMedia({ duration: Infinity }));
    expect(loaded.mediaSettled()).toBeFalse();

    loaded.onLoadedMetadata();
    expect(loaded.mediaSettled()).toBeTrue();

    const failed = new AudioPlayback();
    failed.onMediaError();
    expect(failed.mediaSettled()).toBeTrue();
  });

  it('tracks play and pause events from the element', () => {
    const playback = new AudioPlayback();

    playback.onPlay();
    expect(playback.isPlaying()).toBeTrue();

    playback.onPause();
    expect(playback.isPlaying()).toBeFalse();
  });
});

describe('AudioPlayback frame loop and ranges', () => {
  /** A manual frame scheduler: `step()` runs the pending frame. */
  function manualFrames() {
    let pending: (() => void) | null = null;
    let cancelled = 0;
    return {
      scheduler: {
        request: (cb: () => void) => {
          pending = cb;
          return 1;
        },
        cancel: () => {
          pending = null;
          cancelled++;
        },
      },
      step() {
        const cb = pending;
        pending = null;
        cb?.();
      },
      get pending() {
        return pending !== null;
      },
      get cancelled() {
        return cancelled;
      },
    };
  }

  function playing(frames: ReturnType<typeof manualFrames>) {
    const media = fakeMedia();
    const playback = new AudioPlayback(frames.scheduler);
    playback.attach(media);
    return { media, playback };
  }

  it('positionMs follows currentTime each frame while playing', () => {
    const frames = manualFrames();
    const { media, playback } = playing(frames);
    media.paused = false;
    playback.onPlay();

    media.currentTime = 1.234;
    frames.step();
    expect(playback.positionMs()).toBe(1_234);

    media.currentTime = 1.25;
    frames.step();
    expect(playback.positionMs()).toBe(1_250);
  });

  it('playRange pauses at toMs', () => {
    const frames = manualFrames();
    const { media, playback } = playing(frames);

    playback.playRange(1_000, 2_000);
    playback.onPlay();
    expect(media.currentTime).toBe(1);
    expect(playback.rangeActive()).toBeTrue();

    media.currentTime = 2.01;
    frames.step();

    expect(media.paused).toBeTrue();
    expect(playback.positionMs()).toBe(2_000);
    expect(playback.rangeActive()).toBeFalse();
  });

  it('loop seeks back to fromMs', () => {
    const frames = manualFrames();
    const { media, playback } = playing(frames);

    playback.playRange(1_000, 2_000, { loop: true });
    playback.onPlay();
    media.currentTime = 2.05;
    frames.step();

    expect(media.paused).toBeFalse();
    expect(media.currentTime).toBe(1);
    expect(playback.looping()).toBeTrue();
  });

  it('a pause from outside (media keys, the element) ends the range', () => {
    const frames = manualFrames();
    const { media, playback } = playing(frames);
    playback.playRange(1_000, 2_000, { loop: true });
    playback.onPlay();

    media.paused = true;
    playback.onPause();

    expect(playback.rangeActive()).toBeFalse();
    expect(playback.looping()).toBeFalse();
  });

  it('a loop that runs to the end of the media starts over', () => {
    const frames = manualFrames();
    const media = fakeMedia({ duration: 60 }) as ReturnType<typeof fakeMedia> & { ended: boolean };
    const playback = new AudioPlayback(frames.scheduler);
    playback.attach(media);
    playback.onLoadedMetadata();
    playback.playRange(59_000, 60_400, { loop: true });
    playback.onPlay();

    media.currentTime = 60;
    media.paused = true;
    media.ended = true;
    playback.onPause();

    expect(playback.looping()).toBeTrue();
    expect(media.currentTime).toBe(59);
    expect(media.plays).toBe(2);
  });

  it('a range past the media end stops at the media end', () => {
    const frames = manualFrames();
    const media = fakeMedia({ duration: 60 });
    const playback = new AudioPlayback(frames.scheduler);
    playback.attach(media);
    playback.onLoadedMetadata();
    playback.playRange(59_000, 60_400);
    playback.onPlay();

    media.currentTime = 60;
    frames.step();

    expect(playback.rangeActive()).toBeFalse();
    expect(playback.positionMs()).toBe(60_000);
  });

  it('seek outside range cancels it', () => {
    const frames = manualFrames();
    const { playback } = playing(frames);
    playback.playRange(1_000, 2_000, { loop: true });

    playback.seekTo(5_000, DURATION_MS);

    expect(playback.rangeActive()).toBeFalse();
    expect(playback.looping()).toBeFalse();
  });

  it('setRate sets playbackRate and preservesPitch', () => {
    const { media, playback } = playing(manualFrames());

    playback.setRate(0.75);

    expect(media.playbackRate).toBe(0.75);
    expect(media.preservesPitch).toBeTrue();
    expect(playback.rate()).toBe(0.75);
  });

  it('rAF loop stops on pause and destroy', () => {
    const frames = manualFrames();
    const { media, playback } = playing(frames);
    media.paused = false;
    playback.onPlay();
    expect(frames.pending).toBeTrue();

    playback.onPause();
    expect(frames.pending).toBeFalse();

    playback.onPlay();
    playback.dispose();
    expect(frames.pending).toBeFalse();
  });
});
