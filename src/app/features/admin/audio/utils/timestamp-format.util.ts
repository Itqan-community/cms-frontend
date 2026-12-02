/**
 * Display formatting for timestamp values.
 *
 * The editor always shows milliseconds, because milliseconds are what is being edited —
 * a boundary reading `00:03:21` would hide the very digits an admin came here to change.
 */

const EM_DASH = '—';

/** `hh:mm:ss.mmm`, or an em dash when there is no value to show. */
export function formatTimestamp(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return EM_DASH;

  const safe = Math.max(0, Math.round(ms));
  const hours = Math.floor(safe / 3_600_000);
  const minutes = Math.floor(safe / 60_000) % 60;
  const seconds = Math.floor(safe / 1_000) % 60;
  const millis = safe % 1_000;

  return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)}.${pad(millis, 3)}`;
}

/** Signed millisecond offset, e.g. `+120 ms` — how far a marker has moved since loading. */
export function formatDrift(ms: number): string {
  return `${withSign(ms)} ms`;
}

/** Signed step for a nudge control, e.g. `-100`. */
export function formatNudgeStep(ms: number): string {
  return withSign(ms);
}

function withSign(ms: number): string {
  return ms > 0 ? `+${ms}` : String(ms);
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

/** Ruler tick text: `m:ss`, or `m:ss.s` when ticks are under a second apart. */
export function formatRulerLabel(ms: number, stepMs: number): string {
  const safe = Math.max(0, Math.round(ms));
  const minutes = Math.floor(safe / 60_000);
  const seconds = Math.floor(safe / 1_000) % 60;
  const base = `${minutes}:${pad(seconds, 2)}`;
  return stepMs < 1_000 ? `${base}.${Math.floor((safe % 1_000) / 100)}` : base;
}

const ARABIC_INDIC_DIGITS = /[٠-٩]/g;

/**
 * A typed time back to milliseconds: `hh:mm:ss.mmm`, `mm:ss.mmm` or plain seconds (`79.8`).
 * Accepts `,` or `٫` as the decimal mark and Arabic-Indic digits. Null when it is not a time.
 */
export function parseTimestamp(text: string): number | null {
  const value = text
    .trim()
    .replace(ARABIC_INDIC_DIGITS, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[,٫]/g, '.');
  if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(value)) return null;

  const parts = value.split(':');
  const seconds = Number(parts.pop());
  const minutes = parts.length ? Number(parts.pop()) : 0;
  const hours = parts.length ? Number(parts.pop()) : 0;
  if ((hours || minutes) && seconds >= 60) return null;
  if (hours && minutes >= 60) return null;
  return Math.round(((hours * 60 + minutes) * 60 + seconds) * 1_000);
}
