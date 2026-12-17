import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import { Subject, debounceTime, distinctUntilChanged, finalize, switchMap } from 'rxjs';
import { resolveApiErrorMessage } from '../../../../../shared/utils/api-error-resolver.util';
import { PORTAL_PERMISSIONS } from '../../../constants/portal-permission.constants';
import { AdminAuthService } from '../../../services/admin-auth.service';
import {
  IssueReportAsset,
  IssueReportOut,
  IssueReportStatus,
  IssueReportUpdateIn,
} from '../../models/issues.models';
import { IssuesService } from '../../services/issues.service';
import {
  createIssueContextForm,
  formatIssueContext,
  issueContextFits,
  issueContextFromForm,
  issueContextKind,
  markIssueContextTouched,
  setIssueContextRequired,
} from '../../utils/issue-context.util';
import { canEditIssueText, canTriageIssue } from '../../utils/issue-permissions.util';
import { IssueContextFieldsComponent } from '../issue-context-fields/issue-context-fields.component';

@Component({
  selector: 'app-issue-form',
  standalone: true,
  imports: [
    IssueContextFieldsComponent,
    ReactiveFormsModule,
    RouterLink,
    NzButtonModule,
    NzFormModule,
    NgIcon,
    NzInputModule,
    NzSelectModule,
    NzSkeletonModule,
    TranslateModule,
  ],
  templateUrl: './issue-form.component.html',
  styleUrl: './issue-form.component.less',
})
export class IssueFormComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);
  private readonly issuesService = inject(IssuesService);
  private readonly message = inject(NzMessageService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly adminAuth = inject(AdminAuthService);

  private readonly assetSearch = new Subject<string>();

  readonly isEditMode = signal(false);
  readonly loadingDetail = signal(false);
  readonly submitting = signal(false);
  readonly assetOptions = signal<IssueReportAsset[]>([]);
  readonly assetsLoading = signal(false);

  readonly statusOptions: IssueReportStatus[] = [
    'pending',
    'under_review',
    'resolved',
    'dismissed',
  ];

  readonly form = this.fb.group({
    asset_id: [null as number | null, Validators.required],
    description: ['', [Validators.required, Validators.minLength(10)]],
    status: [null as IssueReportStatus | null],
  });

  /** Where in the asset the issue is; its fields follow the selected asset's category. */
  readonly contextForm = createIssueContextForm();
  /** The selected asset's category (edit mode: the report's asset). */
  readonly assetCategory = signal<string | null>(null);
  /** The selected asset's row template (text assets), which narrows the location fields. */
  readonly assetTemplate = signal<string | null>(null);
  /** The selected asset's page count, when it follows a mushaf layout. */
  readonly assetPageCount = signal<number | null>(null);
  readonly contextKind = computed(() =>
    issueContextKind(this.assetCategory(), this.assetTemplate())
  );
  /**
   * The location is required, except when editing a report from before locations existed:
   * it may get one, but can still change status or description without.
   */
  readonly contextRequired = signal(true);
  /**
   * An older report's stored location that does not fit the asset's fields (e.g. surah + ayah on
   * a page-based asset), in words. Shown read-only and kept unless a new location is entered.
   */
  readonly legacyContextLabel = signal('');

  private editId: number | null = null;

  /**
   * Whether the issues list is open to the viewer: PORTAL_VIEW_ISSUE_REPORTS, exactly as the list
   * route guard checks it (staff get no bypass there either). A reporter
   * without it reaches only their own reports, so the form offers no way to the list.
   */
  readonly canViewList = computed(() =>
    this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS)
  );

  /** The report being edited, once loaded. */
  private readonly editedIssue = signal<IssueReportOut | null>(null);

  /**
   * Whether the description and location may change, as the backend allows: always for a new
   * report; when editing, for staff and for the reporter while the report is pending.
   */
  readonly canEditText = computed(() => {
    if (!this.isEditMode()) return true;
    const issue = this.editedIssue();
    return issue != null && canEditIssueText(issue, this.adminAuth);
  });

  /** Whether the status may change: staff, or a member who may edit the asset and view reports. */
  readonly canChangeStatus = computed(() => {
    const issue = this.editedIssue();
    return issue != null && canTriageIssue(issue, this.adminAuth);
  });

  /** Where Cancel goes: the list, or without it the report being edited, or the portal home. */
  readonly cancelLink = computed<string | (string | number)[]>(() => {
    if (this.canViewList()) return '/admin/issues';
    return this.isEditMode() && this.editId != null ? ['/admin/issues', this.editId] : '/admin';
  });

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('id');
    const isEdit = this.route.snapshot.routeConfig?.path === ':id/edit';
    if (isEdit && idParam != null) {
      this.editId = Number(idParam);
      this.isEditMode.set(true);
      this.form.get('asset_id')?.disable();
      this.form.get('status')?.setValidators([Validators.required]);
      this.loadForEdit();
    }

    this.assetSearch
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((q) => {
          this.assetsLoading.set(true);
          // Portal-scoped: the selected publisher's assets only (X-Tenant), not the gallery's.
          return this.issuesService
            .searchAssets(q ?? '')
            .pipe(finalize(() => this.assetsLoading.set(false)));
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (res) => this.assetOptions.set(res.results),
        error: () => this.assetOptions.set([]),
      });

    if (!this.isEditMode()) {
      // Re-validation on a blocked submit re-emits the same id: only a real change resets the location.
      this.form.controls.asset_id.valueChanges
        .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
        .subscribe((id) => this.onAssetSelected(id));
      this.assetSearch.next('');
    }
  }

  /** A different asset means different location fields and rules, so the old location is dropped. */
  private onAssetSelected(id: number | null): void {
    const asset = this.assetOptions().find((a) => a.id === id) ?? null;
    this.assetCategory.set(asset?.category ?? null);
    this.assetTemplate.set(asset?.template ?? null);
    this.assetPageCount.set(asset?.mushaf_layout?.page_count ?? null);
    this.contextForm.reset();
    setIssueContextRequired(this.contextKind(), this.contextForm);
  }

  onAssetSearch(query: string): void {
    this.assetSearch.next(query?.trim() ?? '');
  }

  statusLabel(s: IssueReportStatus): string {
    return this.translate.instant(`ADMIN.ISSUES.STATUS.${s.toUpperCase()}`);
  }

  onSubmit(): void {
    if (this.form.invalid || this.contextForm.invalid) {
      Object.values(this.form.controls).forEach((c) => {
        c.markAsDirty();
        c.updateValueAndValidity({ onlySelf: true, emitEvent: false });
      });
      markIssueContextTouched(this.contextForm);
      return;
    }

    this.submitting.set(true);

    if (this.isEditMode() && this.editId != null) {
      const description = this.form.get('description')?.value ?? '';
      const status = this.form.get('status')?.value ?? null;
      const context = issueContextFromForm(this.contextKind(), this.contextForm);
      // An older report without a fitting location keeps the stored one (context omitted) until a
      // location that fits is entered, e.g. the word on a word asset's ayah-only report.
      const keepStored = !this.contextRequired() && !issueContextFits(this.contextKind(), context);
      // Only what the user may change is sent: the backend refuses text from a triager and
      // ignores a status from a reporter.
      const body: IssueReportUpdateIn = {};
      if (this.canEditText()) {
        body.description = description;
        if (!keepStored) body.context = context;
      }
      if (this.canChangeStatus()) body.status = status;
      this.issuesService
        .patch(this.editId, body)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (res) => {
            this.message.success(this.translate.instant('ADMIN.ISSUES.MESSAGES.UPDATE_SUCCESS'));
            this.submitting.set(false);
            void this.router.navigate(['/admin/issues', res.id]);
          },
          error: (err: unknown) => {
            this.submitting.set(false);
            this.message.error(
              resolveApiErrorMessage(
                err,
                { fallbackKey: 'ADMIN.ISSUES.MESSAGES.UPDATE_ERROR' },
                this.translate
              )
            );
          },
        });
      return;
    }

    const asset_id = this.form.get('asset_id')?.value;
    const description = this.form.get('description')?.value ?? '';
    if (asset_id == null) {
      this.submitting.set(false);
      return;
    }

    const context = issueContextFromForm(this.contextKind(), this.contextForm);
    this.issuesService
      .create({ asset_id, description, context })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.message.success(this.translate.instant('ADMIN.ISSUES.MESSAGES.CREATE_SUCCESS'));
          this.submitting.set(false);
          void this.router.navigate(['/admin/issues', res.id]);
        },
        error: (err: unknown) => {
          this.submitting.set(false);
          this.message.error(
            resolveApiErrorMessage(
              err,
              { fallbackKey: 'ADMIN.ISSUES.MESSAGES.CREATE_ERROR' },
              this.translate
            )
          );
        },
      });
  }

  private loadForEdit(): void {
    if (this.editId == null) return;
    this.loadingDetail.set(true);
    this.issuesService
      .get(this.editId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (issue) => {
          this.form.patchValue({
            asset_id: issue.asset_id,
            description: issue.description,
            status: issue.status,
          });
          this.assetCategory.set(issue.asset_category);
          this.assetTemplate.set(issue.asset_template ?? null);
          this.contextForm.reset({
            surah: issue.context?.surah ?? null,
            ayah: issue.context?.ayah ?? null,
            word: issue.context?.word ?? null,
            page: issue.context?.page ?? null,
            glyph: issue.context?.glyph ?? '',
          });
          // A location that no longer fits the asset's fields is kept as is unless replaced:
          // status and description edits must not wait for a new one.
          const fits = issueContextFits(this.contextKind(), issue.context);
          this.contextRequired.set(fits);
          this.legacyContextLabel.set(
            issue.context && !fits ? formatIssueContext(issue.context, this.translate) : ''
          );
          setIssueContextRequired(this.contextKind(), this.contextForm, this.contextRequired());
          this.editedIssue.set(issue);
          if (!this.canEditText()) {
            this.form.controls.description.disable();
            this.contextForm.disable();
          }
          if (!this.canChangeStatus()) this.form.controls.status.disable();
          this.assetOptions.set([
            {
              id: issue.asset_id,
              name: issue.asset_name,
              category: issue.asset_category ?? '',
              template: issue.asset_template ?? null,
              mushaf_layout: null,
            },
          ]);
          this.loadingDetail.set(false);
        },
        error: () => {
          this.loadingDetail.set(false);
          this.message.error(this.translate.instant('ADMIN.ISSUES.MESSAGES.LOAD_ERROR'));
        },
      });
  }
}
