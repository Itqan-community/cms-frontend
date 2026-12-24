import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  ElementRef,
  HostListener,
  OnInit,
  DestroyRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { type Observable, type Subscription, finalize, firstValueFrom, of, switchMap } from 'rxjs';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzDropDownModule } from 'ng-zorro-antd/dropdown';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import { AdminTitleCountComponent } from '../../../components/admin-title-count/admin-title-count.component';
import { AdminTablePaginationComponent } from '../../../components/admin-table-pagination/admin-table-pagination.component';
import { NzProgressModule } from 'ng-zorro-antd/progress';
import { NzRadioModule } from 'ng-zorro-antd/radio';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { environment } from '../../../../../../environments/environment';
import { LicensesColors } from '../../../../../core/enums/licenses.enum';
import { GoogleAnalyticsService } from '../../../../../core/services/google-analytics.service';
import { resolveApiErrorMessage } from '../../../../../shared/utils/api-error-resolver.util';
import {
  RecitationQualityBitrate,
  type RecitationQualityGenerateLowerOut,
  type RecitationQualityOut,
  type RecitationQualityVariant,
} from '../../models/recitation-qualities.models';
import {
  DEFAULT_GENERATED_BITRATES_KBPS,
  GENERATED_BITRATE_CHOICES_KBPS,
  type RecitationSurahTrackListItem,
  type RecitationTrackUploadRowState,
  type RecitationTrackValidateFileStatus,
  type RecitationTrackValidateUploadOut,
} from '../../models/recitation-tracks.models';
import type { RecitationTimingUploadOut } from '../../models/recitation-timings.models';
import {
  MaddLevel,
  MeemBehavior,
  RecitationDetails,
  type TimingCoverage,
} from '../../models/recitations.models';
import {
  RECITATION_TRACKS_CONCURRENCY_OPTIONS,
  RecitationTracksUploadOrchestratorService,
  type RecitationTrackGenerationOptions,
} from '../../services/recitation-tracks-upload.orchestrator';
import { PORTAL_PERMISSIONS } from '../../../constants/portal-permission.constants';
import { AdminAuthService } from '../../../services/admin-auth.service';
import { RecitationsService } from '../../services/recitations.service';
import {
  QUALITY_BITRATE_ORDER,
  canEditQualityVariant,
  qualityDisplayName,
  qualityVariantKey,
  formatQualityVariantNames,
  isQualityVisible,
  parseQualityVariant,
  takenQualityVariantKeys,
} from '../../utils/recitation-quality.util';
import {
  buildTimingUploadExtraMessage,
  buildTimingUploadSuccessDescription,
} from '../../utils/timing-upload-result.format';
import { QualitySwitcherComponent } from '../quality-switcher/quality-switcher.component';
import { TimingCoverageTagComponent } from '../timing-coverage-tag/timing-coverage-tag.component';
import { TimingReviewTagComponent } from '../timing-review-tag/timing-review-tag.component';
import {
  TimingLevelBadgeComponent,
  type TimingLevel,
} from '../../../../../shared/components/timing-level-badge/timing-level-badge.component';
import { AssetDetailTabsComponent } from '../../../components/asset-detail-tabs/asset-detail-tabs.component';
import { AssetChannelTagsComponent } from '../../../components/asset-channels/asset-channels.component';
import { RecitationVersionsPanelComponent } from '../recitation-versions-panel/recitation-versions-panel.component';

const TRACKS_PAGE_SIZE = 10;
/** A quality holds at most one track per surah, so one page of this size lists all of them. */
const SURAH_COUNT = 114;
const MAX_MP3_FILES = 114;

/** How often the tracks list refreshes while lower-bitrate copies are being made. */
const GENERATION_POLL_MS = 8000;
/** Failed refreshes in a row after which the poll stops until the next successful load. */
const GENERATION_POLL_MAX_FAILURES = 5;

function sortedBitrates(bitrates: readonly number[]): number[] {
  return [...new Set(bitrates)].sort((a, b) => b - a);
}

/** The bitrates the recitation stores for its copies, highest first (the default when unset). */
function storedGenerationBitrates(rec: RecitationDetails): number[] {
  return sortedBitrates(
    rec.generated_bitrates_kbps?.length
      ? rec.generated_bitrates_kbps
      : DEFAULT_GENERATED_BITRATES_KBPS
  );
}

/** A failed blob request carries its JSON error body as a Blob: parse it so its message shows. */
async function blobErrorAsJson(err: unknown): Promise<unknown> {
  if (!(err instanceof HttpErrorResponse) || !(err.error instanceof Blob)) return err;
  try {
    const body: unknown = JSON.parse(await err.error.text());
    return new HttpErrorResponse({
      error: body,
      status: err.status,
      statusText: err.statusText,
      url: err.url ?? undefined,
    });
  } catch {
    return err;
  }
}

