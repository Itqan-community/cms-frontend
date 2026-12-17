/**
 * Our ayah text and the printed mushaf number an ayah's words alike except where one written
 * word of ours is two of the mushaf's (مَالِيَ is مَا + لِىَ in An-Naml 20 and Ya-Sin 22). Words are
 * matched by their letters, ignoring diacritics and marks, as the backend places timings.
 */

const FOLD: Record<string, string> = { ٱ: 'ا', أ: 'ا', إ: 'ا', آ: 'ا', ى: 'ي', ة: 'ه' };

/** A word's letters, without diacritics or marks, in one spelling. */
export function letters(text: string): string {
  return Array.from(text.normalize('NFC'))
    .filter((c) => /\p{Lo}/u.test(c))
    .map((c) => FOLD[c] ?? c)
    .join('');
}

/**
 * Our 1-based word position for each of the mushaf's word numbers of one ayah, given both
 * spellings in order. Falls back to the same number when the letters disagree, rather than
 * guessing.
 */
export function mushafToOurs(ours: string[], mushaf: string[]): number[] {
  const map: number[] = [];
  let j = 0;
  for (let i = 0; i < ours.length && j < mushaf.length; i++) {
    const target = letters(ours[i]);
    let joined = '';
    const start = j;
    while (j < mushaf.length && joined.length < target.length) {
      joined += letters(mushaf[j]);
      map[j++] = i + 1;
    }
    if (joined !== target) {
      j = start;
      break;
    }
  }
  if (j !== mushaf.length) return mushaf.map((_, k) => k + 1);
  return map;
}
