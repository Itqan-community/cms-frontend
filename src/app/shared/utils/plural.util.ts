/**
 * The translation key for `count` under `base`, by the language's plural category
 * (`base.one`, `base.other`; Arabic also `zero`, `two`, `few`, `many`). Each plural entry in
 * the i18n files is an object with those categories, so "1 ayah" / "2 ayahs" and
 * "آية واحدة" / "آيتين" / "٣ آيات" / "١١ آية" each read right.
 */
export function pluralKey(base: string, count: number, lang: string | null | undefined): string {
  const locale = lang === 'ar' ? 'ar' : 'en';
  return `${base}.${new Intl.PluralRules(locale).select(count)}`;
}
