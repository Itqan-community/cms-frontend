import type { EditorMarker } from '../models/audio-timestamps.models';
import { MIN_MARKER_GAP_MS, moveMarker } from './timestamp-markers.util';

/**
 * Linked boundaries for the timing review editor. When an ayah's end and the next ayah's
 * start sit this close, they are one "joint": drawn as one handle and moved together, so
 * fixing a boundary never opens a gap or an overlap by accident. A wider gap is a real pause
 * in the recitation and keeps two independent handles.
 */
export const JOINT_MS = 30;

/** The id of the edge that forms a joint with `id`, or null when it stands alone. */
export function jointPartner(markers: readonly EditorMarker[], id: string): string | null {
  const marker = markers.find((m) => m.id === id);
  if (!marker || marker.ayah == null) return null;

  const partnerId =
    marker.kind === 'ayah-end'
      ? `ayah-${marker.ayah + 1}-start`
      : marker.kind === 'ayah-start'
        ? `ayah-${marker.ayah - 1}-end`
        : null;
  const partner = partnerId ? markers.find((m) => m.id === partnerId) : undefined;

  return partner && Math.abs(partner.ms - marker.ms) <= JOINT_MS ? partner.id : null;
}

/**
 * Moves a handle. A joint moves as one, clamped between the start of the earlier ayah and the
 * end of the later one (both edges stop together, never one without the other). `unlink`
 * (Shift-drag) moves only this edge, splitting the joint. `partner` is the joint as decided when
 * the gesture began; without it the joint is read from the current gap.
 */
export function moveHandle(
  markers: readonly EditorMarker[],
  id: string,
  ms: number,
  durationMs: number,
  opts: { unlink: boolean; partner?: string | null }
): EditorMarker[] {
  const partnerId = opts.unlink
    ? null
    : opts.partner !== undefined
      ? opts.partner
      : jointPartner(markers, id);
  if (!partnerId) return moveMarker(markers, id, ms, durationMs);

  const edges = [id, partnerId].map((edgeId) => markers.find((m) => m.id === edgeId)!);
  const end = edges.find((m) => m.kind === 'ayah-end')!;
  const start = edges.find((m) => m.kind === 'ayah-start')!;
  const earlierStart = markers.find((m) => m.id === `ayah-${end.ayah}-start`);
  const laterEnd = markers.find((m) => m.id === `ayah-${start.ayah}-end`);

  const min = earlierStart ? earlierStart.ms + MIN_MARKER_GAP_MS : MIN_MARKER_GAP_MS;
  const max = laterEnd ? laterEnd.ms - MIN_MARKER_GAP_MS : durationMs;
  const clamped = Math.round(Math.min(Math.max(ms, min), Math.max(min, max)));

  return markers.map((m) => (m.id === end.id || m.id === start.id ? { ...m, ms: clamped } : m));
}

/**
 * The handle closest to `ms` (a joint counts once, reported by its ayah-start id — the edge the
 * canvas draws). Used by "move nearest boundary to the playhead".
 */
export function nearestHandle(markers: readonly EditorMarker[], ms: number): string | null {
  let best: EditorMarker | null = null;
  for (const marker of markers) {
    if (marker.kind === 'ayah-end' && jointPartner(markers, marker.id)) continue;
    if (!best || Math.abs(marker.ms - ms) < Math.abs(best.ms - ms)) best = marker;
  }
  return best?.id ?? null;
}

/** The id the canvas draws for `id`: a joint's closing edge is hidden behind the next start. */
export function drawnHandle(markers: readonly EditorMarker[], id: string): string {
  const marker = markers.find((m) => m.id === id);
  if (marker?.kind !== 'ayah-end') return id;
  return jointPartner(markers, id) ?? id;
}

/**
 * The closing edges hidden behind a joint, found in one pass (the canvas recomputes this on
 * every drag frame; asking `jointPartner` per edge would scan the list once per ayah).
 */
export function hiddenJointEnds(markers: readonly EditorMarker[]): Set<string> {
  const byId = new Map(markers.map((m) => [m.id, m]));
  const hidden = new Set<string>();
  for (const marker of markers) {
    if (marker.kind !== 'ayah-end' || marker.ayah == null) continue;
    const next = byId.get(`ayah-${marker.ayah + 1}-start`);
    if (next && Math.abs(next.ms - marker.ms) <= JOINT_MS) hidden.add(marker.id);
  }
  return hidden;
}
