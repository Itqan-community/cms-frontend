import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import { Subscription } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { LangSwitchComponent } from '../../../../shared/components/lang-switch/lang-switch.component';
import { resolveApiErrorMessage } from '../../../../shared/utils/api-error-resolver.util';
import { ReportStatusChipComponent } from '../../components/report-status-chip/report-status-chip.component';
import { DeveloperReportDetail } from '../../models/developer-dashboard.models';
import { RelativeTimePipe } from '../../pipes/relative-time.pipe';
import { DeveloperDashboardApiService } from '../../services/developer-dashboard-api.service';
import { ReportDraftsService } from '../../services/report-drafts.service';

export const REPLY_MAX_LENGTH = 2000;

/** `/account/reports/:id`: one report with its thread and a reply box while it is open. */
@Component({
  selector: 'app-developer-report-detail-page',
  standalone: true,
  imports: [
    RouterLink,
    TranslatePipe,
    NzButtonModule,
    NzInputModule,
    NzSkeletonModule,
    LangSwitchComponent,
    ReportStatusChipComponent,
    RelativeTimePipe,
  ],
  templateUrl: './report-detail.page.html',
  styleUrl: './report-detail.page.less',
})
export class DeveloperReportDetailPage implements OnInit {
  private readonly api = inject(DeveloperDashboardApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  /** Unsent reply text per report, kept when the page is left and reopened. */
  private readonly drafts = inject(ReportDraftsService);
  private request: Subscription | null = null;
  private replyRequest: Subscription | null = null;
  private readonly box = viewChild<ElementRef<HTMLTextAreaElement>>('replyBox');

  readonly maxLength = REPLY_MAX_LENGTH;
  readonly lang = signal(this.translate.currentLang || 'ar');
  readonly id = signal(0);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly notFound = signal(false);
  readonly report = signal<DeveloperReportDetail | null>(null);
  readonly draft = signal('');
  readonly sending = signal(false);
  readonly replyError = signal('');
  /** Announced to screen readers (polite) after a reply is sent. */
  readonly replyStatus = signal('');
  /** The backend refused a reply because the report was closed since it loaded. */
  readonly closedSinceLoad = signal(false);
  readonly closed = computed(() => {
    const status = this.report()?.status;
    return status === 'resolved' || status === 'dismissed' || this.closedSinceLoad();
  });
  readonly canSend = computed(
    () => !this.sending() && this.draft().trim().length > 0 && this.draft().length <= this.maxLength
  );

  ngOnInit(): void {
    this.translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.lang.set(event.lang));
    this.destroyRef.onDestroy(() => {
      this.request?.unsubscribe();
      this.replyRequest?.unsubscribe();
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.id.set(Number(params.get('id')));
      this.load();
    });
  }

  load(): void {
    this.request?.unsubscribe();
    this.replyRequest?.unsubscribe();
    this.sending.set(false);
    this.loading.set(true);
    this.error.set('');
    this.notFound.set(false);
    this.request = this.api.report(this.id()).subscribe({
      next: (report) => {
        this.report.set(report);
        this.draft.set(this.drafts.get(report.id));
        this.replyError.set('');
        this.replyStatus.set('');
        this.closedSinceLoad.set(false);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.report.set(null);
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.notFound.set(true);
        } else {
          this.error.set(
            resolveApiErrorMessage(
              err,
              { fallbackKey: 'DEVELOPER_DASHBOARD.REPORT_DETAIL.LOAD_ERROR' },
              this.translate
            )
          );
        }
        this.loading.set(false);
      },
    });
  }

  onInput(value: string): void {
    this.draft.set(value);
    this.drafts.set(this.id(), value);
  }

  send(): void {
    const report = this.report();
    if (!report || !this.canSend()) {
      return;
    }
    this.sending.set(true);
    this.replyError.set('');
    this.replyStatus.set('');
    // The account may change (another tab signs in) before the reply is confirmed.
    const owner = this.drafts.owner();
    this.replyRequest = this.api.reply(report.id, this.draft().trim()).subscribe({
      next: (comment) => {
        this.report.update((r) =>
          r
            ? {
                ...r,
                comments: [...r.comments, comment],
                comment_count: r.comment_count + 1,
                awaiting_reply: false,
              }
            : r
        );
        // Only a confirmed reply clears the draft.
        this.drafts.clear(report.id, owner);
        this.draft.set('');
        this.sending.set(false);
        this.replyStatus.set(
          this.translate.instant('DEVELOPER_DASHBOARD.REPORT_DETAIL.REPLY_SENT')
        );
        // The box is still disabled until this change renders.
        afterNextRender(() => this.box()?.nativeElement.focus(), { injector: this.injector });
      },
      error: (err: unknown) => {
        // Closed by the team since the page loaded: hide the box like a closed report.
        if (
          err instanceof HttpErrorResponse &&
          err.status === 409 &&
          err.error?.error_name === 'report_closed'
        ) {
          this.closedSinceLoad.set(true);
        }
        this.replyError.set(
          resolveApiErrorMessage(
            err,
            { fallbackKey: 'DEVELOPER_DASHBOARD.REPORT_DETAIL.REPLY_ERROR' },
            this.translate
          )
        );
        this.sending.set(false);
      },
    });
  }
}
