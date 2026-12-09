import { DatePipe } from '@angular/common';
import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { NgIcon } from '@ng-icons/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { forkJoin, finalize } from 'rxjs';
import { resolveApiErrorMessage } from '../../../../../shared/utils/api-error-resolver.util';
import type {
  RecitationPendingChanges,
  RecitationSurahChange,
  RecitationVersion,
  RecitationVersionBump,
} from '../../models/recitation-versions.models';
import { RecitationsService } from '../../services/recitations.service';
import { surahName } from '../../../models/quran-metadata';
import { VersionNumberFieldComponent } from '../../../components/version-number-field/version-number-field.component';

const I18N = 'ADMIN.RECITATIONS.VERSIONS';

/**
 * Numbered versions of one recitation quality (B40): the changes not yet in a version,
 * "Publish version", the history with each version's changes, restore and delete.
 * Live tracks stay what consumers get; a version is a frozen copy they can pin.
 */
@Component({
  selector: 'app-recitation-versions-panel',
  standalone: true,
  imports: [
    DatePipe,
    NgIcon,
    ReactiveFormsModule,
    TranslateModule,
    NzAlertModule,
    NzButtonModule,
    NzFormModule,
    NzInputModule,
    NzModalModule,
    VersionNumberFieldComponent,
    NzTableModule,
    NzTagModule,
    NzToolTipModule,
  ],
  templateUrl: './recitation-versions-panel.component.html',
  styleUrl: './recitation-versions-panel.component.less',
})
export class RecitationVersionsPanelComponent {
  private readonly api = inject(RecitationsService);
  private readonly translate = inject(TranslateService);
  private readonly message = inject(NzMessageService);
  private readonly modal = inject(NzModalService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  recitationSlug = input.required<string>();
  qualitySlug = input.required<string>();
  canUpdate = input<boolean>(false);
  canDelete = input<boolean>(false);
  /** Bumped by the parent after uploads, deletes or timing changes, to refresh the pending list. */
  refreshKey = input<number>(0);

  /** A restore changed the live tracks: the parent reloads them. */
  restored = output<RecitationVersion>();

  readonly i18n = I18N;
  readonly versions = signal<RecitationVersion[]>([]);
  readonly pending = signal<RecitationPendingChanges | null>(null);
  readonly loading = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly saving = signal(false);
  readonly busyVersionId = signal<number | null>(null);
  readonly expanded = signal<Record<number, RecitationSurahChange[] | 'loading'>>({});

  readonly formOpen = signal(false);
  /** null: publishing a new version; else the version whose texts are edited. */
  readonly editing = signal<RecitationVersion | null>(null);
  readonly bump = signal<RecitationVersionBump>('minor');
  readonly form = this.fb.nonNullable.group({
    label_en: [''],
    label_ar: [''],
    summary_en: [''],
    summary_ar: [''],
  });

  readonly hasChanges = computed(() => (this.pending()?.changes.length ?? 0) > 0);
  readonly hasVersions = computed(() => this.versions().length > 0);

  constructor() {
    effect(() => {
      const recitation = this.recitationSlug();
      const quality = this.qualitySlug();
      this.refreshKey();
      if (recitation && quality) this.load();
    });
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.expanded.set({});
    forkJoin({
      versions: this.api.recitationVersionsList(this.recitationSlug(), this.qualitySlug()),
      pending: this.api.recitationVersionsPending(this.recitationSlug(), this.qualitySlug()),
    })
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ versions, pending }) => {
          this.versions.set(versions);
          this.pending.set(pending);
        },
        error: (err: unknown) =>
          this.loadError.set(this.errorText(err, `${I18N}.MESSAGES.LOAD_ERROR`)),
      });
  }

  /** The version's summary (or name) in the UI language, falling back to the other one. */
  text(version: RecitationVersion, field: 'summary' | 'label'): string {
    const ar = version[`${field}_ar`];
    const en = version[`${field}_en`];
    return this.isArabic() ? ar || en : en || ar;
  }

  /** The surah's name in the UI language ("Al-Mulk" / "الملك"). */
  surahName(surahNumber: number): string {
    return surahName(surahNumber, this.isArabic());
  }

  changeLabel(change: RecitationSurahChange): string {
    if (change.change !== 'modified')
      return this.translate.instant(`${I18N}.CHANGE.${change.change.toUpperCase()}`);
    const parts: string[] = [];
    if (change.audio_changed) parts.push(this.translate.instant(`${I18N}.CHANGE.AUDIO`));
    if (change.timings_changed) parts.push(this.translate.instant(`${I18N}.CHANGE.TIMINGS`));
    return parts.join(this.isArabic() ? '، ' : ', ');
  }

  changeColor(change: RecitationSurahChange): string {
    return change.change === 'added' ? 'green' : change.change === 'removed' ? 'red' : 'blue';
  }

  toggleChanges(version: RecitationVersion): void {
    const current = this.expanded();
    if (current[version.id]) {
      const rest = { ...current };
      delete rest[version.id];
      this.expanded.set(rest);
      return;
    }
    this.expanded.set({ ...current, [version.id]: 'loading' });
    this.api
      .recitationVersionChanges(this.recitationSlug(), this.qualitySlug(), version.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (changes) => this.expanded.set({ ...this.expanded(), [version.id]: changes }),
        error: (err: unknown) => {
          const rest = { ...this.expanded() };
          delete rest[version.id];
          this.expanded.set(rest);
          this.message.error(this.errorText(err, `${I18N}.MESSAGES.LOAD_ERROR`));
        },
      });
  }

  changesOf(version: RecitationVersion): RecitationSurahChange[] | 'loading' | undefined {
    return this.expanded()[version.id];
  }

  openPublish(): void {
    this.editing.set(null);
    this.form.reset({ label_en: '', label_ar: '', summary_en: '', summary_ar: '' });
    this.bump.set('minor');
    this.formOpen.set(true);
  }

  openEdit(version: RecitationVersion): void {
    this.editing.set(version);
    this.form.reset({
      label_en: version.label_en,
      label_ar: version.label_ar,
      summary_en: version.summary_en,
      summary_ar: version.summary_ar,
    });
    this.formOpen.set(true);
  }

  closeForm(): void {
    if (!this.saving()) this.formOpen.set(false);
  }

  submitForm(): void {
    const texts = this.form.getRawValue();
    const bump = this.bump();
    const editing = this.editing();
    const request = editing
      ? this.api.recitationVersionUpdate(
          this.recitationSlug(),
          this.qualitySlug(),
          editing.id,
          texts
        )
      : this.api.recitationVersionPublish(this.recitationSlug(), this.qualitySlug(), {
          bump,
          ...texts,
        });
    this.saving.set(true);
    request
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (version) => {
          this.formOpen.set(false);
          this.message.success(
            this.translate.instant(
              editing ? `${I18N}.MESSAGES.UPDATED` : `${I18N}.MESSAGES.PUBLISHED`,
              {
                name: version.name,
              }
            )
          );
          this.load();
        },
        error: (err: unknown) =>
          this.message.error(
            this.errorText(
              err,
              editing ? `${I18N}.MESSAGES.UPDATE_ERROR` : `${I18N}.MESSAGES.PUBLISH_ERROR`
            )
          ),
      });
  }

  confirmRestore(version: RecitationVersion): void {
    this.modal.confirm({
      nzTitle: this.translate.instant(`${I18N}.RESTORE_CONFIRM_TITLE`, { name: version.name }),
      nzContent: this.translate.instant(`${I18N}.RESTORE_CONFIRM_CONTENT`, { name: version.name }),
      nzOkText: this.translate.instant(`${I18N}.RESTORE`),
      nzCancelText: this.translate.instant('ADMIN.COMMON.CANCEL'),
      nzOnOk: () => this.restore(version),
    });
  }

  private restore(version: RecitationVersion): void {
    this.busyVersionId.set(version.id);
    this.api
      .recitationVersionRestore(this.recitationSlug(), this.qualitySlug(), version.id)
      .pipe(
        finalize(() => this.busyVersionId.set(null)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (restored) => {
          this.message.success(
            this.translate.instant(`${I18N}.MESSAGES.RESTORED`, {
              name: version.name,
              new: restored.name,
            })
          );
          this.restored.emit(restored);
          this.load();
        },
        error: (err: unknown) =>
          this.message.error(this.errorText(err, `${I18N}.MESSAGES.RESTORE_ERROR`)),
      });
  }

  confirmDelete(version: RecitationVersion): void {
    this.modal.confirm({
      nzTitle: this.translate.instant(`${I18N}.DELETE_CONFIRM_TITLE`, { name: version.name }),
      nzContent: this.translate.instant(`${I18N}.DELETE_CONFIRM_CONTENT`),
      nzOkText: this.translate.instant(`${I18N}.DELETE`),
      nzOkDanger: true,
      nzCancelText: this.translate.instant('ADMIN.COMMON.CANCEL'),
      nzOnOk: () => this.delete(version),
    });
  }

  private delete(version: RecitationVersion): void {
    this.busyVersionId.set(version.id);
    this.api
      .recitationVersionDelete(this.recitationSlug(), this.qualitySlug(), version.id)
      .pipe(
        finalize(() => this.busyVersionId.set(null)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          this.message.success(
            this.translate.instant(`${I18N}.MESSAGES.DELETED`, { name: version.name })
          );
          this.load();
        },
        error: (err: unknown) =>
          this.message.error(this.errorText(err, `${I18N}.MESSAGES.DELETE_ERROR`)),
      });
  }

  private isArabic(): boolean {
    return (this.translate.currentLang || 'ar') === 'ar';
  }

  private errorText(err: unknown, fallbackKey: string): string {
    return resolveApiErrorMessage(err, { fallbackKey }, this.translate);
  }
}
