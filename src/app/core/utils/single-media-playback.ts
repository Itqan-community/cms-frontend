/**
 * Only one audio or video plays at a time, app-wide: starting any player pauses every other one
 * that is playing, whichever component it lives in.
 *
 * `play` does not bubble, so the listener runs in the capture phase on the document.
 * Returns a cleanup that removes the listener.
 */
export function playOneMediaAtATime(doc: Document): () => void {
  const onPlay = (event: Event): void => {
    const started = event.target;
    if (!(started instanceof HTMLMediaElement)) return;
    // A late event for a player paused since (two started at once) must not stop the other one.
    if (started.paused) return;

    doc.querySelectorAll<HTMLMediaElement>('audio, video').forEach((media) => {
      if (media !== started && !media.paused) media.pause();
    });
  };

  doc.addEventListener('play', onPlay, true);
  return () => doc.removeEventListener('play', onPlay, true);
}
