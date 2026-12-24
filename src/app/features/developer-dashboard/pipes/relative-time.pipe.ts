import { Pipe, PipeTransform } from '@angular/core';

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 86_400],
  ['month', 30 * 86_400],
  ['week', 7 * 86_400],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
];

/** "2 hours ago" / "in 5 days" in the UI language, with Western digits in Arabic too. */
export function relativeTime(
  value: string | null | undefined,
  lang: string,
  now: Date = new Date()
): string {
  const time = value ? Date.parse(value) : NaN;
  if (Number.isNaN(time)) {
    return '';
  }
  const format = new Intl.RelativeTimeFormat(lang === 'ar' ? 'ar-u-nu-latn' : 'en', {
    numeric: 'auto',
  });
  const seconds = (time - now.getTime()) / 1000;
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) {
      return format.format(Math.round(seconds / size), unit);
    }
  }
  return format.format(0, 'second');
}

/** `{{ iso | relativeTime: lang }}`; pass the language so a switch re-renders the text. */
@Pipe({ name: 'relativeTime', standalone: true })
export class RelativeTimePipe implements PipeTransform {
  transform(value: string | null | undefined, lang: string): string {
    return relativeTime(value, lang);
  }
}
