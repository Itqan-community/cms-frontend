import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  Input,
  OnInit,
  TemplateRef,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  type AbstractControl,
  FormBuilder,
  FormsModule,
  ReactiveFormsModule,
  type ValidationErrors,
  type ValidatorFn,
  Validators,
} from '@angular/forms';
import { NgIcon } from '@ng-icons/core';
import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzGridModule } from 'ng-zorro-antd/grid';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import {
  type Observable,
  Subject,
  debounceTime,
  distinctUntilChanged,
  finalize,
  forkJoin,
  map,
  takeUntil,
} from 'rxjs';
import {
  PORTAL_PERMISSIONS,
  type PortalPermissionCode,
} from '../../constants/portal-permission.constants';
import type { AssetLanguage, ContentChange } from '../../models/asset-content.models';
import type { AiTranslateCategory } from '../../services/ai-translate.service';
import type {
  AssetVersion,
  AssetVersionParentKind,
  ImportColumnMapping,
  VersionBump,
} from '../../models/asset-versions.models';
import { resolveApiErrorMessage } from '../../../../shared/utils/api-error-resolver.util';
import { AdminAuthService } from '../../services/admin-auth.service';
import { AssetContentService } from '../../services/asset-content.service';
import { AssetVersionsService } from '../../services/asset-versions.service';
import { LastActiveLanguageService } from '../../services/last-active-language.service';
import { localizedLanguageName } from '../../utils/iso-639.util';
import { isVersionNumber } from '../../utils/version-number.util';
import { AiTranslateVersionTextComponent } from '../ai-translate-version-text/ai-translate-version-text.component';
import { AdminTablePaginationComponent } from '../admin-table-pagination/admin-table-pagination.component';
import { AdminTitleCountComponent } from '../admin-title-count/admin-title-count.component';
import { ContentChangesComponent } from '../content-changes/content-changes.component';
import { CsvTemplateDownloadComponent } from '../csv-template-download/csv-template-download.component';
import { ImportColumnMappingComponent } from '../import-column-mapping/import-column-mapping.component';
import { UniversalAssetPreviewerComponent } from '../universal-asset-previewer/universal-asset-previewer.component';
import { VersionNumberFieldComponent } from '../version-number-field/version-number-field.component';
import {
  type VersionText,
  hasVersionSummary,
  localizedVersionText,
  trimVersionText,
} from '../../utils/version-text.util';

const DEFAULT_PAGE_SIZE = 10;
/** Diff rows per request — the API's maximum, so large diffs need few round trips. */
const DIFF_PAGE_SIZE = 1000;

/** Translations/tafsirs: the summary is required in at least one language. */
const summaryInEitherLanguage: ValidatorFn = (group: AbstractControl): ValidationErrors | null =>
  hasVersionSummary(group.value) ? null : { summaryRequired: true };

/** Upload/replace rejections that have a more helpful message than the generic save error. */
const SAVE_ERROR_KEYS: Record<string, string> = {
  content_file_unparseable: 'ADMIN.VERSION_PUBLISHING.FILE_UNPARSEABLE_ERROR',
  version_is_published: 'ADMIN.VERSION_PUBLISHING.VERSION_IS_PUBLISHED_ERROR',
  version_number_required: 'ADMIN.COMMON.VERSION_NUMBER.ERR_REQUIRED',
  version_number_invalid: 'ADMIN.COMMON.VERSION_NUMBER.START_INVALID',
};

/** Publish rejections with a more helpful message than the generic error. */
const PUBLISH_ERROR_KEYS: Record<string, string> = {
  version_not_approved: 'ADMIN.VERSION_PUBLISHING.NOT_APPROVED_ERROR',
  // The list said this was not a rollback, but another version was published meanwhile.
  rollback_reason_required: 'ADMIN.VERSION_PUBLISHING.ROLLBACK_REASON_REQUIRED',
};

/** Package-availability rejections with a more helpful message than the generic error. */
const PACKAGE_ERROR_KEYS: Record<string, string> = {
  version_is_served: 'ADMIN.PACKAGE_AVAILABILITY.VERSION_IS_SERVED_ERROR',
  version_not_removed: 'ADMIN.PACKAGE_AVAILABILITY.VERSION_NOT_REMOVED_ERROR',
};

/**
 * Version management is gated per asset type: the backend `PermissionChoice` set has no
 * catalogue-wide code, so each kind maps to its own update/delete permission.
 */
const VERSION_PERMISSIONS: Record<
  AssetVersionParentKind,
  { mutate: PortalPermissionCode; delete: PortalPermissionCode }
> = {
  text: {
    mutate: PORTAL_PERMISSIONS.PORTAL_UPDATE_TEXT_ASSET,
    delete: PORTAL_PERMISSIONS.PORTAL_DELETE_TEXT_ASSET,
  },
  mushaf: {
    mutate: PORTAL_PERMISSIONS.PORTAL_UPDATE_MUSHAF,
    delete: PORTAL_PERMISSIONS.PORTAL_DELETE_MUSHAF,
  },
  font: {
    mutate: PORTAL_PERMISSIONS.PORTAL_UPDATE_FONT,
    delete: PORTAL_PERMISSIONS.PORTAL_DELETE_FONT,
  },
  program: {
    mutate: PORTAL_PERMISSIONS.PORTAL_UPDATE_PROGRAM,
    delete: PORTAL_PERMISSIONS.PORTAL_DELETE_PROGRAM,
  },
};

