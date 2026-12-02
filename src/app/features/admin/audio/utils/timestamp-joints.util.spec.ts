import type { EditorMarker, TrackTimestamps } from '../models/audio-timestamps.models';
import {
  JOINT_MS,
  hiddenJointEnds,
  jointPartner,
  moveHandle,
  nearestHandle,
} from './timestamp-joints.util';
import { MIN_MARKER_GAP_MS, buildMarkers } from './timestamp-markers.util';

const DURATION_MS = 60_000;

function markersFor(ayahs: TrackTimestamps['ayahs']): EditorMarker[] {
  return buildMarkers({ track_id: 1, surah_number: 2, surah: null, ayahs });
}

/** Ayah 1 and 2 touch (gap 20 ms); ayah 2 and 3 have a real 1 s pause. */
const JOINED = markersFor([
  { ayah: 1, start_ms: 0, end_ms: 9_990 },
  { ayah: 2, start_ms: 10_010, end_ms: 19_000 },
  { ayah: 3, start_ms: 20_000, end_ms: 29_000 },
]);

const msOf = (markers: EditorMarker[], id: string) => markers.find((m) => m.id === id)?.ms;

describe('jointPartner', () => {
  it('pairs end N with start N+1 within 30 ms', () => {
    expect(jointPartner(JOINED, 'ayah-1-end')).toBe('ayah-2-start');
    expect(jointPartner(JOINED, 'ayah-2-start')).toBe('ayah-1-end');
  });

  it('returns null at 31 ms', () => {
    const markers = markersFor([
      { ayah: 1, start_ms: 0, end_ms: 10_000 },
      { ayah: 2, start_ms: 10_000 + JOINT_MS + 1, end_ms: 19_000 },
    ]);

    expect(jointPartner(markers, 'ayah-1-end')).toBeNull();
  });

  it('never pairs a start with the same ayah end or a pause', () => {
    expect(jointPartner(JOINED, 'ayah-2-end')).toBeNull();
    expect(jointPartner(JOINED, 'ayah-1-start')).toBeNull();
  });
});

describe('moveHandle', () => {
  it('moveJoint moves both edges to the same ms', () => {
    const moved = moveHandle(JOINED, 'ayah-1-end', 11_000, DURATION_MS, { unlink: false });

    expect(msOf(moved, 'ayah-1-end')).toBe(11_000);
    expect(msOf(moved, 'ayah-2-start')).toBe(11_000);
  });

  it('moveJoint stops both edges at the outer limit', () => {
    const later = moveHandle(JOINED, 'ayah-2-start', 25_000, DURATION_MS, { unlink: false });
    expect(msOf(later, 'ayah-1-end')).toBe(19_000 - MIN_MARKER_GAP_MS);
    expect(msOf(later, 'ayah-2-start')).toBe(19_000 - MIN_MARKER_GAP_MS);

    const earlier = moveHandle(JOINED, 'ayah-1-end', -500, DURATION_MS, { unlink: false });
    expect(msOf(earlier, 'ayah-1-end')).toBe(MIN_MARKER_GAP_MS);
    expect(msOf(earlier, 'ayah-2-start')).toBe(MIN_MARKER_GAP_MS);
  });

  it('unlink moves one edge only', () => {
    const moved = moveHandle(JOINED, 'ayah-1-end', 9_000, DURATION_MS, { unlink: true });

    expect(msOf(moved, 'ayah-1-end')).toBe(9_000);
    expect(msOf(moved, 'ayah-2-start')).toBe(10_010);
  });

  it('a partner decided by the caller wins over the current gap', () => {
    // The gesture began on a lone edge: it stays lone even though the gap is now 20 ms.
    const lone = moveHandle(JOINED, 'ayah-1-end', 9_500, DURATION_MS, {
      unlink: false,
      partner: null,
    });
    expect(msOf(lone, 'ayah-2-start')).toBe(10_010);
  });

  it('moves a lone edge within its neighbours like moveMarker', () => {
    const moved = moveHandle(JOINED, 'ayah-3-start', 18_000, DURATION_MS, { unlink: false });

    expect(msOf(moved, 'ayah-3-start')).toBe(19_000 + MIN_MARKER_GAP_MS);
  });
});

describe('nearestHandle', () => {
  it('nearestHandle counts a joint once, by the edge the canvas draws', () => {
    expect(nearestHandle(JOINED, 10_005)).toBe('ayah-2-start');
  });

  it('returns the closest lone edge', () => {
    expect(nearestHandle(JOINED, 19_400)).toBe('ayah-2-end');
    expect(nearestHandle(JOINED, 19_600)).toBe('ayah-3-start');
  });

  it('returns null without markers', () => {
    expect(nearestHandle([], 1_000)).toBeNull();
  });
});

describe('a joint rule', () => {
  // Unit 1 and 2 touch, but the rule says unit 1 may not join the next (another ayah's word).
  const apart = (endUnit: number) => endUnit !== 1;

  it('keeps forbidden neighbours as two handles', () => {
    expect(jointPartner(JOINED, 'ayah-1-end', apart)).toBeNull();
    expect(hiddenJointEnds(JOINED, apart).size).toBe(0);
    expect(nearestHandle(JOINED, 9_995, apart)).toBe('ayah-1-end');
  });
});

describe('hiddenJointEnds', () => {
  it('lists the closing edge of every joint, and nothing else', () => {
    expect([...hiddenJointEnds(JOINED)]).toEqual(['ayah-1-end']);
  });

  it('agrees with jointPartner on every edge', () => {
    const hidden = hiddenJointEnds(JOINED);
    for (const m of JOINED) {
      expect(hidden.has(m.id)).toBe(m.kind === 'ayah-end' && jointPartner(JOINED, m.id) !== null);
    }
  });
});
