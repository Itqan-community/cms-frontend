import { playOneMediaAtATime } from './single-media-playback';

describe('playOneMediaAtATime', () => {
  let host: HTMLElement;
  let stop: () => void;

  function addMedia(tag: 'audio' | 'video', parent: ParentNode = host): HTMLMediaElement {
    const media = document.createElement(tag);
    parent.appendChild(media);
    return media;
  }

  /** Fakes a started player: `paused` is false and `play` fires, as the browser does. */
  function startPlaying(media: HTMLMediaElement): void {
    Object.defineProperty(media, 'paused', { configurable: true, value: false });
    media.dispatchEvent(new Event('play'));
  }

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    stop = playOneMediaAtATime(document);
  });

  afterEach(() => {
    stop();
    host.remove();
  });

  it('pauses every other playing audio when one starts', () => {
    const first = addMedia('audio');
    const second = addMedia('audio');
    const third = addMedia('audio');
    const pauseFirst = spyOn(first, 'pause');
    const pauseSecond = spyOn(second, 'pause');
    const pauseThird = spyOn(third, 'pause');

    startPlaying(first);
    startPlaying(second);

    expect(pauseFirst).toHaveBeenCalledTimes(1);
    expect(pauseSecond).not.toHaveBeenCalled();
    expect(pauseThird).not.toHaveBeenCalled();
  });

  it('applies across components and to video too', () => {
    const elsewhere = document.createElement('section');
    host.appendChild(elsewhere);
    const audio = addMedia('audio', elsewhere);
    const video = addMedia('video');
    const pauseAudio = spyOn(audio, 'pause');

    startPlaying(audio);
    startPlaying(video);

    expect(pauseAudio).toHaveBeenCalledTimes(1);
  });

  it('leaves already-paused players alone', () => {
    const idle = addMedia('audio');
    const playing = addMedia('audio');
    const pauseIdle = spyOn(idle, 'pause');

    startPlaying(playing);

    expect(pauseIdle).not.toHaveBeenCalled();
  });

  it('ignores a late play event from a player that is already paused again', () => {
    const first = addMedia('audio');
    const second = addMedia('audio');
    const pauseFirst = spyOn(first, 'pause');
    startPlaying(first);
    // `second` started, then got paused before its own `play` event was handled.
    Object.defineProperty(second, 'paused', { configurable: true, value: true });

    second.dispatchEvent(new Event('play'));

    expect(pauseFirst).not.toHaveBeenCalled();
  });

  it('stops enforcing once the returned cleanup runs', () => {
    const first = addMedia('audio');
    const second = addMedia('audio');
    const pauseFirst = spyOn(first, 'pause');

    stop();
    startPlaying(first);
    startPlaying(second);

    expect(pauseFirst).not.toHaveBeenCalled();
  });
});