@Component({
  selector: 'app-asset-versions-manager',
  standalone: true,
  imports: [
    DatePipe,
    CsvTemplateDownloadComponent,
    ImportColumnMappingComponent,
    ReactiveFormsModule,
    TranslateModule,
    NgIcon,
    FormsModule,
    NzButtonModule,
    NzCheckboxModule,
    NzFormModule,
    NzGridModule,
    NzInputModule,
    NzModalModule,
    NzSelectModule,
    AdminTitleCountComponent,
    AdminTablePaginationComponent,
    NzSpinModule,
    NzTableModule,
    NzToolTipModule,
    UniversalAssetPreviewerComponent,
    ContentChangesComponent,
    RouterLink,
    VersionNumberFieldComponent,
    AiTranslateVersionTextComponent,
  ],
  templateUrl: './asset-versions-manager.component.html',
  styleUrl: './asset-versions-manager.component.less',
})
export class AssetVersionsManagerComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly assetVersionsService = inject(AssetVersionsService);
  private readonly assetContentService = inject(AssetContentService);
  private readonly message = inject(NzMessageService);
  private readonly modal = inject(NzModalService);
  readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly adminAuth = inject(AdminAuthService);
  private readonly lastLanguage = inject(LastActiveLanguageService);
  private readonly search$ = new Subject<string>();
  /** Emits to abort the in-flight create/update HTTP request (unsubscribe → browser abort). */
  private readonly cancelInFlightSubmit$ = new Subject<void>();
  /** Emits to abort the in-flight versions request, so a slower earlier response
   *  can never overwrite the list of the language/page now selected. */
  private readonly cancelInFlightList$ = new Subject<void>();
  /** Emits to abort preview requests. */
  private readonly cancelPreview$ = new Subject<void>();

  /** Parent asset kind — drives API paths. */
  @Input({ required: true }) kind!: AssetVersionParentKind;
  /** Slug from route (tafsir or translation). */
  @Input({ required: true }) slug!: string;
  /** i18n prefix for panel strings, e.g. ADMIN.TEXT_ASSETS.DETAIL.VERSIONS */
  @Input({ required: true }) i18nPrefix!: string;
  /** i18n key for section heading (existing VERSIONS_TITLE). */
  @Input({ required: true }) sectionTitleKey!: string;
  /** Parent asset id (required by portal multipart body). */
  @Input({ required: true }) assetId!: number;
  /** Asset English name — used to name exported files (falls back to the slug). */
  @Input() assetNameEn?: string;

  readonly list = signal<AssetVersion[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);

  /** Expanded commit's diff panel state. */
  readonly expandedId = signal<number | null>(null);
  readonly diffLoading = signal(false);
  /** Set when the diff request failed, so the panel says so instead of
   *  reporting the empty diff as "no changes". */
  readonly diffError = signal(false);
  /** The first page is shown; the rest of a large diff is still arriving. */
  readonly diffLoadingMore = signal(false);
  readonly diff = signal<ContentChange[]>([]);

  /** Preview modal state. */
  readonly previewModalVisible = signal(false);
  readonly previewDiffLoading = signal(false);
  readonly previewOriginalText = signal<string | null>(null);
  readonly previewModifiedText = signal<string | null>(null);
  readonly previewVersion = signal<AssetVersion | null>(null);
  readonly previewPreviousVersion = signal<AssetVersion | null>(null);

  /** Multi-language assets (translations/tafsirs) let the versions be filtered by language. */
  readonly languages = signal<AssetLanguage[]>([]);
  readonly selectedLanguage = signal<string | null>(null);
  /** Localized language name for the current UI language (e.g. fr → "الفرنسية"). */
  readonly langName = (code: string): string =>
    localizedLanguageName(code, this.translate.currentLang || 'en');

  /** The currently selected language rendition (source or translation). */
  readonly selectedLanguageObj = computed(() =>
    this.languages().find((l) => l.language === this.selectedLanguage())
  );
  /** Every language, the source included, can be shown to or hidden from consumers. */
  readonly canToggleAvailability = computed(
    () => this.canMutateVersions() && this.selectedLanguageObj() !== undefined
  );
  readonly selectedLangAvailable = computed(
    () => this.selectedLanguageObj()?.is_available ?? false
  );
  readonly togglingAvailability = signal(false);
  readonly pageSize = signal(DEFAULT_PAGE_SIZE);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly downloadingId = signal<number | null>(null);
  readonly restoringId = signal<number | null>(null);
  readonly publishingId = signal<number | null>(null);
  /** Version a remove request is in flight for. */
  readonly removingId = signal<number | null>(null);
  /** Version an undo-removal request is in flight for. */
  readonly reinstatingId = signal<number | null>(null);
  /** Reason typed in the rollback / remove / undo-removal dialog. */
  readonly packageReason = signal('');
  /** Which action the reason dialog is for: its hint explains that action's effect. */
  readonly packageDialog = signal<'rollback' | 'remove' | 'reinstate'>('rollback');
  readonly packageDialogBody = {
    rollback: 'ADMIN.VERSION_PUBLISHING.ROLLBACK_BODY',
    remove: 'ADMIN.PACKAGE_AVAILABILITY.REMOVE_BODY',
    reinstate: 'ADMIN.PACKAGE_AVAILABILITY.REINSTATE_BODY',
  } as const;
  @ViewChild('packageReasonTpl', { static: true }) packageReasonTpl!: TemplateRef<unknown>;
  readonly searchTerm = signal('');
  readonly selectedFileName = signal<string | null>(null);
  private selectedFile: File | null = null;
  /** Text assets: the picked file, whose columns are matched to the asset's fields. */
  readonly importFile = signal<File | null>(null);
  /** Columns the user mapped by hand (null: the file's headers are used). */
  private columnMapping: ImportColumnMapping | null = null;
  /** False until the file's columns cover the asset's required fields. */
  readonly columnsReady = signal(true);

  /** Create/edit popup visibility. */
  readonly versionModalOpen = signal(false);
  /** Full i18n key for modal title (set when opening). */
  readonly versionModalTitleKey = signal('');
  readonly modalMode = signal<'create' | 'edit'>('create');
  readonly editingId = signal<number | null>(null);
  /** Language chosen for a newly uploaded version (translations/tafsirs). */
  readonly versionLanguage = signal<string | null>(null);
  /** A language-aware upload needs a language; the list may still be loading or have failed. */
  readonly missingVersionLanguage = computed(
    () => this.modalMode() === 'create' && this.supportsLanguages() && !this.versionLanguage()
  );

  /** Translations/tafsirs: the language's latest version number, which the new
   *  upload's number derives from (null when it will be the language's first). */
  readonly latestNumber = signal<string | null>(null);
  readonly latestNumberLoading = signal(false);
  /** The lookup failed: the number can't be derived, so uploading is blocked. */
  readonly latestNumberError = signal(false);
  /** Emits to drop a lookup that a newer language choice (or closing the modal) replaced. */
  private readonly cancelLatestLookup$ = new Subject<void>();
  readonly versionStart = signal('');
  readonly versionBump = signal<VersionBump>('minor');
  /** Reviewers uploading a version can approve its changes on upload. */
  readonly preApproved = signal(false);
  /** Mushafs/fonts: publish the upload right away (users who can publish). */
  readonly publishNow = signal(true);
  /** The edited version's number — shown, never editable. */
  readonly editingNumber = signal<string | null>(null);
  /** Upload can't be numbered yet: still looking up the latest number, or a first
   *  version without a valid starting number. */
  readonly versionNumberIncomplete = computed(
    () =>
      this.modalMode() === 'create' &&
      this.numbered() &&
      (this.latestNumberLoading() ||
        this.latestNumberError() ||
        (this.latestNumber() === null && !isVersionNumber(this.versionStart())))
  );

  /** Restore confirmation: the restored version and its new number. */
  @ViewChild('restoreContentTpl', { static: true }) restoreContentTpl!: TemplateRef<unknown>;
  readonly restoreRow = signal<AssetVersion | null>(null);
  readonly restoreLatest = signal<string | null>(null);
  readonly restoreBump = signal<VersionBump>('minor');
  /** The asset's columns were reordered since that language's last version: major only. */
  readonly restoreRequiresMajor = signal(false);

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required]],
    // Translations/tafsirs: name and summary per language (summary in at least one).
    label_en: [''],
    label_ar: [''],
    summary_en: [''],
    summary_ar: [''],
    // Other kinds: a single summary.
    summary: ['', [Validators.required]],
  });

  /** The version's name and summary as typed, for "Translate to English". */
  readonly typedText = toSignal(this.form.valueChanges.pipe(map(() => this.typedVersionText())), {
    initialValue: this.typedVersionText(),
  });

  /** The translate endpoint's category for this asset kind (prompt wording only). */
  aiCategory(): AiTranslateCategory {
    return this.kind === 'mushaf' || this.kind === 'font' ? this.kind : 'text';
  }

  /** Sets the English name/summary the AI translated. */
  applyTranslation(values: Partial<VersionText>): void {
    this.form.patchValue(values);
    for (const key of Object.keys(values) as (keyof VersionText)[]) {
      this.form.controls[key].markAsDirty();
    }
  }

  private typedVersionText(): VersionText {
    const { label_en, label_ar, summary_en, summary_ar } = this.form.getRawValue();
    return { label_en, label_ar, summary_en, summary_ar };
  }

  /** Admin route segment of the parent asset list (e.g. `text-assets`). */
  listSegment(): string {
    return this.kind === 'text' ? 'text-assets' : `${this.kind}s`;
  }

  /** Only text assets carry per-language content/versions. */
  supportsLanguages(): boolean {
    return this.kind === 'text';
  }

  /** Translations, tafsirs, mushafs and fonts: `name` is a server-issued version number
   *  and `label` the version name (the package registry only installs numbered versions).
   *  Other kinds keep a free-text, editable `name`. */
  numbered(): boolean {
    return this.supportsLanguages() || this.kind === 'mushaf' || this.kind === 'font';
  }

  ngOnInit(): void {
    if (this.numbered()) {
      this.form.controls.name.clearValidators();
      this.form.controls.name.updateValueAndValidity();
      this.form.controls.summary.clearValidators();
      this.form.controls.summary.updateValueAndValidity();
      this.form.addValidators(summaryInEitherLanguage);
      this.form.updateValueAndValidity();
    }
    this.search$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((term) => {
        this.searchTerm.set(term);
        this.page.set(1);
        this.loadList();
      });
    if (this.supportsLanguages()) {
      this.loadLanguages();
    } else {
      this.loadList();
    }
  }

  /** Load the asset's languages, restoring the last-active one (else the source),
   *  then load its versions. */
  private loadLanguages(): void {
    this.assetContentService
      .listLanguages(this.kind, this.slug)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (langs) => {
          this.languages.set(langs);
          if (langs.length === 0) {
            this.selectedLanguage.set(null);
            this.versionLanguage.set(null);
            this.loadList();
            return;
          }
          const stored = this.lastLanguage.get(this.kind, this.slug);
          const remembered = stored && langs.some((l) => l.language === stored) ? stored : null;
          // The source language, not whatever the API happened to list first: a response that
          // returns a translation ahead of the source would otherwise pick that translation as
          // both the version filter and the upload default.
          const fallback = langs.find((l) => l.is_source) ?? langs[0];
          const defaultLang = remembered ?? fallback.language;
          this.selectedLanguage.set(defaultLang);
          this.versionLanguage.set(defaultLang);
          this.loadList();
        },
        error: () => {
          this.languages.set([]);
          this.selectedLanguage.set(null);
          this.versionLanguage.set(null);
          this.loadList();
        },
      });
  }

  onLanguageChange(lang: string): void {
    if (this.selectedLanguage() === lang) return;
    this.selectedLanguage.set(lang);
    this.versionLanguage.set(lang);
    this.lastLanguage.set(this.kind, this.slug, lang);
    this.page.set(1);
    this.loadList();
  }

  onSearchInput(value: string): void {
    this.search$.next(value);
  }

  loadList(): void {
    if (!this.slug) return;
    this.cancelInFlightList$.next();
    this.loading.set(true);
    this.assetVersionsService
      .list(this.kind, this.slug, {
        page: this.page(),
        page_size: this.pageSize(),
        search: this.searchTerm() || undefined,
        language: this.supportsLanguages() ? this.selectedLanguage() || undefined : undefined,
      })
      .pipe(takeUntil(this.cancelInFlightList$), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.list.set(res.results);
          this.total.set(res.count);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.message.error(this.translate.instant(`${this.i18nPrefix}.MESSAGES.LOAD_ERROR`));
        },
      });
  }

  onPageChange(p: number): void {
    this.page.set(p);
    this.loadList();
  }

  onPageSizeChange(size: number): void {
    this.pageSize.set(size);
    this.page.set(1);
    this.loadList();
  }

  /** Uploading, replacing a file and restoring change the text. Text assets have
   *  their own content permission; other kinds use their update one. */
  canEditContent(): boolean {
    return this.kind === 'text'
      ? this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_EDIT_TEXT_ASSET_CONTENT)
      : this.canMutateVersions();
  }

  openCreateModal(): void {
    if (!this.canEditContent()) {
      return;
    }
    this.modalMode.set('create');
    this.editingId.set(null);
    this.form.reset({
      name: '',
      label_en: '',
      label_ar: '',
      summary: '',
      summary_en: '',
      summary_ar: '',
    });
    this.clearFile();
    this.preApproved.set(false);
    this.publishNow.set(true);
    // Default the upload to the language currently being viewed, else the source.
    const source = this.languages().find((l) => l.is_source) ?? this.languages()[0];
    this.onVersionLanguageChange(this.selectedLanguage() ?? source?.language ?? null);
    this.versionModalTitleKey.set(`${this.i18nPrefix}.MODAL_TITLE_CREATE`);
    this.versionModalOpen.set(true);
  }

  openEditModal(row: AssetVersion): void {
    if (!this.canMutateVersions()) {
      return;
    }
    this.modalMode.set('edit');
    this.editingId.set(row.id);
    this.form.patchValue({
      name: row.name,
      label_en: row.label_en ?? '',
      label_ar: row.label_ar ?? '',
      summary: row.summary ?? '',
      summary_en: row.summary_en ?? '',
      summary_ar: row.summary_ar ?? '',
    });
    this.editingNumber.set(row.name);
    this.clearFile();
    this.versionModalTitleKey.set(`${this.i18nPrefix}.MODAL_TITLE_EDIT`);
    this.versionModalOpen.set(true);
  }

  /** Choose the upload's language and look up the number its next version follows
   *  (single-language kinds pass null: their one sequence). */
  onVersionLanguageChange(language: string | null): void {
    this.versionLanguage.set(language);
    this.versionStart.set('');
    this.versionBump.set('minor');
    this.cancelLatestLookup();
    if (!this.numbered() || (this.supportsLanguages() && !language)) return;
    this.latestNumberLoading.set(true);
    this.assetVersionsService
      .latestNumber(this.kind, this.slug, language)
      .pipe(takeUntil(this.cancelLatestLookup$), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (latest) => {
          this.latestNumber.set(latest);
          this.latestNumberLoading.set(false);
        },
        error: () => {
          this.latestNumberError.set(true);
          this.latestNumberLoading.set(false);
          this.message.error(this.translate.instant(`${this.i18nPrefix}.MESSAGES.LOAD_ERROR`));
        },
      });
  }

  /** Drop any in-flight lookup and forget its result. */
  private cancelLatestLookup(): void {
    this.cancelLatestLookup$.next();
    this.latestNumber.set(null);
    this.latestNumberLoading.set(false);
    this.latestNumberError.set(false);
  }

  onVersionModalVisibleChange(visible: boolean): void {
    this.versionModalOpen.set(visible);
    if (!visible) {
      this.abortInFlightSave();
      this.resetModalFormState();
    }
  }

  closeVersionModal(): void {
    this.abortInFlightSave();
    this.versionModalOpen.set(false);
    this.resetModalFormState();
  }

  /** Unsubscribes active save request so Angular HttpClient aborts the network call. */
  private abortInFlightSave(): void {
    this.cancelInFlightSubmit$.next();
  }

  private resetModalFormState(): void {
    this.editingId.set(null);
    this.editingNumber.set(null);
    this.cancelLatestLookup();
    this.form.reset({
      name: '',
      label_en: '',
      label_ar: '',
      summary: '',
      summary_en: '',
      summary_ar: '',
    });
    this.clearFile();
    this.preApproved.set(false);
  }

  onPickFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file) return;
    this.selectedFile = file;
    this.selectedFileName.set(file.name);
    this.columnMapping = null;
    this.importFile.set(this.kind === 'text' ? file : null);
  }

  clearFile(): void {
    this.selectedFile = null;
    this.selectedFileName.set(null);
    this.columnMapping = null;
    this.importFile.set(null);
    this.columnsReady.set(true);
  }

  onColumnMappingChange(mapping: ImportColumnMapping | null): void {
    this.columnMapping = mapping;
  }

  submit(): void {
    const creating = this.editingId() == null;
    if (creating ? !this.canEditContent() : !this.canMutateVersions()) {
      return;
    }
    if (this.form.invalid) {
      Object.values(this.form.controls).forEach((c) => {
        c.markAsDirty();
        c.updateValueAndValidity({ onlySelf: true });
      });
      return;
    }
    const id = this.editingId();
    if (id == null && !this.selectedFile) {
      this.message.warning(this.translate.instant(`${this.i18nPrefix}.MESSAGES.FILE_REQUIRED`));
      return;
    }
    if (id == null && this.supportsLanguages() && !this.versionLanguage()) {
      this.message.warning(this.translate.instant(`${this.i18nPrefix}.MESSAGES.LANGUAGE_REQUIRED`));
      return;
    }
    if (this.versionNumberIncomplete() || !this.columnsReady()) {
      return;
    }

    const { name, label_en, label_ar, summary, summary_en, summary_ar } = this.form.getRawValue();
    const payload = {
      asset_id: this.assetId,
      ...(this.numbered()
        ? {
            ...trimVersionText({ label_en, label_ar, summary_en, summary_ar }),
            // The number is issued by the server: only how to derive it is sent.
            ...(creating && this.latestNumber() === null
              ? { version_number: this.versionStart().trim() }
              : {}),
            ...(creating ? { bump: this.versionBump() } : {}),
          }
        : { name, summary }),
      file: this.selectedFile ?? undefined,
      column_mapping: this.selectedFile ? this.columnMapping : null,
      // Language only applies when creating a new (uploaded) version.
      language:
        creating && this.supportsLanguages() ? (this.versionLanguage() ?? undefined) : undefined,
      ...(creating && this.canReview() && this.preApproved() ? { pre_approved: true } : {}),
      ...(creating && this.stagesUploads()
        ? { publish: this.canPublish() && this.publishNow() }
        : {}),
    };

    // Abort any previous in-flight save (e.g. double submit).
    this.abortInFlightSave();
    this.saving.set(true);

    const req$ =
      id == null
        ? this.assetVersionsService.create(this.kind, this.slug, payload)
        : this.assetVersionsService.update(this.kind, this.slug, id, payload);

    req$
      .pipe(
        takeUntil(this.cancelInFlightSubmit$),
        finalize(() => this.saving.set(false))
      )
      .subscribe({
        next: () => {
          const msgKey =
            id == null
              ? `${this.i18nPrefix}.MESSAGES.CREATE_SUCCESS`
              : `${this.i18nPrefix}.MESSAGES.UPDATE_SUCCESS`;
          this.message.success(this.translate.instant(msgKey));
          this.closeVersionModalWithoutCancelEmit();
          if (id == null && this.supportsLanguages() && this.versionLanguage()) {
            const targetLang = this.versionLanguage()!;
            if (targetLang !== this.selectedLanguage()) {
              this.selectedLanguage.set(targetLang);
              this.lastLanguage.set(this.kind, this.slug, targetLang);
              this.page.set(1);
            }
          }
          this.loadList();
        },
        error: (err: unknown) => {
          if (err instanceof HttpErrorResponse && err.status === 0) return;
          const errorName = err instanceof HttpErrorResponse ? err.error?.error_name : undefined;
          const fallbackKey =
            SAVE_ERROR_KEYS[errorName as string] ?? `${this.i18nPrefix}.MESSAGES.SAVE_ERROR`;
          this.message.error(resolveApiErrorMessage(err, { fallbackKey }, this.translate));
        },
      });
  }

  /** Close modal after success without re-emitting cancel (save already finished). */
  private closeVersionModalWithoutCancelEmit(): void {
    this.versionModalOpen.set(false);
    this.resetModalFormState();
  }

  deleteRow(row: AssetVersion): void {
    // A blocked button stays focusable (aria-disabled) so its reason can be read.
    if (!this.canDeleteVersions() || row.delete_blocked_reason) {
      return;
    }
    const dir = this.translate.currentLang === 'ar' ? 'rtl' : 'ltr';
    // Only a language's first and only version can be deleted while published, and
    // deleting it unpublishes the language, so say so before the publisher accepts.
    const unpublishes = !!row.is_published;
    this.modal.confirm({
      nzTitle: this.translate.instant(
        unpublishes
          ? 'ADMIN.VERSION_PUBLISHING.DELETE_PUBLISHED_TITLE'
          : `${this.i18nPrefix}.DELETE_CONFIRM_TITLE`
      ),
      nzContent: this.translate.instant(
        unpublishes
          ? 'ADMIN.VERSION_PUBLISHING.DELETE_PUBLISHED_BODY'
          : `${this.i18nPrefix}.DELETE_CONFIRM_BODY`,
        { name: row.name }
      ),
      nzOkText: this.translate.instant(
        unpublishes
          ? 'ADMIN.VERSION_PUBLISHING.DELETE_PUBLISHED_OK'
          : `${this.i18nPrefix}.DELETE_OK`
      ),
      nzOkType: 'primary',
      nzOkDanger: true,
      nzCancelText: this.translate.instant('ADMIN.COMMON.CANCEL'),
      nzDirection: dir,
      nzOnOk: () =>
        new Promise<false | void>((resolve) => {
          this.assetVersionsService.delete(this.kind, this.slug, row.id, unpublishes).subscribe({
            next: () => {
              this.message.success(
                this.translate.instant(`${this.i18nPrefix}.MESSAGES.DELETE_SUCCESS`)
              );
              if (this.versionModalOpen() && this.editingId() === row.id) {
                this.closeVersionModal();
              }
              this.loadList();
              resolve();
            },
            error: (err: unknown) => {
              this.message.error(
                resolveApiErrorMessage(
                  err,
                  { fallbackKey: `${this.i18nPrefix}.MESSAGES.DELETE_ERROR` },
                  this.translate
                )
              );
              if (
                err instanceof HttpErrorResponse &&
                err.error?.error_name === 'unpublish_not_confirmed'
              ) {
                // Published since the list loaded: reload so a new attempt warns first.
                this.loadList();
                resolve();
                return;
              }
              resolve(false);
            },
          });
        }),
    });
  }

  /** Preview modal handlers. */
  openPreview(row: AssetVersion): void {
    this.cancelPreview$.next();
    this.previewVersion.set(row);
    this.previewPreviousVersion.set(null);
    this.previewOriginalText.set(null);
    this.previewModifiedText.set(null);
    this.previewModalVisible.set(true);

    this.assetVersionsService
      .listAll(this.kind, this.slug)
      .pipe(takeUntil(this.cancelPreview$), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const versions = response.results;
          const previousVersion = this.findPreviousVersion(row, versions);
          this.previewPreviousVersion.set(previousVersion);

          if (
            !previousVersion ||
            !row.file_url ||
            !this.isTextPreviewable(row.file_url) ||
            !previousVersion.file_url ||
            !this.isTextPreviewable(previousVersion.file_url)
          ) {
            this.previewDiffLoading.set(false);
            return;
          }

          this.loadTextDiff(row, previousVersion);
        },
        error: () => {
          this.previewDiffLoading.set(false);
        },
      });
  }

  closePreview(): void {
    this.cancelPreview$.next();
    this.previewModalVisible.set(false);
    this.previewDiffLoading.set(false);
    this.previewOriginalText.set(null);
    this.previewModifiedText.set(null);
    this.previewVersion.set(null);
    this.previewPreviousVersion.set(null);
  }

  private findPreviousVersion(
    current: AssetVersion,
    versions: AssetVersion[]
  ): AssetVersion | null {
    const orderedVersions = [...versions].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    const currentIndex = orderedVersions.findIndex((version) => version.id === current.id);
    if (currentIndex === -1 || currentIndex >= orderedVersions.length - 1) {
      return null;
    }
    return orderedVersions[currentIndex + 1] ?? null;
  }

  private loadTextDiff(current: AssetVersion, previous: AssetVersion): void {
    this.previewDiffLoading.set(true);
    forkJoin({
      original: this.http.get(previous.file_url!, { responseType: 'text' }),
      modified: this.http.get(current.file_url!, { responseType: 'text' }),
    })
      .pipe(takeUntil(this.cancelPreview$), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ original, modified }) => {
          this.previewOriginalText.set(original);
          this.previewModifiedText.set(modified);
          this.previewDiffLoading.set(false);
        },
        error: () => {
          this.previewOriginalText.set(null);
          this.previewModifiedText.set(null);
          this.previewDiffLoading.set(false);
        },
      });
  }

  private isTextPreviewable(fileUrl: string | null | undefined): boolean {
    if (!fileUrl) return false;
    const cleanUrl = fileUrl.split('?')[0].toLowerCase();
    return (
      cleanUrl.endsWith('.txt') ||
      cleanUrl.endsWith('.json') ||
      cleanUrl.endsWith('.xml') ||
      cleanUrl.endsWith('.csv') ||
      cleanUrl.endsWith('.md')
    );
  }

  /** Toggle a commit's diff panel, lazy-loading the diff on first expand. */
  toggleDiff(row: AssetVersion): void {
    if (this.expandedId() === row.id) {
      this.expandedId.set(null);
      return;
    }
    this.expandedId.set(row.id);
    this.diff.set([]);
    this.diffError.set(false);
    this.diffLoading.set(true);
    this.diffLoadingMore.set(false);
    this.loadAllVersionDiffs(row.id, 1, []);
  }

  private loadAllVersionDiffs(versionId: number, page: number, acc: ContentChange[]): void {
    this.assetContentService
      .versionDiff(this.kind, this.slug, versionId, page, DIFF_PAGE_SIZE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          if (this.expandedId() !== versionId) return;
          const merged = acc.concat(res.results);
          const more = merged.length < res.count && res.results.length > 0;
          // Show the first page at once and the full list when it is complete: a
          // first version lists every unit as added, which can be thousands of rows.
          // Updating only twice keeps the list's filter from resetting on every page.
          if (page === 1 || !more) {
            this.diff.set(merged);
          }
          this.diffLoading.set(false);
          this.diffLoadingMore.set(more);
          if (more) {
            this.loadAllVersionDiffs(versionId, page + 1, merged);
          }
        },
        error: () => {
          if (this.expandedId() === versionId) {
            this.diffLoading.set(false);
            this.diffLoadingMore.set(false);
            this.diffError.set(true);
          }
        },
      });
  }

  /** Mark the selected translation available (READY) or pending (DRAFT) to consumers. */
  toggleSelectedLanguageAvailability(): void {
    const lang = this.selectedLanguageObj();
    if (!lang || !this.canToggleAvailability() || this.togglingAvailability()) {
      return;
    }
    const next = !lang.is_available;
    this.togglingAvailability.set(true);
    this.assetContentService
      .setLanguageAvailability(this.kind, this.slug, lang.language, next)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.togglingAvailability.set(false);
          this.languages.update((langs) =>
            langs.map((l) => (l.language === updated.language ? updated : l))
          );
          this.message.success(
            this.translate.instant(
              next
                ? 'ADMIN.CONTENT_EDITOR.AVAILABILITY.MARKED_AVAILABLE'
                : 'ADMIN.CONTENT_EDITOR.AVAILABILITY.MARKED_PENDING'
            )
          );
        },
        error: (err: HttpErrorResponse) => {
          this.togglingAvailability.set(false);
          const name: string | undefined = err?.error?.error_name;
          const key = name ? `ADMIN.CONTENT_EDITOR.ERRORS.${name.toUpperCase()}` : '';
          const translated = key ? this.translate.instant(key) : '';
          this.message.error(
            translated && translated !== key
              ? translated
              : this.translate.instant('ADMIN.CONTENT_EDITOR.ERRORS.GENERIC')
          );
        },
      });
  }

  /** Restore a version as a new published version, making it the active one. */
  restoreVersion(row: AssetVersion): void {
    if (!this.canEditContent() || this.restoringId() !== null || !row.language) {
      return;
    }
    // The restored copy is a new version, numbered after its language's latest.
    this.restoringId.set(row.id);
    this.assetVersionsService
      .latestNumber(this.kind, this.slug, row.language)
      .pipe(
        finalize(() => this.restoringId.set(null)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (latest) => {
          this.restoreRow.set(row);
          this.restoreLatest.set(latest);
          this.restoreBump.set('minor');
          this.restoreRequiresMajor.set(false);
          this.confirmRestore(row);
        },
        error: () => this.message.error(this.translate.instant(this.t('MESSAGES.RESTORE_ERROR'))),
      });
  }

  private confirmRestore(row: AssetVersion): void {
    this.modal.confirm({
      nzTitle: this.translate.instant(this.t('RESTORE_CONFIRM_TITLE')),
      nzContent: this.restoreContentTpl,
      nzOkText: this.translate.instant(this.t('RESTORE_OK')),
      nzCancelText: this.translate.instant('ADMIN.COMMON.CANCEL'),
      nzDirection: this.modalDirection(),
      nzOnOk: () =>
        new Promise<false | void>((resolve) => {
          this.restoringId.set(row.id);
          this.assetContentService
            .restoreVersion(this.kind, this.slug, row.id, this.restoreBump())
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
              next: () => {
                this.restoringId.set(null);
                this.message.success(this.translate.instant(this.t('MESSAGES.RESTORE_SUCCESS')));
                this.page.set(1);
                this.loadList();
                resolve();
              },
              error: (err: HttpErrorResponse) => {
                this.restoringId.set(null);
                if (err?.error?.error_name === 'major_bump_required') {
                  // Keep the dialog open on a major version and say why.
                  this.restoreRequiresMajor.set(true);
                  this.restoreBump.set('major');
                  resolve(false);
                  return;
                }
                this.message.error(this.translate.instant(this.t('MESSAGES.RESTORE_ERROR')));
                resolve(false);
              },
            });
        }),
    });
  }

  /** Make a fully approved version the one consumers see for its language. */
  publishVersion(row: AssetVersion): void {
    if (!this.canPublish() || !this.publishable(row) || this.publishingId() !== null) {
      return;
    }
    // Going back to an earlier version needs a reason: the quran-pm CLI shows it to projects
    // still locked to a version this rolls back past.
    const rollsBack = row.publishing_rolls_back === true;
    this.packageReason.set('');
    this.packageDialog.set('rollback');
    this.modal.confirm({
      nzTitle: this.translate.instant(
        rollsBack
          ? 'ADMIN.VERSION_PUBLISHING.ROLLBACK_TITLE'
          : 'ADMIN.VERSION_PUBLISHING.CONFIRM_TITLE'
      ),
      nzContent: rollsBack
        ? this.packageReasonTpl
        : this.translate.instant('ADMIN.VERSION_PUBLISHING.CONFIRM_BODY', { name: row.name }),
      nzOkText: this.translate.instant('ADMIN.VERSION_PUBLISHING.CONFIRM_OK'),
      nzCancelText: this.translate.instant('ADMIN.COMMON.CANCEL'),
      nzDirection: this.modalDirection(),
      nzOnOk: () => {
        const reason = this.packageReason().trim();
        if (rollsBack && !reason) {
          this.message.warning(
            this.translate.instant('ADMIN.VERSION_PUBLISHING.ROLLBACK_REASON_REQUIRED')
          );
          return Promise.resolve(false);
        }
        return new Promise<false | void>((resolve) => {
          this.publishingId.set(row.id);
          const request$: Observable<unknown> = this.supportsLanguages()
            ? this.assetContentService.setPublishedVersion(
                this.kind,
                this.slug,
                row.id,
                rollsBack ? reason : ''
              )
            : this.assetVersionsService.setPublishedVersion(
                this.kind,
                this.slug,
                row.id,
                rollsBack ? reason : ''
              );
          request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: () => {
              this.publishingId.set(null);
              this.message.success(
                this.translate.instant('ADMIN.VERSION_PUBLISHING.PUBLISH_SUCCESS', {
                  name: row.name,
                })
              );
              this.loadList();
              resolve();
            },
            error: (err: HttpErrorResponse) => {
              this.publishingId.set(null);
              const key =
                PUBLISH_ERROR_KEYS[err.error?.error_name] ??
                'ADMIN.VERSION_PUBLISHING.PUBLISH_ERROR';
              this.message.error(this.translate.instant(key));
              // The list may be stale (e.g. a review was withdrawn meanwhile).
              this.loadList();
              resolve(false);
            },
          });
        });
      },
    });
  }

  /** Itqan admins: remove a version for good. A reason is required. */
  removeVersion(row: AssetVersion): void {
    if (!this.canRemove(row) || this.removingId() !== null) return;
    this.packageReason.set('');
    this.packageDialog.set('remove');
    this.modal.confirm({
      nzTitle: this.translate.instant('ADMIN.PACKAGE_AVAILABILITY.REMOVE_TITLE', {
        name: row.name,
      }),
      nzContent: this.packageReasonTpl,
      nzOkText: this.translate.instant('ADMIN.PACKAGE_AVAILABILITY.REMOVE_OK'),
      nzOkDanger: true,
      nzCancelText: this.translate.instant('ADMIN.COMMON.CANCEL'),
      nzDirection: this.modalDirection(),
      nzOnOk: () => {
        const reason = this.packageReason().trim();
        if (!reason) {
          this.message.warning(
            this.translate.instant('ADMIN.PACKAGE_AVAILABILITY.REMOVE_REASON_REQUIRED')
          );
          return Promise.resolve(false);
        }
        this.removingId.set(row.id);
        return new Promise<false | void>((resolve) => {
          this.assetVersionsService
            .removePackageVersion(row.id, reason)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
              next: () => {
                this.removingId.set(null);
                this.message.success(
                  this.translate.instant('ADMIN.PACKAGE_AVAILABILITY.REMOVE_SUCCESS', {
                    name: row.name,
                  })
                );
                this.loadList();
                resolve();
              },
              error: (err: HttpErrorResponse) => {
                this.removingId.set(null);
                const key =
                  PACKAGE_ERROR_KEYS[err.error?.error_name] ??
                  'ADMIN.PACKAGE_AVAILABILITY.ACTION_ERROR';
                this.message.error(this.translate.instant(key));
                this.loadList();
                resolve(false);
              },
            });
        });
      },
    });
  }

  /** Itqan admins: undo a removal. A reason is required; it is kept in the audit log. */
  reinstateVersion(row: AssetVersion): void {
    if (!this.canReinstate(row) || this.reinstatingId() !== null) return;
    this.packageReason.set('');
    this.packageDialog.set('reinstate');
    this.modal.confirm({
      nzTitle: this.translate.instant('ADMIN.PACKAGE_AVAILABILITY.REINSTATE_TITLE', {
        name: row.name,
      }),
      nzContent: this.packageReasonTpl,
      nzOkText: this.translate.instant('ADMIN.PACKAGE_AVAILABILITY.REINSTATE_OK'),
      nzCancelText: this.translate.instant('ADMIN.COMMON.CANCEL'),
      nzDirection: this.modalDirection(),
      nzOnOk: () => {
        const reason = this.packageReason().trim();
        if (!reason) {
          this.message.warning(
            this.translate.instant('ADMIN.PACKAGE_AVAILABILITY.REINSTATE_REASON_REQUIRED')
          );
          return Promise.resolve(false);
        }
        this.reinstatingId.set(row.id);
        return new Promise<false | void>((resolve) => {
          this.assetVersionsService
            .reinstatePackageVersion(row.id, reason)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
              next: () => {
                this.reinstatingId.set(null);
                this.message.success(
                  this.translate.instant('ADMIN.PACKAGE_AVAILABILITY.REINSTATE_SUCCESS', {
                    name: row.name,
                  })
                );
                this.loadList();
                resolve();
              },
              error: (err: HttpErrorResponse) => {
                this.reinstatingId.set(null);
                const key =
                  PACKAGE_ERROR_KEYS[err.error?.error_name] ??
                  'ADMIN.PACKAGE_AVAILABILITY.ACTION_ERROR';
                this.message.error(this.translate.instant(key));
                this.loadList();
                resolve(false);
              },
            });
        });
      },
    });
  }

  /** Download a version's content (CSV of its per-ayah entries, or its file). */
  downloadVersion(row: AssetVersion): void {
    if (this.downloadingId() !== null) {
      return;
    }
    // For assets that don't support per-ayah content (mushafs, fonts, programs),
    // download directly from file_url without attempting translation export.
    if (!this.supportsLanguages()) {
      if (row.file_url) {
        this.triggerDownload(row.file_url, this.exportBaseName(row));
      } else {
        this.message.error(this.translate.instant('ADMIN.CONTENT_EDITOR.ERRORS.GENERIC'));
      }
      return;
    }

    this.downloadingId.set(row.id);
    this.assetContentService
      .exportVersion(this.kind, this.slug, row.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          this.triggerDownload(url, `${this.exportBaseName(row)}.csv`);
          URL.revokeObjectURL(url);
          this.downloadingId.set(null);
        },
        error: () => {
          if (row.file_url) {
            this.triggerDownload(row.file_url, this.exportBaseName(row));
            this.downloadingId.set(null);
            return;
          }
          this.message.error(this.translate.instant('ADMIN.CONTENT_EDITOR.ERRORS.GENERIC'));
          this.downloadingId.set(null);
        },
      });
  }

  /** Exported file base name: {english name}-{language}-{version}, sanitized. */
  private exportBaseName(row: AssetVersion): string {
    const parts = [this.assetNameEn?.trim() || this.slug, row.language, row.name].filter(Boolean);
    return parts.join('-').replace(/\s+/g, '_');
  }

  private triggerDownload(href: string, filename: string): void {
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = filename;
    anchor.rel = 'noopener';
    anchor.click();
  }

  /** A version's name or summary in the UI language (translations/tafsirs), else its single summary. */
  versionText(ver: AssetVersion, field: 'label' | 'summary'): string {
    if (!this.numbered()) return field === 'summary' ? (ver.summary ?? '') : '';
    return localizedVersionText(ver, field, this.translate.currentLang);
  }

  truncate(text: string | null | undefined, max = 80): string {
    if (text == null || text === '') return this.translate.instant('COMMON.EM_DASH');
    const t = text.trim();
    if (t.length <= max) return t;
    return `${t.slice(0, max)}…`;
  }

  t(key: string): string {
    return `${this.i18nPrefix}.${key}`;
  }

  modalDirection(): 'rtl' | 'ltr' {
    return this.translate.currentLang === 'ar' ? 'rtl' : 'ltr';
  }

  canMutateVersions(): boolean {
    return this.adminAuth.hasPermission(VERSION_PERMISSIONS[this.kind].mutate);
  }

  /** Why the publish action is (un)available for a version. */
  publishTooltip(ver: AssetVersion): string {
    if (!this.canPublish()) return 'ADMIN.VERSION_PUBLISHING.TOOLTIP_NO_PERMISSION';
    return this.publishable(ver)
      ? 'ADMIN.VERSION_PUBLISHING.TOOLTIP_PUBLISH'
      : 'ADMIN.VERSION_PUBLISHING.TOOLTIP_NOT_APPROVED';
  }

  /** Translations/tafsirs publish only fully approved versions; mushafs/fonts have no review. */
  publishable(ver: AssetVersion): boolean {
    return !this.supportsLanguages() || ver.is_approved === true;
  }

  /** Kinds whose consumers get an explicitly published version. */
  supportsPublishing(): boolean {
    return this.supportsLanguages() || this.stagesUploads();
  }

  /** Mushafs/fonts: an upload is staged unless published right away. */
  stagesUploads(): boolean {
    return this.kind === 'mushaf' || this.kind === 'font';
  }

  /** Reviewers can jump from a version's pending count to its changes. */
  canReview(): boolean {
    return (
      this.supportsLanguages() &&
      this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_REVIEW_CONTENT)
    );
  }

  /** Choosing the consumer-visible version (translations, tafsirs, mushafs, fonts). */
  canPublish(): boolean {
    return (
      this.supportsPublishing() &&
      this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_PUBLISH_CONTENT)
    );
  }

  /** Tooltip for a version's CLI badge: what the status means, plus the reason given. */
  packageHint(ver: AssetVersion): string {
    const status = ver.package_status;
    if (!status) return '';
    const hint = this.translate.instant(`ADMIN.PACKAGE_AVAILABILITY.HINT.${status.toUpperCase()}`);
    const reason = status === 'removed' ? ver.removal_reason : ver.withdrawal_reason;
    return reason ? `${hint} ${reason}` : hint;
  }

  /** Itqan admins remove any version except the one consumers are served. */
  canRemove(ver: AssetVersion): boolean {
    return (
      this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_REMOVE_PACKAGE_VERSION) &&
      ver.package_status !== undefined &&
      ver.package_status !== 'removed' &&
      !ver.is_published
    );
  }

  /** Itqan admins can undo a removal. */
  canReinstate(ver: AssetVersion): boolean {
    return (
      this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_REMOVE_PACKAGE_VERSION) &&
      ver.package_status === 'removed'
    );
  }

  canDeleteVersions(): boolean {
    return this.adminAuth.hasPermission(VERSION_PERMISSIONS[this.kind].delete);
  }

  /** Tooltip for the delete action: why it is disabled, or the plain action label. */
  deleteTooltipKey(ver: AssetVersion): string {
    switch (ver.delete_blocked_reason) {
      case 'version_not_latest':
        return 'ADMIN.VERSION_PUBLISHING.DELETE_BLOCKED_NOT_LATEST';
      case 'version_is_published':
        return 'ADMIN.VERSION_PUBLISHING.DELETE_BLOCKED_PUBLISHED';
      default:
        return this.t('TOOLTIP_DELETE');
    }
  }
}