@Component({
  selector: 'app-recitation-detail',
  standalone: true,
  imports: [
    AssetChannelTagsComponent,
    RecitationVersionsPanelComponent,
    AssetDetailTabsComponent,
    DatePipe,
    RouterLink,
    NzModalModule,
    NzButtonModule,
    NgIcon,
    NzSkeletonModule,
    NzTagModule,
    TranslateModule,
    NzTableModule,
    AdminTitleCountComponent,
    AdminTablePaginationComponent,
    NzProgressModule,
    NzAlertModule,
    NzFormModule,
    NzSelectModule,
    NzToolTipModule,
    NzRadioModule,
    NzCheckboxModule,
    NzDropDownModule,
    FormsModule,
    ReactiveFormsModule,
    QualitySwitcherComponent,
    TimingCoverageTagComponent,
    TimingReviewTagComponent,
    TimingLevelBadgeComponent,
  ],
  templateUrl: './recitation-detail.component.html',
  styleUrl: './recitation-detail.component.less',
})
export class RecitationDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly recitationsService = inject(RecitationsService);
  private readonly uploadOrchestrator = inject(RecitationTracksUploadOrchestratorService);
  private readonly modal = inject(NzModalService);
  private readonly message = inject(NzMessageService);
  private readonly translate = inject(TranslateService);
  private readonly adminAuth = inject(AdminAuthService);
  private readonly ga = inject(GoogleAnalyticsService);
  private readonly fb = inject(FormBuilder);

  readonly uploadConcurrencyOptions = RECITATION_TRACKS_CONCURRENCY_OPTIONS;
  readonly uploadConcurrency = this.uploadOrchestrator.fileConcurrency;

  readonly canUpdateRecitation = computed(() =>
    this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_UPDATE_RECITATION)
  );

  readonly canDeleteRecitation = computed(() =>
    this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_DELETE_RECITATION)
  );

  readonly canReviewContent = computed(() =>
    this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_REVIEW_CONTENT)
  );

  readonly canPublishContent = computed(() =>
    this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_PUBLISH_CONTENT)
  );

  /** The selected quality has no published version: apps get nothing from it (B40). */
  readonly selectedQualityUnpublished = computed(
    () => this.selectedQuality()?.published_version === null
  );

  readonly canCreateQuality = computed(() =>
    this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_CREATE_RECITATION)
  );

  readonly canToggleQualityVisibility = computed(
    () => environment.recitationQualityVisibility && this.canUpdateRecitation()
  );

  readonly canSetDefaultQuality = computed(() => this.canUpdateRecitation());

  readonly canUploadTiming = computed(() =>
    this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_UPLOAD_TIMING)
  );

  readonly canViewOnGallery = computed(() => {
    const rec = this.recitation();
    return !!rec?.id && rec.in_gallery;
  });

  readonly canViewReciter = computed(() => {
    const rec = this.recitation();
    return !!rec?.reciter?.slug;
  });

  readonly recitation = signal<RecitationDetails | null>(null);
  readonly loading = signal(true);
  readonly licensesColors = LicensesColors;
  readonly maddLevel = MaddLevel;
  readonly meemBehavior = MeemBehavior;

  readonly qualities = signal<RecitationQualityOut[]>([]);
  readonly selectedQualitySlug = signal<string | null>(null);
  /** Bumped whenever the tracks are reloaded, so the versions panel refreshes its pending changes. */
  readonly versionsRefreshKey = signal(0);
  readonly qualityFormModalVisible = signal(false);
  readonly qualityFormMode = signal<'create' | 'rename'>('create');
  readonly qualityFormSubmitting = signal(false);
  readonly qualityFormTarget = signal<RecitationQualityOut | null>(null);
  /** The timing level whose zip is being downloaded, if any. */
  readonly timingsExportLevel = signal<TimingLevel | null>(null);

  readonly selectedQuality = computed(() => {
    const slug = this.selectedQualitySlug();
    return this.qualities().find((f) => f.slug === slug) ?? null;
  });

  /** Timing coverage of the selected quality; null until the qualities API returns it. */
  readonly selectedQualityTimingCoverage = computed<TimingCoverage | null>(() => {
    const quality = this.selectedQuality();
    if (!quality?.timing_status) return null;
    return {
      timing_status: quality.timing_status,
      timed_ayahs_count: quality.timed_ayahs_count ?? 0,
      ayahs_count: quality.ayahs_count ?? 0,
    };
  });

  /** Delete is offered only when the selected quality has at least one timed ayah. */
  readonly canDeleteTimings = computed(
    () =>
      this.canUploadTiming() &&
      !this.selectedQuality()?.generated_from_id &&
      (this.selectedQualityTimingCoverage()?.timed_ayahs_count ?? 0) > 0
  );

  /** Levels the selected quality's timings can be downloaded at (those it holds). */
  readonly timingExportLevels = computed<TimingLevel[]>(
    () => this.selectedQuality()?.timing_levels ?? []
  );

  readonly qualityForm = this.fb.group({
    quality: this.fb.control<RecitationQualityBitrate | null>(null, {
      validators: [Validators.required],
    }),
    hasFx: this.fb.nonNullable.control(false),
  });

  /** Mirrors `qualityForm` so the picker's derived state can be computed. */
  private readonly qualityFormValue = signal<Partial<RecitationQualityVariant>>({});

  /** Variants already on this recitation, ignoring the quality currently being edited. */
  private readonly takenVariantKeys = computed(() =>
    takenQualityVariantKeys(this.qualities(), this.qualityFormTarget()?.slug)
  );

  readonly qualityOptions = computed(() => {
    const taken = this.takenVariantKeys();
    return QUALITY_BITRATE_ORDER.map((quality) => ({
      quality,
      labelKey:
        quality === RecitationQualityBitrate.ORIGINAL
          ? 'ADMIN.RECITATIONS.QUALITIES.MODAL.QUALITY_ORIGINAL'
          : 'ADMIN.RECITATIONS.QUALITIES.MODAL.QUALITY_KBPS',
      labelParams: { kbps: parseInt(quality, 10) },
      // Greyed out only when neither the plain nor the effects quality is still available.
      fullyTaken:
        taken.has(qualityVariantKey({ quality, hasFx: false })) &&
        taken.has(qualityVariantKey({ quality, hasFx: true })),
    }));
  });

  readonly effectsOptions = computed(() => {
    const quality = this.qualityFormValue().quality;
    const taken = this.takenVariantKeys();
    return [false, true].map((hasFx) => ({
      hasFx,
      label: hasFx
        ? 'ADMIN.RECITATIONS.QUALITIES.MODAL.EFFECTS_ON'
        : 'ADMIN.RECITATIONS.QUALITIES.MODAL.EFFECTS_OFF',
      taken: !!quality && taken.has(qualityVariantKey({ quality, hasFx })),
    }));
  });

  /** The exact bilingual name the chosen variant will be saved under. */
  readonly qualityNamePreview = computed(() => {
    const variant = this.selectedVariant();
    return variant ? formatQualityVariantNames(variant) : null;
  });

  readonly selectedVariantTaken = computed(() => {
    const variant = this.selectedVariant();
    return !!variant && this.takenVariantKeys().has(qualityVariantKey(variant));
  });

  private readonly selectedVariant = computed<RecitationQualityVariant | null>(() => {
    const { quality, hasFx } = this.qualityFormValue();
    return quality ? { quality, hasFx: !!hasFx } : null;
  });

  /** Bitrates a copy of the selected quality can be made at: only below its uploaded audio's. */
  readonly generatedBitrateChoices = computed<number[]>(() => {
    const source = this.selectedQuality()?.source_bitrate_kbps;
    return GENERATED_BITRATE_CHOICES_KBPS.filter((kbps) => !source || kbps < source);
  });
  /** The selected quality holds server-made copies: uploads and timing edits go to its source. */
  readonly selectedQualityIsGenerated = computed(() => !!this.selectedQuality()?.generated_from_id);
  readonly selectedQualitySource = computed(() => {
    const sourceId = this.selectedQuality()?.generated_from_id;
    return sourceId ? (this.qualities().find((q) => q.id === sourceId) ?? null) : null;
  });
  /** Bitrates new uploads get copies at, when the recitation makes them automatically. */
  readonly autoGeneratedBitrates = computed<number[]>(() => {
    const rec = this.recitation();
    return rec?.generate_lower_qualities ? storedGenerationBitrates(rec) : [];
  });
  readonly retryingGenerationTrackIds = signal<ReadonlySet<number>>(new Set());

  /**
   * "Generate lower qualities": copies of the tracks already uploaded to the selected quality,
   * and whether new uploads get them automatically (the recitation's stored default).
   */
  readonly generateExistingVisible = signal(false);
  readonly generateExistingBitrates = signal<number[]>([]);
  readonly generateAuto = signal(false);
  /** Dry-run counts for the confirmation; null while counting or when no bitrate is picked. */
  readonly generateExistingPreview = signal<RecitationQualityGenerateLowerOut | null>(null);
  readonly generateExistingPreviewLoading = signal(false);
  readonly generateExistingSubmitting = signal(false);
  readonly canGenerateExisting = computed(() => {
    const quality = this.selectedQuality();
    return this.canUpdateRecitation() && !!quality && !quality.generated_from_id;
  });
  /**
   * The automatic bitrates to store from the dialog: those picked, plus stored ones this quality
   * can't offer (at or above its audio), so a quality with low-bitrate uploads doesn't drop them.
   */
  readonly generateAutoBitrates = computed<number[]>(() => {
    const rec = this.recitation();
    return rec ? this.autoBitratesFor(rec) : sortedBitrates(this.generateExistingBitrates());
  });
  /** The automatic choice in the dialog differs from what the recitation stores. */
  readonly generateAutoChanged = computed(() => {
    const rec = this.recitation();
    if (!rec) return false;
    if (!!rec.generate_lower_qualities !== this.generateAuto()) return true;
    return (
      this.generateAuto() &&
      storedGenerationBitrates(rec).join() !== this.generateAutoBitrates().join()
    );
  });
  readonly generateExistingQueued = computed(() => this.generateExistingPreview()?.queued ?? 0);
  readonly canConfirmGenerateExisting = computed(
    () =>
      !this.generateExistingPreviewLoading() &&
      !this.generateExistingSubmitting() &&
      !(this.generateAuto() && this.generateExistingBitrates().length === 0) &&
      (this.generateExistingQueued() > 0 || this.generateAutoChanged())
  );
  private generateExistingPreviewSub: Subscription | null = null;
  private generationPollTimer: ReturnType<typeof setTimeout> | null = null;
  /** Set on destroy: a late response (track list, retry, generate) must not start polling again. */
  private destroyed = false;
  private generationPollFailures = 0;

  readonly tracksList = signal<RecitationSurahTrackListItem[]>([]);
  readonly tracksTotal = signal(0);
  // Starts true: the tracks are only asked for after the recitation and its qualities load, and
  // until they answer the section must show a loading state, not "no files".
  readonly tracksLoading = signal(true);
  readonly tracksPage = signal(1);
  readonly tracksPageSize = TRACKS_PAGE_SIZE;
  /** Tracks ticked for a bulk delete. Kept across pages of one quality, cleared on any other reload. */
  readonly selectedTrackIds = signal<ReadonlySet<number>>(new Set());
  readonly selectAllTracksLoading = signal(false);
  /** Bumped whenever the selection is cleared, so a "select all" still in flight cannot restore it. */
  private trackSelectionGeneration = 0;
  /** Quality slug the rows in `tracksList` belong to (undefined until a list has loaded). */
  private readonly tracksListQuality = signal<string | null | undefined>(undefined);
  /** Rows may be ticked only when they belong to the quality on screen. */
  readonly tracksSelectable = computed(
    () => this.tracksListQuality() === this.selectedQualitySlug()
  );
  readonly pageTracksChecked = computed(() => {
    const selected = this.selectedTrackIds();
    const list = this.tracksList();
    return list.length > 0 && list.every((t) => selected.has(t.id));
  });
  readonly pageTracksIndeterminate = computed(() => {
    const selected = this.selectedTrackIds();
    return !this.pageTracksChecked() && this.tracksList().some((t) => selected.has(t.id));
  });

  readonly uploadRows = signal<RecitationTrackUploadRowState[]>([]);
  readonly validateMessage = signal<string | null>(null);
  readonly validateTopStatus = signal<'idle' | 'valid' | 'invalid'>('idle');
  readonly validateLoading = signal(false);

  readonly timingsFileInput = viewChild<ElementRef<HTMLInputElement>>('timingsFileInput');
  readonly timingsFiles = signal<File[]>([]);
  readonly timingsUploadLoading = signal(false);
  /** Request-body upload progress (0..100) while `timingsUploadLoading` is true. */
  readonly timingsUploadPercent = signal(0);
  /** Last successful POST /portal/timing/upload/ response — shown in banner (not toast). */
  readonly timingsUploadResult = signal<RecitationTimingUploadOut | null>(null);
  readonly timingsDeleteLoading = signal(false);

  /** Any row currently queued or uploading (may include parallel single-file runs). */
  readonly hasInFlightUploadRows = computed(() =>
    this.uploadRows().some((r) => r.phase === 'queued' || r.phase === 'uploading')
  );

  /** Valid rows that can be included in the next batch (ready, or retry after cancel/fail). */
  readonly uploadableValidCount = computed(
    () =>
      this.uploadRows().filter(
        (r) => r.validateStatus === 'valid' && ['ready', 'cancelled', 'failed'].includes(r.phase)
      ).length
  );

  readonly uploadGlobalProgress = computed(() => {
    const rows = this.uploadRows().filter(
      (r) =>
        r.validateStatus === 'valid' &&
        ['queued', 'uploading', 'success', 'failed'].includes(r.phase)
    );
    if (!rows.length) return 0;
    const sum = rows.reduce((acc, r) => acc + (r.phase === 'failed' ? 0 : r.progress), 0);
    return sum / rows.length;
  });

  /** Invalid or skipped rows — excluded when uploading a mixed selection. */
  readonly ignoredUploadCount = computed(
    () =>
      this.uploadRows().filter((r) => r.validateStatus === 'invalid' || r.validateStatus === 'skip')
        .length
  );

  readonly uploadGlobalPercentInt = computed(() =>
    Math.min(100, Math.floor(this.uploadGlobalProgress() * 100))
  );

  /** NG-ZORRO progress `nzFormat`: two-digit integer percent. */
  readonly formatNzProgressPercent = (percent: number): string => {
    const n = Math.min(100, Math.floor(percent));
    return `${String(n).padStart(2, '0')}%`;
  };

  private slug!: string;
  private readonly pendingUploadTasks = new Set<Promise<void>>();
  /** Sequence for quality-scoped track requests; guards against out-of-order responses. */
  private tracksRequestId = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.clearGenerationPoll();
    });
    this.qualityForm.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      this.qualityFormValue.set({ quality: value.quality ?? undefined, hasFx: value.hasFx });
    });
  }

  ngOnInit(): void {
    this.slug = this.route.snapshot.params['slug'];
    this.load();
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.hasInFlightUploads()) return;
    event.preventDefault();
    event.returnValue = '';
  }

  private hasInFlightUploads(): boolean {
    return this.hasInFlightUploadRows();
  }

  /**
   * Work that pins the active quality: queued/uploading rows, or a validation round-trip
   * whose response would otherwise be applied against the newly selected quality.
   */
  private hasBlockingQualityWork(): boolean {
    return this.hasInFlightUploadRows() || this.validateLoading();
  }

  private markInFlightAsCancelled(): void {
    this.uploadRows.update((rows) =>
      rows.map((r) =>
        r.phase === 'queued' || r.phase === 'uploading'
          ? {
              ...r,
              phase: 'cancelled',
              errorMessage: undefined,
              errorHelpUrl: undefined,
              lengthHeaderAdded: undefined,
              progress: 0,
            }
          : r
      )
    );
  }

  /**
   * When a batch promise settles, clear rows still **queued** for that batch only.
   * Do not touch **uploading** — another concurrent run may own that transfer (e.g. per-file restart).
   */
  private markBatchQueuedAsCancelled(filenames: ReadonlySet<string>): void {
    this.uploadRows.update((rows) =>
      rows.map((r) =>
        filenames.has(r.filename) && r.phase === 'queued'
          ? {
              ...r,
              phase: 'cancelled',
              errorMessage: undefined,
              errorHelpUrl: undefined,
              lengthHeaderAdded: undefined,
              progress: 0,
              uploadedBytes: 0,
            }
          : r
      )
    );
  }

  private applyValidateResponseForFilenames(
    res: RecitationTrackValidateUploadOut,
    filenames: ReadonlySet<string>
  ): void {
    this.validateMessage.set(res.message);
    this.validateTopStatus.set(res.status);
    const byName = new Map(res.files.map((f) => [f.filename, f.status]));
    this.uploadRows.update((prev) =>
      prev.map((row) => {
        if (!filenames.has(row.filename)) return row;
        const st = byName.get(row.filename) as RecitationTrackValidateFileStatus | undefined;
        if (!st) return row;
        if (st === 'invalid') {
          return { ...row, validateStatus: st, phase: 'invalid_validation' };
        }
        if (st === 'skip') {
          return { ...row, validateStatus: st, phase: 'skipped_validation' };
        }
        return { ...row, validateStatus: st, phase: 'ready' };
      })
    );
  }

  private trackUploadTask(task: Promise<void>): void {
    this.pendingUploadTasks.add(task);
    void task.finally(() => this.pendingUploadTasks.delete(task));
  }

  /** True while this row is already part of an active transfer (disable duplicate restart). */
  isRowUploadActive(row: RecitationTrackUploadRowState): boolean {
    return row.phase === 'queued' || row.phase === 'uploading';
  }

  canDeactivate(): Promise<boolean> | boolean {
    if (!this.hasInFlightUploads()) return true;
    return new Promise<boolean>((resolve) => {
      this.modal.confirm({
        nzTitle: this.translate.instant('ADMIN.RECITATIONS.TRACKS.NAV_LEAVE_TITLE'),
        nzContent: this.translate.instant('ADMIN.RECITATIONS.TRACKS.NAV_LEAVE_CONTENT'),
        nzOkText: this.translate.instant('ADMIN.RECITATIONS.TRACKS.NAV_LEAVE_OK'),
        nzOkType: 'primary',
        nzCancelText: this.translate.instant('ADMIN.RECITATIONS.TRACKS.NAV_LEAVE_CANCEL'),
        nzDirection: this.translate.currentLang === 'ar' ? 'rtl' : 'ltr',
        nzOnOk: () =>
          new Promise<void>((okResolve) => {
            this.uploadOrchestrator.abortCurrentUploadRun();
            const pending = [...this.pendingUploadTasks];
            if (pending.length === 0) {
              this.markInFlightAsCancelled();
              okResolve();
              resolve(true);
              return;
            }
            void Promise.all(pending.map((p) => p.catch(() => undefined))).finally(() => {
              this.markInFlightAsCancelled();
              okResolve();
              resolve(true);
            });
          }),
        nzOnCancel: () => resolve(false),
      });
    });
  }

  load(): void {
    this.loading.set(true);
    this.recitationsService.getDetail(this.slug).subscribe({
      next: (data) => {
        this.recitation.set(data);
        this.loading.set(false);
        this.loadQualitiesThenTracks();
      },
      error: () => {
        this.loading.set(false);
      },
    });
  }

  private recitationSlug(): string {
    return this.recitation()?.slug ?? this.slug;
  }

  /**
   * Opens the ayah timestamp editor for one track. The recitation slug and quality travel as
   * query params because the editor looks the track up through the recitation-scoped endpoint.
   */
  openTimestampEditor(track: RecitationSurahTrackListItem): void {
    void this.router.navigate(['/admin/audio/timestamps', track.id], {
      queryParams: {
        recitation: this.recitationSlug(),
        quality: this.selectedQualitySlug() ?? undefined,
      },
    });
  }

  private loadQualitiesThenTracks(): void {
    this.recitationsService.recitationQualitiesList(this.recitationSlug()).subscribe({
      next: (list) => {
        this.qualities.set(list);
        this.resolveSelectedQuality(this.route.snapshot.queryParamMap.get('quality'));
        this.loadTracksPage();
      },
      error: () => this.loadTracksPage(),
    });
  }

  private reloadQualitiesSilent(): void {
    if (this.destroyed) return;
    this.recitationsService.recitationQualitiesList(this.recitationSlug()).subscribe({
      next: (list) => this.qualities.set(list),
    });
  }

  private refreshRecitationDetailSilent(): void {
    this.recitationsService.getDetail(this.recitationSlug()).subscribe({
      next: (data) => this.recitation.set(data),
    });
  }

  private resolveSelectedQuality(querySlug: string | null): void {
    const list = this.qualities();
    if (!list.length) {
      this.selectedQualitySlug.set(null);
      return;
    }
    const current = this.selectedQualitySlug();
    const currentQuality = current ? list.find((f) => f.slug === current) : undefined;
    if (currentQuality) {
      this.selectedQualitySlug.set(currentQuality.slug);
      return;
    }
    const fromQuery = querySlug ? list.find((f) => f.slug === querySlug) : undefined;
    const chosen = fromQuery ?? list.find((f) => f.is_default) ?? list[0];
    this.selectedQualitySlug.set(chosen.slug);
    this.writeQualityQueryParam(chosen.slug);
  }

  private writeQualityQueryParam(qualitySlug: string): void {
    if (this.route.snapshot.queryParamMap.get('quality') === qualitySlug) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { quality: qualitySlug },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  qualityLabel(quality: RecitationQualityOut): string {
    return qualityDisplayName(quality, this.translate.currentLang);
  }

  onQualitySelect(qualitySlug: string): void {
    const quality = this.qualities().find((f) => f.slug === qualitySlug);
    if (!quality || quality.slug === this.selectedQualitySlug()) return;
    if (!this.hasBlockingQualityWork()) {
      this.applyQualitySelection(quality);
      return;
    }
    this.modal.confirm({
      nzTitle: this.translate.instant('ADMIN.RECITATIONS.TRACKS.NAV_LEAVE_TITLE'),
      nzContent: this.translate.instant('ADMIN.RECITATIONS.TRACKS.NAV_LEAVE_CONTENT'),
      nzOkText: this.translate.instant('ADMIN.RECITATIONS.TRACKS.NAV_LEAVE_OK'),
      nzOkType: 'primary',
      nzCancelText: this.translate.instant('ADMIN.RECITATIONS.TRACKS.NAV_LEAVE_CANCEL'),
      nzDirection: this.translate.currentLang === 'ar' ? 'rtl' : 'ltr',
      nzOnOk: () =>
        new Promise<void>((okResolve) => {
          this.uploadOrchestrator.abortCurrentUploadRun();
          const pending = [...this.pendingUploadTasks];
          const finish = (): void => {
            this.markInFlightAsCancelled();
            this.applyQualitySelection(quality);
            okResolve();
          };
          if (pending.length === 0) {
            finish();
            return;
          }
          void Promise.all(pending.map((p) => p.catch(() => undefined))).finally(finish);
        }),
    });
  }

  /** A version was published: the qualities' published version changed. */
  onVersionPublished(): void {
    this.reloadQualitiesSilent();
  }

  /** A version restore replaced the draft tracks and timings: reload them and the coverage. */
  onVersionRestored(): void {
    this.tracksPage.set(1);
    this.loadQualitiesThenTracks();
  }

  private applyQualitySelection(quality: RecitationQualityOut): void {
    this.selectedQualitySlug.set(quality.slug);
    this.writeQualityQueryParam(quality.slug);
    this.tracksPage.set(1);
    this.clearUploadSelection();
    this.clearTimingsSelection();
    this.clearTimingsUploadBanner();
    this.loadTracksPage();
  }

  openCreateQualityModal(): void {
    this.qualityFormMode.set('create');
    this.qualityFormTarget.set(null);
    this.qualityForm.reset({ quality: null, hasFx: false });
    this.qualityFormModalVisible.set(true);
  }

  /** Assigns or updates a quality's quality/effects variant. */
  openRenameQualityModal(quality: RecitationQualityOut): void {
    if (!canEditQualityVariant(quality)) return;
    const current = parseQualityVariant(quality);
    this.qualityFormMode.set('rename');
    this.qualityFormTarget.set(quality);
    this.qualityForm.reset({
      quality: current?.quality ?? null,
      hasFx: current?.hasFx ?? false,
    });
    this.qualityFormModalVisible.set(true);
  }

  onQualityFormVisibleChange(visible: boolean): void {
    this.qualityFormModalVisible.set(visible);
    if (!visible) {
      this.qualityFormTarget.set(null);
      this.qualityFormSubmitting.set(false);
    }
  }

  submitQualityForm(): boolean | Promise<boolean> {
    const variant = this.selectedVariant();
    if (this.qualityForm.invalid || !variant || this.selectedVariantTaken()) {
      this.qualityForm.markAllAsTouched();
      return false;
    }
    const recSlug = this.recitationSlug();
    const body = formatQualityVariantNames(variant);
    const mode = this.qualityFormMode();
    const target = this.qualityFormTarget();
    if (mode === 'rename' && !target) return false;
    this.qualityFormSubmitting.set(true);
    const req =
      mode === 'create'
        ? this.recitationsService.recitationQualityCreate(recSlug, body)
        : this.recitationsService.recitationQualityPatch(recSlug, target!.slug, body);

    return firstValueFrom(req)
      .then((quality) => {
        this.qualityFormModalVisible.set(false);
        this.message.success(
          this.translate.instant(
            mode === 'create'
              ? 'ADMIN.RECITATIONS.QUALITIES.MESSAGES.CREATE_OK'
              : 'ADMIN.RECITATIONS.QUALITIES.MESSAGES.RENAME_OK'
          )
        );
        return firstValueFrom(this.recitationsService.recitationQualitiesList(recSlug)).then(
          (list) => {
            this.qualities.set(list);
            if (mode === 'create') {
              const created = list.find((f) => f.slug === quality.slug) ?? quality;
              this.applyQualitySelection(created);
            }
            return true;
          }
        );
      })
      .catch((err: unknown) => {
        this.message.error(
          resolveApiErrorMessage(
            err,
            { fallbackKey: 'ADMIN.RECITATIONS.QUALITIES.MESSAGES.SAVE_ERROR' },
            this.translate
          )
        );
        throw err;
      })
      .finally(() => this.qualityFormSubmitting.set(false));
  }

  /**
   * Flips a quality's public visibility. Reachable only while
   * `environment.recitationQualityVisibility` is on, i.e. once the API accepts `is_visible`.
   */
  onToggleQualityVisibility(quality: RecitationQualityOut): void {
    if (!this.canToggleQualityVisibility() || quality.is_default) return;
    const nextVisible = !isQualityVisible(quality);
    firstValueFrom(
      this.recitationsService.recitationQualityPatch(this.recitationSlug(), quality.slug, {
        is_visible: nextVisible,
      })
    )
      .then((updated) => {
        this.qualities.update((list) =>
          list.map((f) => (f.slug === quality.slug ? { ...f, ...updated } : f))
        );
        this.message.success(
          this.translate.instant(
            nextVisible
              ? 'ADMIN.RECITATIONS.QUALITIES.MESSAGES.SHOWN_OK'
              : 'ADMIN.RECITATIONS.QUALITIES.MESSAGES.HIDDEN_OK'
          )
        );
      })
      .catch((err: unknown) => {
        this.message.error(
          resolveApiErrorMessage(
            err,
            { fallbackKey: 'ADMIN.RECITATIONS.QUALITIES.MESSAGES.SAVE_ERROR' },
            this.translate
          )
        );
      });
  }

  confirmSetDefaultQuality(quality: RecitationQualityOut): void {
    if (!this.canSetDefaultQuality() || quality.is_default) return;
    this.modal.confirm({
      nzTitle: this.translate.instant('ADMIN.RECITATIONS.QUALITIES.SET_DEFAULT_CONFIRM_TITLE'),
      nzContent: this.translate.instant('ADMIN.RECITATIONS.QUALITIES.SET_DEFAULT_CONFIRM_BODY', {
        name: this.qualityLabel(quality),
      }),
      nzOkText: this.translate.instant('ADMIN.RECITATIONS.QUALITIES.SET_AS_DEFAULT'),
      nzOkType: 'primary',
      nzCancelText: this.translate.instant('ADMIN.COMMON.CANCEL'),
      nzDirection: this.translate.currentLang === 'ar' ? 'rtl' : 'ltr',
      nzOnOk: () =>
        firstValueFrom(
          this.recitationsService.recitationQualityPatch(this.recitationSlug(), quality.slug, {
            is_default: true,
          })
        )
          .then(() =>
            firstValueFrom(this.recitationsService.recitationQualitiesList(this.recitationSlug()))
          )
          .then((list) => {
            this.qualities.set(list);
            this.refreshRecitationDetailSilent();
            this.message.success(
              this.translate.instant('ADMIN.RECITATIONS.QUALITIES.MESSAGES.SET_DEFAULT_OK')
            );
          })
          .catch((err: unknown) => {
            this.message.error(
              resolveApiErrorMessage(
                err,
                { fallbackKey: 'ADMIN.RECITATIONS.QUALITIES.MESSAGES.SAVE_ERROR' },
                this.translate
              )
            );
            return false;
          }),
    });
  }

  confirmDeleteQuality(quality: RecitationQualityOut): void {
    if (quality.is_default) return;
    this.modal.confirm({
      nzTitle: this.translate.instant('ADMIN.RECITATIONS.QUALITIES.DELETE.CONFIRM_TITLE'),
      nzContent: this.translate.instant('ADMIN.RECITATIONS.QUALITIES.DELETE.CONFIRM_BODY', {
        name: this.qualityLabel(quality),
        count: quality.tracks_count,
      }),
      nzOkText: this.translate.instant('ADMIN.RECITATIONS.QUALITIES.DELETE.OK'),
      nzOkType: 'primary',
      nzOkDanger: true,
      nzCancelText: this.translate.instant('ADMIN.COMMON.CANCEL'),
      nzDirection: this.translate.currentLang === 'ar' ? 'rtl' : 'ltr',
      nzOnOk: () =>
        firstValueFrom(
          this.recitationsService.recitationQualityDelete(this.recitationSlug(), quality.slug)
        )
          .then(() =>
            firstValueFrom(this.recitationsService.recitationQualitiesList(this.recitationSlug()))
          )
          .then((list) => {
            this.qualities.set(list);
            this.message.success(
              this.translate.instant('ADMIN.RECITATIONS.QUALITIES.MESSAGES.DELETE_OK')
            );
            const fallback = list.find((f) => f.is_default) ?? list[0];
            if (fallback) {
              this.applyQualitySelection(fallback);
            } else {
              this.selectedQualitySlug.set(null);
              this.tracksList.set([]);
              this.tracksTotal.set(0);
            }
          })
          .catch((err: unknown) => {
            this.message.error(
              resolveApiErrorMessage(
                err,
                { fallbackKey: 'ADMIN.RECITATIONS.QUALITIES.MESSAGES.DELETE_ERROR' },
                this.translate
              )
            );
            return false;
          }),
    });
  }

  loadTracksPage(keepSelection = false): void {
    const rec = this.recitation();
    if (!rec || this.destroyed) return;
    if (!keepSelection) {
      this.clearTrackSelection();
      // Tracks or timings may have changed: the versions panel re-reads its pending changes.
      this.versionsRefreshKey.update((n) => n + 1);
    }
    // Only the newest request may write the list, so a response for a quality or page
    // the user has already navigated away from is dropped instead of overwriting it.
    const requestId = ++this.tracksRequestId;
    const quality = this.selectedQualitySlug();
    this.tracksLoading.set(true);
    this.recitationsService
      .recitationTracksList({
        recitation_slug: rec.slug ?? this.slug,
        asset_id: rec.id,
        page: this.tracksPage(),
        page_size: this.tracksPageSize,
        quality: quality ?? undefined,
      })
      .subscribe({
        next: (res) => {
          if (requestId !== this.tracksRequestId) return;
          this.tracksList.set(res.results);
          this.tracksTotal.set(res.count);
          this.tracksListQuality.set(quality);
          this.tracksLoading.set(false);
          this.generationPollFailures = 0;
          this.scheduleGenerationPoll(res.results);
        },
        error: () => {
          if (requestId !== this.tracksRequestId) return;
          // Never leave another quality's rows on screen: they could be selected and deleted.
          if (this.tracksListQuality() !== quality) {
            this.tracksList.set([]);
            this.tracksTotal.set(0);
            this.tracksListQuality.set(quality);
          }
          this.tracksLoading.set(false);
          // A passing network failure must not freeze rows that are still being made.
          if (this.generationPollFailures < GENERATION_POLL_MAX_FAILURES) {
            this.generationPollFailures++;
            this.scheduleGenerationPoll(this.tracksList());
          }
        },
      });
  }

  onTracksPageChange(page: number): void {
    this.tracksPage.set(page);
    this.loadTracksPage(true);
  }

  toggleTrackSelection(trackId: number, checked: boolean): void {
    if (!this.tracksSelectable()) return;
    this.selectedTrackIds.update((current) => {
      const next = new Set(current);
      if (checked) next.add(trackId);
      else next.delete(trackId);
      return next;
    });
  }

  togglePageTracksSelection(checked: boolean): void {
    if (!this.tracksSelectable()) return;
    const pageIds = this.tracksList().map((t) => t.id);
    this.selectedTrackIds.update((current) => {
      const next = new Set(current);
      for (const id of pageIds) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  clearTrackSelection(): void {
    this.trackSelectionGeneration++;
    if (this.selectedTrackIds().size) this.selectedTrackIds.set(new Set());
  }

  /** Select every track of the current quality, on all pages. */
  selectAllTracks(): void {
    const rec = this.recitation();
    if (!rec) return;
    const quality = this.selectedQualitySlug();
    const generation = this.trackSelectionGeneration;
    this.selectAllTracksLoading.set(true);
    this.recitationsService
      .recitationTracksList({
        recitation_slug: rec.slug ?? this.slug,
        asset_id: rec.id,
        page: 1,
        page_size: SURAH_COUNT,
        quality: quality ?? undefined,
      })
      .pipe(finalize(() => this.selectAllTracksLoading.set(false)))
      .subscribe({
        next: (res) => {
          // The user may have cleared the selection or switched quality meanwhile.
          if (generation !== this.trackSelectionGeneration) return;
          if (this.selectedQualitySlug() !== quality) return;
          this.selectedTrackIds.set(new Set(res.results.map((t) => t.id)));
        },
      });
  }

  confirmDeleteSelectedTracks(): void {
    const rec = this.recitation();
    const trackIds = [...this.selectedTrackIds()];
    if (!rec || trackIds.length === 0) return;
    const count = trackIds.length;
    const bodyKey =
      count >= this.tracksTotal()
        ? 'ADMIN.RECITATIONS.TRACKS.BULK.CONFIRM_BODY_ALL'
        : 'ADMIN.RECITATIONS.TRACKS.BULK.CONFIRM_BODY';
    this.modal.confirm({
      nzTitle: this.translate.instant('ADMIN.RECITATIONS.TRACKS.BULK.CONFIRM_TITLE', { count }),
      nzContent: this.translate.instant(bodyKey, { count }),
      nzOkText: this.translate.instant('ADMIN.RECITATIONS.TRACKS.BULK.CONFIRM_OK', { count }),
      nzOkType: 'primary',
      nzOkDanger: true,
      nzCancelText: this.translate.instant('ADMIN.RECITATIONS.TRACKS.DELETE.CANCEL'),
      nzDirection: this.translate.currentLang === 'ar' ? 'rtl' : 'ltr',
      nzOnOk: () =>
        new Promise<false | void>((resolve) => {
          this.recitationsService
            .recitationTracksDelete({ asset_id: rec.id, track_ids: trackIds })
            .subscribe({
              next: () => {
                this.message.success(
                  this.translate.instant('ADMIN.RECITATIONS.TRACKS.BULK.DELETE_OK', { count })
                );
                this.afterTracksDeleted(count);
                resolve();
              },
              error: (err: unknown) => {
                this.message.error(
                  resolveApiErrorMessage(
                    err,
                    { fallbackKey: 'ADMIN.RECITATIONS.TRACKS.BULK.DELETE_ERROR' },
                    this.translate
                  )
                );
                resolve(false);
              },
            });
        }),
    });
  }

  /** Reload after a delete, stepping back a page when the current one is now past the end. */
  private afterTracksDeleted(count: number): void {
    const remaining = Math.max(0, this.tracksTotal() - count);
    const lastPage = Math.max(1, Math.ceil(remaining / this.tracksPageSize));
    if (this.tracksPage() > lastPage) this.tracksPage.set(lastPage);
    this.reloadQualitiesSilent();
    this.loadTracksPage();
  }

  onPickTimingsFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    const list = input.files;
    if (!list?.length) {
      this.timingsFiles.set([]);
      return;
    }
    this.timingsUploadResult.set(null);
    this.timingsFiles.set(Array.from(list));
  }

  clearTimingsSelection(): void {
    this.timingsFiles.set([]);
    this.timingsUploadResult.set(null);
    const el = this.timingsFileInput()?.nativeElement;
    if (el) el.value = '';
  }

  onUploadTimings(): void {
    const rec = this.recitation();
    const files = this.timingsFiles();
    if (!rec || files.length === 0 || this.timingsUploadLoading()) return;

    this.timingsUploadLoading.set(true);
    this.timingsUploadPercent.set(0);
    this.timingsUploadResult.set(null);
    this.recitationsService
      .recitationTimingUpload(rec.id, files, this.selectedQuality()?.id, (fraction) =>
        this.timingsUploadPercent.set(Math.min(100, Math.floor(fraction * 100)))
      )
      .pipe(
        finalize(() => {
          this.timingsUploadLoading.set(false);
          this.timingsUploadPercent.set(0);
        })
      )
      .subscribe({
        next: (res: RecitationTimingUploadOut) => {
          this.timingsUploadResult.set(res);
          this.timingsFiles.set([]);
          const el = this.timingsFileInput()?.nativeElement;
          if (el) el.value = '';
          this.load();
        },
        error: (err: unknown) => {
          // Global `errorInterceptor` already shows `error.error.message` — do not duplicate.
          // Show only structured `extra` (e.g. ResultDict) when present.
          if (!(err instanceof HttpErrorResponse)) return;
          const body = err.error;
          const extra =
            body && typeof body === 'object' && 'extra' in body
              ? (body as { extra?: unknown }).extra
              : undefined;
          const detail = buildTimingUploadExtraMessage(extra, this.translate);
          if (detail) {
            this.message.error(detail, { nzDuration: 12000 });
          }
        },
      });
  }

  confirmDeleteTimings(): void {
    const rec = this.recitation();
    const quality = this.selectedQuality();
    if (!rec || !quality || this.timingsDeleteLoading() || this.timingsUploadLoading()) return;
    this.modal.confirm({
      nzTitle: this.translate.instant('ADMIN.RECITATIONS.TIMINGS.DELETE_CONFIRM_TITLE'),
      nzContent: this.translate.instant('ADMIN.RECITATIONS.TIMINGS.DELETE_CONFIRM_BODY', {
        name: this.qualityLabel(quality),
      }),
      nzOkText: this.translate.instant('ADMIN.RECITATIONS.TIMINGS.DELETE'),
      nzOkType: 'primary',
      nzOkDanger: true,
      nzCancelText: this.translate.instant('ADMIN.COMMON.CANCEL'),
      nzDirection: this.translate.currentLang === 'ar' ? 'rtl' : 'ltr',
      nzOnOk: () => {
        this.timingsDeleteLoading.set(true);
        return firstValueFrom(this.recitationsService.recitationTimingDelete(rec.id, quality.id))
          .then((res) => {
            this.timingsUploadResult.set(null);
            this.message.success(
              this.translate.instant('ADMIN.RECITATIONS.TIMINGS.MESSAGES.DELETE_OK', {
                count: res.deleted_total,
              })
            );
            this.load();
          })
          .catch((err: unknown) => {
            this.message.error(
              resolveApiErrorMessage(
                err,
                { fallbackKey: 'ADMIN.RECITATIONS.TIMINGS.MESSAGES.DELETE_ERROR' },
                this.translate
              )
            );
            return false;
          })
          .finally(() => this.timingsDeleteLoading.set(false));
      },
    });
  }

  clearTimingsUploadBanner(): void {
    this.timingsUploadResult.set(null);
  }

  timingsSuccessBannerDescription(out: RecitationTimingUploadOut): string {
    return buildTimingUploadSuccessDescription(out, this.translate);
  }

  /** Sent with each upload's finish call: the recitation's stored automatic choice. */
  private generationOptions(): RecitationTrackGenerationOptions {
    const bitrates = this.autoGeneratedBitrates();
    if (bitrates.length === 0) return { generate_lower_qualities: false };
    return { generate_lower_qualities: true, generated_bitrates_kbps: bitrates };
  }

  /** Queue the copies again for one uploaded track (after a failure). */
  retryGeneration(track: RecitationSurahTrackListItem): void {
    if (this.retryingGenerationTrackIds().has(track.id)) return;
    this.setRetryingGeneration(track.id, true);
    this.recitationsService
      .recitationTracksGenerateQualities({
        track_ids: [track.id],
        ...(track.generation_bitrates_kbps?.length
          ? { bitrates_kbps: track.generation_bitrates_kbps }
          : {}),
      })
      .pipe(finalize(() => this.setRetryingGeneration(track.id, false)))
      .subscribe({
        next: () => {
          this.message.success(this.translate.instant('ADMIN.RECITATIONS.GENERATED.RETRY_QUEUED'));
          this.loadTracksPage(true);
          this.reloadQualitiesSilent();
        },
        error: (err: unknown) => {
          this.message.error(
            resolveApiErrorMessage(
              err,
              { fallbackKey: 'ADMIN.RECITATIONS.GENERATED.RETRY_ERROR' },
              this.translate
            )
          );
        },
      });
  }

  openGenerateExisting(): void {
    const rec = this.recitation();
    const choices = this.generatedBitrateChoices();
    const stored = rec ? storedGenerationBitrates(rec) : [...DEFAULT_GENERATED_BITRATES_KBPS];
    this.generateExistingBitrates.set(stored.filter((kbps) => choices.includes(kbps)));
    this.generateAuto.set(!!rec?.generate_lower_qualities);
    this.generateExistingVisible.set(true);
    this.loadGenerateExistingPreview();
  }

  closeGenerateExisting(): void {
    if (this.generateExistingSubmitting()) return;
    this.generateExistingPreviewSub?.unsubscribe();
    this.generateExistingVisible.set(false);
    this.generateExistingPreview.set(null);
    this.generateExistingPreviewLoading.set(false);
  }

  isGenerateExistingBitrateChecked(kbps: number): boolean {
    return this.generateExistingBitrates().includes(kbps);
  }

  toggleGenerateExistingBitrate(kbps: number, checked: boolean): void {
    const current = this.generateExistingBitrates().filter((b) => b !== kbps);
    this.generateExistingBitrates.set(sortedBitrates(checked ? [...current, kbps] : current));
    this.loadGenerateExistingPreview();
  }

  /** Ask the server how many tracks the chosen bitrates would queue (a dry run). */
  private loadGenerateExistingPreview(): void {
    this.generateExistingPreviewSub?.unsubscribe();
    this.generateExistingPreview.set(null);
    const quality = this.selectedQuality();
    const bitrates = this.generateExistingBitrates();
    // Nothing is uploaded yet: the dialog only sets what new uploads get.
    if (!quality || bitrates.length === 0 || quality.tracks_count === 0) {
      this.generateExistingPreviewLoading.set(false);
      return;
    }
    this.generateExistingPreviewLoading.set(true);
    this.generateExistingPreviewSub = this.recitationsService
      .recitationQualityGenerateLower(this.recitationSlug(), quality.slug, {
        bitrates_kbps: bitrates,
        dry_run: true,
      })
      .pipe(finalize(() => this.generateExistingPreviewLoading.set(false)))
      .subscribe({
        next: (res) => this.generateExistingPreview.set(res),
        error: (err: unknown) => {
          this.message.error(
            resolveApiErrorMessage(
              err,
              { fallbackKey: 'ADMIN.RECITATIONS.GENERATED.EXISTING_ERROR' },
              this.translate
            )
          );
        },
      });
  }

  /** Save the automatic choice when it changed, then queue the copies the preview counted. */
  confirmGenerateExisting(): void {
    const quality = this.selectedQuality();
    if (!quality || !this.canConfirmGenerateExisting()) return;
    const bitrates = this.generateExistingBitrates();
    const queued = this.generateExistingQueued();
    const auto = this.generateAuto();
    let savedDefaults = false;
    // The stored bitrates this quality can't show are read fresh, so another editor's change
    // to them since the page loaded is kept rather than overwritten.
    const save$: Observable<RecitationDetails | null> = this.generateAutoChanged()
      ? this.recitationsService.getDetail(this.recitationSlug(), true).pipe(
          switchMap((fresh) =>
            this.recitationsService.patchGenerationDefaults(this.recitationSlug(), {
              generate_lower_qualities: auto,
              // Turning it off keeps the stored bitrates for when it is turned on again.
              generated_bitrates_kbps: auto
                ? this.autoBitratesFor(fresh)
                : storedGenerationBitrates(fresh),
            })
          )
        )
      : of(null);
    this.generateExistingSubmitting.set(true);
    save$
      .pipe(
        switchMap((saved) => {
          if (saved) {
            this.recitation.set(saved);
            savedDefaults = true;
          }
          return queued > 0 && bitrates.length
            ? this.recitationsService.recitationQualityGenerateLower(
                this.recitationSlug(),
                quality.slug,
                { bitrates_kbps: bitrates }
              )
            : of(null);
        }),
        finalize(() => this.generateExistingSubmitting.set(false))
      )
      .subscribe({
        next: (res) => {
          this.message.success(
            res
              ? this.translate.instant('ADMIN.RECITATIONS.GENERATED.EXISTING_QUEUED', {
                  count: res.queued,
                })
              : this.translate.instant('ADMIN.RECITATIONS.GENERATED.DEFAULTS_SAVED')
          );
          this.generateExistingVisible.set(false);
          this.generateExistingPreview.set(null);
          if (res) {
            this.loadTracksPage(true);
            this.reloadQualitiesSilent();
          }
        },
        error: (err: unknown) => {
          // The automatic choice may have been saved before queuing failed: say so too.
          if (savedDefaults) {
            this.message.success(
              this.translate.instant('ADMIN.RECITATIONS.GENERATED.DEFAULTS_SAVED')
            );
          }
          this.message.error(
            resolveApiErrorMessage(
              err,
              { fallbackKey: 'ADMIN.RECITATIONS.GENERATED.EXISTING_ERROR' },
              this.translate
            )
          );
        },
      });
  }

  /** The dialog's picked bitrates plus the stored ones of `rec` this quality can't offer. */
  private autoBitratesFor(rec: RecitationDetails): number[] {
    const choices = this.generatedBitrateChoices();
    const hidden = storedGenerationBitrates(rec).filter((kbps) => !choices.includes(kbps));
    return sortedBitrates([...this.generateExistingBitrates(), ...hidden]);
  }

  /** Download the selected quality's timings at one level, as the zip the backend builds. */
  downloadTimings(level: TimingLevel): void {
    const quality = this.selectedQuality();
    if (!quality || this.timingsExportLevel()) return;
    this.timingsExportLevel.set(level);
    this.recitationsService
      .recitationQualityTimingsExport(this.recitationSlug(), quality.slug, level)
      .pipe(finalize(() => this.timingsExportLevel.set(null)))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement('a');
          anchor.href = url;
          // The backend's Content-Disposition isn't exposed cross-origin, so name it here.
          anchor.download = `${this.recitationSlug()}_${quality.slug}_${level}_timings.zip`;
          anchor.rel = 'noopener';
          anchor.click();
          URL.revokeObjectURL(url);
        },
        error: (err: unknown) => {
          void blobErrorAsJson(err).then((parsed) =>
            this.message.error(
              resolveApiErrorMessage(
                parsed,
                { fallbackKey: 'ADMIN.RECITATIONS.TIMINGS.DOWNLOAD_ERROR' },
                this.translate
              )
            )
          );
        },
      });
  }

  private setRetryingGeneration(trackId: number, on: boolean): void {
    const next = new Set(this.retryingGenerationTrackIds());
    if (on) next.add(trackId);
    else next.delete(trackId);
    this.retryingGenerationTrackIds.set(next);
  }

  isGenerationInProgress(track: RecitationSurahTrackListItem): boolean {
    return track.generation_status === 'pending' || track.generation_status === 'running';
  }

  /** While copies are being made for rows on screen, refresh the list (and tab counts) every few seconds. */
  private scheduleGenerationPoll(rows: RecitationSurahTrackListItem[]): void {
    this.clearGenerationPoll();
    if (this.destroyed || !rows.some((row) => this.isGenerationInProgress(row))) return;
    this.generationPollTimer = setTimeout(() => {
      this.generationPollTimer = null;
      if (this.hasInFlightUploadRows()) {
        this.scheduleGenerationPoll(this.tracksList());
        return;
      }
      this.loadTracksPage(true);
      this.reloadQualitiesSilent();
    }, GENERATION_POLL_MS);
  }

  private clearGenerationPoll(): void {
    if (this.generationPollTimer !== null) {
      clearTimeout(this.generationPollTimer);
      this.generationPollTimer = null;
    }
  }

  onPickMp3Files(event: Event): void {
    const input = event.target as HTMLInputElement;
    const list = input.files;
    if (!list?.length) return;

    const files = Array.from(list).filter((f) => /\.mp3$/i.test(f.name));
    if (files.length > MAX_MP3_FILES) {
      this.message.warning(
        this.translate.instant('ADMIN.RECITATIONS.TRACKS.MESSAGES.MAX_FILES', {
          max: MAX_MP3_FILES,
        })
      );
      input.value = '';
      return;
    }

    const rows: RecitationTrackUploadRowState[] = files.map((file) => ({
      file,
      filename: file.name,
      phase: 'pending_validation',
      progress: 0,
      uploadedBytes: 0,
      totalBytes: file.size,
    }));
    this.uploadRows.set(rows);
    this.clearValidateUi();
    this.runValidate();
    input.value = '';
  }

  clearUploadSelection(): void {
    this.uploadRows.set([]);
    this.clearValidateUi();
  }

  private clearValidateUi(): void {
    this.validateMessage.set(null);
    this.validateTopStatus.set('idle');
  }

  /** Keep only rows the user can retry after a batch upload. */
  private pruneActionableUploadRows(): void {
    this.uploadRows.update((rows) =>
      rows.filter((r) => r.phase === 'failed' || r.phase === 'cancelled')
    );
  }

  private runValidate(): void {
    const rec = this.recitation();
    if (!rec) return;
    const rows = this.uploadRows();
    if (!rows.length) return;

    const allNames = new Set(rows.map((r) => r.filename));
    this.validateLoading.set(true);
    this.recitationsService
      .recitationTracksValidateUpload({
        asset_id: rec.id,
        filenames: rows.map((r) => r.filename),
        quality_id: this.selectedQuality()?.id,
      })
      .subscribe({
        next: (res) => {
          this.applyValidateResponseForFilenames(res, allNames);
          this.validateLoading.set(false);
        },
        error: () => {
          this.validateLoading.set(false);
          this.message.error(
            this.translate.instant('ADMIN.RECITATIONS.TRACKS.MESSAGES.VALIDATE_ERROR')
          );
        },
      });
  }

  onUploadClick(): void {
    if (this.validateLoading() || this.uploadableValidCount() === 0) {
      return;
    }
    const ignored = this.ignoredUploadCount();
    const willUpload = this.uploadableValidCount();
    if (ignored > 0) {
      this.modal.confirm({
        nzTitle: this.translate.instant('ADMIN.RECITATIONS.TRACKS.UPLOAD_MIXED_CONFIRM_TITLE'),
        nzContent: this.translate.instant('ADMIN.RECITATIONS.TRACKS.UPLOAD_MIXED_CONFIRM_CONTENT', {
          ignored,
          valid: willUpload,
        }),
        nzOkText: this.translate.instant('ADMIN.RECITATIONS.TRACKS.UPLOAD_MIXED_CONFIRM_OK'),
        nzCancelText: this.translate.instant('ADMIN.COMMON.CANCEL'),
        nzDirection: this.translate.currentLang === 'ar' ? 'rtl' : 'ltr',
        nzOnOk: () => {
          this.removeInvalidAndSkippedUploadRowsAndClearValidateUi();
          void this.startUpload();
          return Promise.resolve();
        },
      });
      return;
    }
    void this.startUpload();
  }

  uploadProgressPercent(progress01: number): number {
    return Math.min(100, Math.floor((progress01 ?? 0) * 100));
  }

  canRemoveUploadRow(row: RecitationTrackUploadRowState): boolean {
    if (this.hasInFlightUploadRows() || this.validateLoading()) return false;
    return ['pending_validation', 'invalid_validation', 'skipped_validation', 'ready'].includes(
      row.phase
    );
  }

  removeUploadRow(row: RecitationTrackUploadRowState): void {
    if (!this.canRemoveUploadRow(row)) return;
    this.uploadRows.update((rows) => rows.filter((r) => r.filename !== row.filename));
    if (!this.uploadRows().length) {
      this.clearValidateUi();
      return;
    }
    this.runValidate();
  }

  /** After user confirms a mixed batch upload: drop invalid/skip rows and hide the validate alert. */
  private removeInvalidAndSkippedUploadRowsAndClearValidateUi(): void {
    this.uploadRows.update((rows) =>
      rows.filter((r) => r.validateStatus !== 'invalid' && r.validateStatus !== 'skip')
    );
    this.clearValidateUi();
    const remaining = this.uploadRows();
    if (!remaining.length) {
      this.validateTopStatus.set('idle');
      return;
    }
    this.validateTopStatus.set('valid');
  }

  async startUpload(): Promise<void> {
    const rec = this.recitation();
    if (!rec) return;

    const candidates = this.uploadRows().filter(
      (r) => r.validateStatus === 'valid' && ['ready', 'cancelled', 'failed'].includes(r.phase)
    );
    if (!candidates.length) return;

    const candidateSet = new Set(candidates.map((r) => r.filename));

    const qualityId = this.selectedQuality()?.id;

    this.validateLoading.set(true);
    try {
      const res = await firstValueFrom(
        this.recitationsService.recitationTracksValidateUpload({
          asset_id: rec.id,
          filenames: candidates.map((r) => r.filename),
          quality_id: qualityId,
        })
      );
      this.applyValidateResponseForFilenames(res, candidateSet);
    } catch {
      this.message.error(
        this.translate.instant('ADMIN.RECITATIONS.TRACKS.MESSAGES.VALIDATE_ERROR')
      );
      return;
    } finally {
      this.validateLoading.set(false);
    }

    const toUpload = this.uploadRows().filter(
      (r) => candidateSet.has(r.filename) && r.validateStatus === 'valid' && r.phase === 'ready'
    );
    if (!toUpload.length) return;

    this.clearValidateUi();

    const batchFilenames = new Set(toUpload.map((r) => r.filename));
    toUpload.forEach((r) => {
      this.patchUploadRow(r.filename, {
        phase: 'queued',
        progress: 0,
        uploadedBytes: 0,
        errorMessage: undefined,
        errorHelpUrl: undefined,
        lengthHeaderAdded: undefined,
      });
    });

    const task = this.uploadOrchestrator.uploadAllFiles(
      rec.id,
      toUpload.map((r) => ({ filename: r.filename, blob: r.file })),
      {
        onRowPatch: (filename, patch) => {
          this.patchUploadRow(filename, patch);
        },
      },
      qualityId,
      this.generationOptions()
    );
    this.trackUploadTask(task);

    try {
      await task;

      const rowsAfter = this.uploadRows();
      const ok = toUpload.filter(
        (r) => rowsAfter.find((x) => x.filename === r.filename)?.phase === 'success'
      ).length;
      const failed = toUpload.length - ok;

      if (failed === 0) {
        const headersAdded = toUpload.filter(
          (r) => rowsAfter.find((x) => x.filename === r.filename)?.lengthHeaderAdded
        ).length;
        this.message.success(
          headersAdded
            ? this.translate.instant(
                'ADMIN.RECITATIONS.TRACKS.MESSAGES.UPLOAD_ALL_OK_HEADERS_ADDED',
                { count: ok, added: headersAdded }
              )
            : this.translate.instant('ADMIN.RECITATIONS.TRACKS.MESSAGES.UPLOAD_ALL_OK', {
                count: ok,
              })
        );
        void this.router.navigate(['/gallery/asset', rec.id]);
      } else {
        this.message.warning(
          this.translate.instant('ADMIN.RECITATIONS.TRACKS.MESSAGES.UPLOAD_PARTIAL', {
            ok,
            failed,
          })
        );
        this.clearValidateUi();
        this.pruneActionableUploadRows();
        this.reloadQualitiesSilent();
        this.loadTracksPage();
      }
    } finally {
      this.markBatchQueuedAsCancelled(batchFilenames);
    }
  }

  /** Applies the chosen "Files at a time" limit; the orchestrator validates and saves it. */
  onUploadConcurrencyChange(value: number): void {
    this.uploadOrchestrator.setFileConcurrency(value);
  }

  /** Prompts, then stops every in-flight / queued upload. */
  confirmAbortAllUploads(): void {
    if (!this.hasInFlightUploadRows()) return;
    this.modal.confirm({
      nzTitle: this.translate.instant('ADMIN.RECITATIONS.TRACKS.ABORT_ALL_CONFIRM_TITLE'),
      nzContent: this.translate.instant('ADMIN.RECITATIONS.TRACKS.ABORT_ALL_CONFIRM_CONTENT'),
      nzOkText: this.translate.instant('ADMIN.RECITATIONS.TRACKS.ABORT_ALL_CONFIRM_OK'),
      nzOkType: 'primary',
      nzOkDanger: true,
      nzCancelText: this.translate.instant('ADMIN.COMMON.CANCEL'),
      nzDirection: this.translate.currentLang === 'ar' ? 'rtl' : 'ltr',
      nzOnOk: () => {
        this.abortAllUploads();
        return Promise.resolve();
      },
    });
  }

  /** Stops every in-flight / queued upload (after confirm). */
  private abortAllUploads(): void {
    if (!this.hasInFlightUploadRows()) return;
    this.uploadOrchestrator.abortCurrentUploadRun();
  }

  /** Cancels only this file’s multipart + PUTs; other files (in this or other runs) continue. */
  abortSingleUploadingRow(row: RecitationTrackUploadRowState): void {
    if (row.phase !== 'uploading') return;
    this.uploadOrchestrator.abortSingleFileUpload(row.filename);
  }

  async retryUploadRow(row: RecitationTrackUploadRowState): Promise<void> {
    const rec = this.recitation();
    if (!rec) return;
    if (row.phase !== 'failed' && row.phase !== 'cancelled') return;
    if (this.isRowUploadActive(row)) return;

    const fn = row.filename;
    const one = new Set([fn]);

    const qualityId = this.selectedQuality()?.id;

    this.validateLoading.set(true);
    try {
      const res = await firstValueFrom(
        this.recitationsService.recitationTracksValidateUpload({
          asset_id: rec.id,
          filenames: [fn],
          quality_id: qualityId,
        })
      );
      this.applyValidateResponseForFilenames(res, one);
    } catch {
      this.message.error(
        this.translate.instant('ADMIN.RECITATIONS.TRACKS.MESSAGES.VALIDATE_ERROR')
      );
      return;
    } finally {
      this.validateLoading.set(false);
    }

    const updated = this.uploadRows().find((r) => r.filename === fn);
    if (!updated || updated.validateStatus !== 'valid' || updated.phase !== 'ready') {
      return;
    }

    this.clearValidateUi();

    this.patchUploadRow(fn, {
      phase: 'queued',
      progress: 0,
      uploadedBytes: 0,
      errorMessage: undefined,
      errorHelpUrl: undefined,
      lengthHeaderAdded: undefined,
    });
    const task = this.uploadOrchestrator.uploadAllFiles(
      rec.id,
      [{ filename: fn, blob: updated.file }],
      {
        onRowPatch: (filename, patch) => {
          this.patchUploadRow(filename, patch);
        },
      },
      qualityId,
      this.generationOptions()
    );
    this.trackUploadTask(task);
    void task.then(() => {
      const row = this.uploadRows().find((r) => r.filename === fn);
      if (row?.phase === 'success') {
        this.clearValidateUi();
        this.pruneActionableUploadRows();
      }
      this.reloadQualitiesSilent();
      this.loadTracksPage();
    });
  }

  deleteTrack(track: RecitationSurahTrackListItem): void {
    const rec = this.recitation();
    if (!rec) return;
    this.modal.confirm({
      nzTitle: this.translate.instant('ADMIN.RECITATIONS.TRACKS.DELETE.CONFIRM_TITLE'),
      nzContent: this.translate.instant('ADMIN.RECITATIONS.TRACKS.DELETE.CONFIRM_BODY', {
        surah: track.surah_number,
      }),
      nzOkText: this.translate.instant('ADMIN.RECITATIONS.TRACKS.DELETE.OK'),
      nzOkType: 'primary',
      nzOkDanger: true,
      nzCancelText: this.translate.instant('ADMIN.RECITATIONS.TRACKS.DELETE.CANCEL'),
      nzDirection: this.translate.currentLang === 'ar' ? 'rtl' : 'ltr',
      nzOnOk: () =>
        new Promise<false | void>((resolve) => {
          this.recitationsService
            .recitationTracksDelete({ asset_id: rec.id, track_ids: [track.id] })
            .subscribe({
              next: () => {
                this.message.success(
                  this.translate.instant('ADMIN.RECITATIONS.TRACKS.MESSAGES.DELETE_OK')
                );
                this.afterTracksDeleted(1);
                resolve();
              },
              error: (err: unknown) => {
                this.message.error(
                  resolveApiErrorMessage(
                    err,
                    { fallbackKey: 'ADMIN.RECITATIONS.TRACKS.MESSAGES.DELETE_ERROR' },
                    this.translate
                  )
                );
                resolve(false);
              },
            });
        }),
    });
  }

  private patchUploadRow(filename: string, patch: Partial<RecitationTrackUploadRowState>): void {
    this.uploadRows.update((rows) =>
      rows.map((r) => (r.filename === filename ? { ...r, ...patch } : r))
    );
  }

  rowStatusLabel(row: RecitationTrackUploadRowState): string {
    if (row.phase === 'pending_validation' || this.validateLoading()) {
      return this.translate.instant('ADMIN.RECITATIONS.TRACKS.STATUS.VALIDATING');
    }
    if (row.phase === 'invalid_validation') {
      return this.translate.instant('ADMIN.RECITATIONS.TRACKS.STATUS.INVALID');
    }
    if (row.phase === 'skipped_validation') {
      return this.translate.instant('ADMIN.RECITATIONS.TRACKS.STATUS.SKIPPED');
    }
    if (row.phase === 'ready') {
      return this.translate.instant('ADMIN.RECITATIONS.TRACKS.STATUS.READY');
    }
    if (row.phase === 'queued') {
      return this.translate.instant('ADMIN.RECITATIONS.TRACKS.STATUS.QUEUED');
    }
    if (row.phase === 'uploading') {
      return this.translate.instant('ADMIN.RECITATIONS.TRACKS.STATUS.UPLOADING');
    }
    if (row.phase === 'success') {
      return this.translate.instant('ADMIN.RECITATIONS.TRACKS.STATUS.DONE');
    }
    if (row.phase === 'failed') {
      return this.translate.instant('ADMIN.RECITATIONS.TRACKS.STATUS.FAILED');
    }
    if (row.phase === 'cancelled') {
      return this.translate.instant('ADMIN.RECITATIONS.TRACKS.STATUS.CANCELLED');
    }
    return '';
  }

  galleryAssetUrl(): string {
    const id = this.recitation()?.id;
    return id ? `/gallery/asset/${id}` : '';
  }

  onViewOnGalleryClick(): void {
    const rec = this.recitation();
    if (!rec?.id) return;
    this.ga.trackEvent('view_on_gallery', { asset_id: rec.id, source: 'recitation_detail' });
  }

  reciterRouterLink(): string[] {
    const reciterSlug = this.recitation()?.reciter?.slug;
    return reciterSlug ? ['/admin/reciters', reciterSlug] : [];
  }

  onEdit(): void {
    void this.router.navigate(['/admin/recitations', this.slug, 'edit']);
  }

  onDelete(): void {
    const name =
      this.recitation()?.name_ar ?? this.translate.instant('ADMIN.RECITATIONS.DELETE.DEFAULT_NAME');
    this.modal.confirm({
      nzTitle: this.translate.instant('ADMIN.RECITATIONS.DELETE.CONFIRM_TITLE'),
      nzContent: this.translate.instant('ADMIN.RECITATIONS.DELETE.CONFIRM_BODY', { name }),
      nzOkText: this.translate.instant('ADMIN.RECITATIONS.DELETE.OK'),
      nzOkType: 'primary',
      nzOkDanger: true,
      nzCancelText: this.translate.instant('ADMIN.RECITATIONS.DELETE.CANCEL'),
      nzDirection: this.translate.currentLang === 'ar' ? 'rtl' : 'ltr',
      nzOnOk: () =>
        this.recitationsService.delete(this.slug).subscribe({
          next: () => {
            this.message.success(
              this.translate.instant('ADMIN.RECITATIONS.MESSAGES.DELETE_SUCCESS')
            );
            void this.router.navigate(['/admin/recitations']);
          },
          // The error interceptor already shows the backend's reason; handling the error
          // here keeps a refused delete from surfacing as an unhandled error.
          error: () => undefined,
        }),
    });
  }

  getLicenseColor(license: string): string {
    return this.licensesColors[license as keyof typeof LicensesColors] ?? '#8c8c8c';
  }

  maddLabel(level: MaddLevel | null | undefined): string {
    if (level === MaddLevel.TWASSUT) {
      return this.translate.instant('ADMIN.RECITATIONS.FILTERS.MADD_TWASSUT');
    }
    if (level === MaddLevel.QASR) {
      return this.translate.instant('ADMIN.RECITATIONS.FILTERS.MADD_QASR');
    }
    return '';
  }

  meemLabel(b: MeemBehavior | null | undefined): string {
    if (b === MeemBehavior.SILAH) {
      return this.translate.instant('ADMIN.RECITATIONS.FORM.MEEM_WASL_LONG');
    }
    if (b === MeemBehavior.SKOUN) {
      return this.translate.instant('ADMIN.RECITATIONS.FILTERS.MEEM_SKOUN');
    }
    return '';
  }

  formatDurationMs(ms: number | null | undefined): string {
    if (ms == null || ms <= 0) return this.translate.instant('COMMON.EM_DASH');
    const totalSec = Math.round(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }

  formatBytes(n: number | null | undefined): string {
    if (n == null || n <= 0) return this.translate.instant('COMMON.EM_DASH');
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }
}
