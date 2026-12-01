import {
  AbstractControl,
  FormControl,
  FormGroup,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { SURAHS_METADATA } from '../../models/quran-metadata';
import { IssueReportContext } from '../models/issues.models';

/** Which location fields an asset takes (mirrors the backend's per-category schemas). */
export type IssueContextKind = 'ayah' | 'word' | 'page' | 'font';

/**
 * The location fields for an asset of `category`, narrowed for text assets to the rows of their
 * `template`, so a report points at the grid row it is about: word-based text adds the word,
 * page-based text takes the asset's own page (its layout's, not the standard numbering).
 */
export function issueContextKind(
  category: string | null | undefined,
  template?: string | null
): IssueContextKind | null {
  switch (category) {
    case 'text':
      if (template === 'page') return 'page';
      if (template === 'word' || template === 'word_group') return 'word';
      return 'ayah';
    case 'recitation':
      return 'ayah';
    case 'mushaf':
      return 'page';
    case 'font':
      return 'font';
    default:
      return null;
  }
}

/** The backend's glyph length limit. */
export const GLYPH_MAX_LENGTH = 32;

export type IssueContextForm = FormGroup<{
  surah: FormControl<number | null>;
  ayah: FormControl<number | null>;
  /** The word's position in the ayah (word-based text; optional: empty = the whole ayah). */
  word: FormControl<number | null>;
  page: FormControl<number | null>;
  glyph: FormControl<string>;
}>;

export function createIssueContextForm(): IssueContextForm {
  return new FormGroup({
    surah: new FormControl<number | null>(null),
    ayah: new FormControl<number | null>(null),
    word: new FormControl<number | null>(null),
    page: new FormControl<number | null>(null),
    glyph: new FormControl<string>('', { nonNullable: true }),
  });
}

/** A font report needs a page, a glyph, or both. */
export function pageOrGlyphValidator(group: AbstractControl): ValidationErrors | null {
  const { page, glyph } = (group as IssueContextForm).getRawValue();
  return page != null || glyph.trim() ? null : { pageOrGlyph: true };
}

/**
 * Make `kind`'s fields required (or, with `required` false, all optional): surah and ayah for
 * recitation / text, plus the word for word-level assets, page for mushaf and page-based text, page or glyph for font. Clears the other kinds' rules,
 * so call it whenever the asset (and so the kind) changes.
 */
export function setIssueContextRequired(
  kind: IssueContextKind | null,
  form: IssueContextForm,
  required = true
): void {
  const { surah, ayah, word, page } = form.controls;
  [surah, ayah, word, page].forEach((control) => control.clearValidators());
  form.clearValidators();
  if (required && (kind === 'ayah' || kind === 'word')) {
    surah.setValidators(Validators.required);
    ayah.setValidators(Validators.required);
  }
  if (required && kind === 'word') word.setValidators(Validators.required);
  if (required && kind === 'page') page.setValidators(Validators.required);
  if (required && kind === 'font') form.setValidators(pageOrGlyphValidator);
  [surah, ayah, word, page].forEach((control) =>
    control.updateValueAndValidity({ emitEvent: false })
  );
  form.updateValueAndValidity({ emitEvent: false });
}

/**
 * Whether a stored `context` fills `kind`'s required fields. An older report may not: e.g. a
 * page-based text asset's report filed as surah + ayah before those assets took a page.
 */
export function issueContextFits(
  kind: IssueContextKind | null,
  context: IssueReportContext | null | undefined
): boolean {
  if (!context) return false;
  switch (kind) {
    case 'ayah':
      return context.surah != null && context.ayah != null;
    // Reports from before the word was required name only the ayah: they no longer fit.
    case 'word':
      return context.surah != null && context.ayah != null && context.word != null;
    case 'page':
      return context.page != null;
    case 'font':
      return context.page != null || !!context.glyph;
    default:
      return true;
  }
}

/** Show every field's error, e.g. after a blocked submit. */
export function markIssueContextTouched(form: IssueContextForm): void {
  Object.values(form.controls).forEach((control) => {
    control.markAsDirty();
    control.markAsTouched();
    control.updateValueAndValidity({ onlySelf: true });
  });
  form.markAsTouched();
  form.updateValueAndValidity();
}

/** The context to send for `kind`: only that kind's filled-in fields; null when none is filled. */
export function issueContextFromForm(
  kind: IssueContextKind | null,
  form: IssueContextForm
): IssueReportContext | null {
  const { surah, ayah, word, page, glyph } = form.getRawValue();
  const context: IssueReportContext = {};
  if ((kind === 'ayah' || kind === 'word') && surah != null) {
    context.surah = surah;
    if (ayah != null) context.ayah = ayah;
    if (kind === 'word' && ayah != null && word != null) context.word = word;
  }
  if ((kind === 'page' || kind === 'font') && page != null) context.page = page;
  if (kind === 'font' && glyph.trim()) context.glyph = glyph.trim();
  return Object.keys(context).length ? context : null;
}

export interface IssueContextTranslator {
  instant(key: string, params?: Record<string, unknown>): string;
  readonly currentLang?: string;
}

/**
 * The context in words — "Al-Baqarah 2:255", "Al-Baqarah 2:255 · Word 3", "Page 12", "Page 3 · Glyph “ب”" — in the UI
 * language; empty when there is none. Same wording as the backend's `context_label`.
 */
export function formatIssueContext(
  context: IssueReportContext | null | undefined,
  translate: IssueContextTranslator
): string {
  if (!context) return '';
  const parts: string[] = [];
  const surah = context.surah != null ? SURAHS_METADATA[context.surah - 1] : undefined;
  if (surah && surah.id === context.surah) {
    const name = translate.currentLang === 'ar' ? surah.name_ar : surah.name_en;
    parts.push(
      context.ayah != null ? `${name} ${surah.id}:${context.ayah}` : `${name} (${surah.id})`
    );
  }
  if (context.word != null) {
    parts.push(translate.instant('ISSUE_CONTEXT.WORD_VALUE', { word: context.word }));
  }
  if (context.page != null) {
    parts.push(translate.instant('ISSUE_CONTEXT.PAGE_VALUE', { page: context.page }));
  }
  if (context.glyph) {
    parts.push(translate.instant('ISSUE_CONTEXT.GLYPH_VALUE', { glyph: context.glyph }));
  }
  return parts.join(' · ');
}
