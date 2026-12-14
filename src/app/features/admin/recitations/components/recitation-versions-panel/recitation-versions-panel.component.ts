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
import { FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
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
  RecitationVersionStatus,
} from '../../models/recitation-versions.models';
import { RecitationsService } from '../../services/recitations.service';
import { surahName } from '../../../models/quran-metadata';
import { VersionNumberFieldComponent } from '../../../components/version-number-field/version-number-field.component';

const I18N = 'ADMIN.RECITATIONS.VERSIONS';

/**
 * Numbered versions of one recitation quality (B40). Uploads and timing edits are a draft;
 * "Create version" freezes the draft, reviewers approve each surah change, and a publisher
 * publishes the version, which is the only thing apps get. Also: restore a version into the
 * draft, edit texts, delete the newest unpublished version.
 */
@Component({
  selector: 'app-recitation-versions-panel',
  standalone: true,
  imports: [
    DatePipe,
    FormsModule,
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
  /** "Review content": approve or comment on a version's surah changes. */
  canReview = input<boolean>(false);
  /** "Publish content": make a version the one apps get. */
  canPublish = input<boolean>(false);
  /** Bumped by the parent after uploads, deletes or timing changes, to refresh the pending list. */
  refreshKey = input<number>(0);
  /** Set for a generated quality: the label of its source quality, whose versions it follows.
   * The panel is then read-only (the backend refuses version actions on it). */
  generatedFrom = input<string | null>(null);

  /** A restore changed the draft tracks: the parent reloads them. */
  restored = output<void>();
  /** A version was published: the parent reloads the qualities (their published version). */
  published = output<RecitationVersion>();
  /** The quality was unpublished: the parent reloads the qualities too. */
  unpublished = output<void>();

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

  /** The version whose surah change is being commented on, and the change. */
  readonly commentTarget = signal<{
    version: RecitationVersion;
    change: RecitationSurahChange;
  } | null>(null);
  readonly commentText = signal('');
  /** The version a rollback publish is asking a reason for. */
  readonly rollbackTarget = signal<RecitationVersion | null>(null);
  readonly rollbackReason = signal('');
  /** The published version an unpublish is asking a reason for. */
  readonly unpublishTarget = signal<RecitationVersion | null>(null);
  readonly unpublishReason = signal('');

  readonly hasChanges = computed(() => (this.pending()?.changes.length ?? 0) > 0);
  /** Only the lower-quality copies changed: a version publishes them, with no surah to review. */
  readonly onlyCopiesChanged = computed(
    () => !this.hasChanges() && !!this.pending()?.copies_changed
  );
  readonly canCreate = computed(() => this.hasChanges() || this.onlyCopiesChanged());
  readonly hasVersions = computed(() => this.versions().length > 0);

  /** The recitation/quality the rows on screen belong to. */
  private scope = '';

  constructor() {
    effect(() => {
      const recitation = this.recitationSlug();
      const quality = this.qualitySlug();
      this.refreshKey();
      const scope = `${recitation}/${quality}`;
      if (scope !== this.scope) {
        // Another quality's rows must never stay on screen (or reach an action) while the new
        // scope loads, nor after its load fails.
        this.scope = scope;
        this.versions.set([]);
        this.pending.set(null);
      }
      if (recitation && quality) this.load();
    });
  }

  /** Bumped by every load: only the newest load may touch the state. */
  private loadSeq = 0;

  load(): void {
    const seq = ++this.loadSeq;
    const current = () => seq === this.loadSeq;
    this.loading.set(true);
    this.loadError.set(null);
    this.expanded.set({});
    forkJoin({
      versions: this.api.recitationVersionsList(this.recitationSlug(), this.qualitySlug()),
      pending: this.api.recitationVersionsPending(this.recitationSlug(), this.qualitySlug()),
    })
      .pipe(
        finalize(() => {
          if (current()) this.loading.set(false);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ versions, pending }) => {
          if (!current()) return;
          this.versions.set(versions);
          this.pending.set(pending);
        },
        error: (err: unknown) => {
          if (current()) this.loadError.set(this.errorText(err, `${I18N}.MESSAGES.LOAD_ERROR`));
        },
      });
  }

  /** Refresh the version rows only (status and approval counts), keeping expanded changes. */
  private reloadVersions(): void {
    const seq = this.loadSeq;
    this.api
      .recitationVersionsList(this.recitationSlug(), this.qualitySlug())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (versions) => {
          if (seq === this.loadSeq) this.versions.set(versions);
        },
      });
  }

  statusColor(status: RecitationVersionStatus): string {
    switch (status) {
      case 'published':
        return 'green';
      case 'approved':
        return 'blue';
      case 'awaiting_review':
        return 'gold';
      default:
        return 'default';
    }
  }

  statusLabel(version: RecitationVersion): string {
    return this.translate.instant(`${I18N}.STATUS.${version.status.toUpperCase()}`, {
      approved: version.approved_count,
      total: version.changes_count,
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

  /** Per version, the token of its current expansion request; a collapse bumps it. */
  private readonly expandTokens = new Map<number, number>();

  private nextExpandToken(versionId: number): number {
    const token = (this.expandTokens.get(versionId) ?? 0) + 1;
    this.expandTokens.set(versionId, token);
    return token;
  }

  toggleChanges(version: RecitationVersion): void {
    const current = this.expanded();
    if (current[version.id]) {
      // Invalidate an in-flight request, so its answer can't reopen the row.
      this.nextExpandToken(version.id);
      const rest = { ...current };
      delete rest[version.id];
      this.expanded.set(rest);
      return;
    }
    const token = this.nextExpandToken(version.id);
    const isCurrent = () => this.expandTokens.get(version.id) === token;
    this.expanded.set({ ...current, [version.id]: 'loading' });
    this.api
      .recitationVersionChanges(this.recitationSlug(), this.qualitySlug(), version.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (changes) => {
          if (isCurrent()) this.expanded.set({ ...this.expanded(), [version.id]: changes });
        },
        error: (err: unknown) => {
          if (!isCurrent()) return;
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

  openCreate(): void {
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
      : this.api.recitationVersionCreate(this.recitationSlug(), this.qualitySlug(), {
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
              editing ? `${I18N}.MESSAGES.UPDATED` : `${I18N}.MESSAGES.CREATED`,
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
              editing ? `${I18N}.MESSAGES.UPDATE_ERROR` : `${I18N}.MESSAGES.CREATE_ERROR`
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
        next: (pending) => {
          this.message.success(
            this.translate.instant(`${I18N}.MESSAGES.RESTORED`, { name: version.name })
          );
          this.pending.set(pending);
          this.restored.emit();
          this.load();
        },
        error: (err: unknown) =>
          this.message.error(this.errorText(err, `${I18N}.MESSAGES.RESTORE_ERROR`)),
      });
  }

  // --- review ---

  /** A recorded change of a version (the draft's pending changes have none). */
  hasChangeId(change: RecitationSurahChange): boolean {
    return typeof change.change_id === 'number';
  }

  approveChange(version: RecitationVersion, change: RecitationSurahChange): void {
    if (change.change_id == null) return;
    this.review(version, change, { state: 'approved', comment: '' });
  }

  openComment(version: RecitationVersion, change: RecitationSurahChange): void {
    this.commentText.set(change.review_state === 'commented' ? (change.comment ?? '') : '');
    this.commentTarget.set({ version, change });
  }

  closeComment(): void {
    if (!this.saving()) this.commentTarget.set(null);
  }

  submitComment(): void {
    const target = this.commentTarget();
    const comment = this.commentText().trim();
    if (!target || !comment) return;
    this.review(target.version, target.change, { state: 'commented', comment }, () =>
      this.commentTarget.set(null)
    );
  }

  private review(
    version: RecitationVersion,
    change: RecitationSurahChange,
    body: { state: 'approved' | 'commented'; comment: string },
    done?: () => void
  ): void {
    if (change.change_id == null) return;
    this.saving.set(true);
    this.api
      .recitationVersionReviewChange(
        this.recitationSlug(),
        this.qualitySlug(),
        version.id,
        change.change_id,
        body
      )
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (updated) => {
          this.replaceChange(version.id, updated);
          done?.();
          this.reloadVersions();
        },
        error: (err: unknown) =>
          this.message.error(this.errorText(err, `${I18N}.MESSAGES.REVIEW_ERROR`)),
      });
  }

  approveAll(version: RecitationVersion): void {
    this.busyVersionId.set(version.id);
    this.api
      .recitationVersionApproveChanges(this.recitationSlug(), this.qualitySlug(), version.id)
      .pipe(
        finalize(() => this.busyVersionId.set(null)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ approved }) => {
          this.message.success(
            this.translate.instant(`${I18N}.MESSAGES.APPROVED_ALL`, { count: approved })
          );
          this.reloadChanges(version);
          this.reloadVersions();
        },
        error: (err: unknown) =>
          this.message.error(this.errorText(err, `${I18N}.MESSAGES.REVIEW_ERROR`)),
      });
  }

  private replaceChange(versionId: number, updated: RecitationSurahChange): void {
    const changes = this.expanded()[versionId];
    if (!Array.isArray(changes)) return;
    this.expanded.set({
      ...this.expanded(),
      [versionId]: changes.map((c) => (c.change_id === updated.change_id ? updated : c)),
    });
  }

  private reloadChanges(version: RecitationVersion): void {
    if (!this.expanded()[version.id]) return;
    // Same ownership as toggleChanges: a collapse meanwhile invalidates this answer.
    const token = this.nextExpandToken(version.id);
    this.api
      .recitationVersionChanges(this.recitationSlug(), this.qualitySlug(), version.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (changes) => {
          if (this.expandTokens.get(version.id) === token && this.expanded()[version.id]) {
            this.expanded.set({ ...this.expanded(), [version.id]: changes });
          }
        },
      });
  }

  // --- publish ---

  /** Fully approved, or published before (a rollback, or a republish after an unpublish), and
   * not the version apps already get. */
  canPublishVersion(version: RecitationVersion): boolean {
    return (
      this.canPublish() &&
      !version.is_published &&
      (version.status === 'approved' || version.status === 'previously_published')
    );
  }

  confirmPublish(version: RecitationVersion): void {
    if (version.publishing_rolls_back) {
      this.rollbackReason.set('');
      this.rollbackTarget.set(version);
      return;
    }
    this.modal.confirm({
      nzTitle: this.translate.instant(`${I18N}.PUBLISH_CONFIRM_TITLE`, { name: version.name }),
      nzContent: this.translate.instant(`${I18N}.PUBLISH_CONFIRM_CONTENT`),
      nzOkText: this.translate.instant(`${I18N}.PUBLISH`),
      nzCancelText: this.translate.instant('ADMIN.COMMON.CANCEL'),
      nzOnOk: () => this.publish(version),
    });
  }

  closeRollback(): void {
    if (!this.saving()) this.rollbackTarget.set(null);
  }

  submitRollback(): void {
    const version = this.rollbackTarget();
    const reason = this.rollbackReason().trim();
    if (!version || !reason) return;
    this.publish(version, reason, () => this.rollbackTarget.set(null));
  }

  private publish(version: RecitationVersion, reason?: string, done?: () => void): void {
    this.busyVersionId.set(version.id);
    this.saving.set(true);
    this.api
      .recitationVersionPublish(
        this.recitationSlug(),
        this.qualitySlug(),
        version.id,
        reason ? { reason } : {}
      )
      .pipe(
        finalize(() => {
          this.busyVersionId.set(null);
          this.saving.set(false);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (published) => {
          done?.();
          this.message.success(
            this.translate.instant(`${I18N}.MESSAGES.PUBLISHED`, { name: published.name })
          );
          this.published.emit(published);
          this.load();
        },
        error: (err: unknown) =>
          this.message.error(this.errorText(err, `${I18N}.MESSAGES.PUBLISH_ERROR`)),
      });
  }

  // --- unpublish ---

  /** The version apps get now, which a publisher can stop serving. */
  canUnpublishVersion(version: RecitationVersion): boolean {
    return this.canPublish() && version.is_published;
  }

  openUnpublish(version: RecitationVersion): void {
    this.unpublishReason.set('');
    this.unpublishTarget.set(version);
  }

  closeUnpublish(): void {
    if (!this.saving()) this.unpublishTarget.set(null);
  }

  submitUnpublish(): void {
    const version = this.unpublishTarget();
    const reason = this.unpublishReason().trim();
    if (!version || !reason) return;
    this.busyVersionId.set(version.id);
    this.saving.set(true);
    this.api
      .recitationQualityUnpublish(this.recitationSlug(), this.qualitySlug(), { reason })
      .pipe(
        finalize(() => {
          this.busyVersionId.set(null);
          this.saving.set(false);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          this.unpublishTarget.set(null);
          this.message.success(
            this.translate.instant(`${I18N}.MESSAGES.UNPUBLISHED`, { name: version.name })
          );
          this.unpublished.emit();
          this.load();
        },
        error: (err: unknown) =>
          this.message.error(this.errorText(err, `${I18N}.MESSAGES.UNPUBLISH_ERROR`)),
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
