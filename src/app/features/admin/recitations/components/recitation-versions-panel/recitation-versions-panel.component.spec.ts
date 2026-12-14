import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalService } from 'ng-zorro-antd/modal';
import { Subject, of, throwError } from 'rxjs';
import type {
  RecitationPendingChanges,
  RecitationVersion,
} from '../../models/recitation-versions.models';
import { RecitationsService } from '../../services/recitations.service';
import { RecitationVersionsPanelComponent } from './recitation-versions-panel.component';

function makeVersion(overrides: Partial<RecitationVersion> = {}): RecitationVersion {
  return {
    id: 1,
    name: '1.0',
    label_en: '',
    label_ar: '',
    summary_en: 'Initial version',
    summary_ar: 'الإصدار الأول',
    created_by: 'Ahmad',
    created_at: '2026-12-09T10:00:00Z',
    tracks_count: 114,
    is_latest: true,
    status: 'approved',
    is_published: false,
    first_published_at: null,
    changes_count: 1,
    approved_count: 1,
    publishing_rolls_back: false,
    delete_blocked_reason: null,
    ...overrides,
  };
}

const PENDING: RecitationPendingChanges = {
  latest_version: '1.0',
  published_version: '1.0',
  next_minor: '1.1',
  next_major: '2.0',
  changes: [{ surah_number: 2, change: 'modified', audio_changed: false, timings_changed: true }],
};

describe('RecitationVersionsPanelComponent', () => {
  let service: jasmine.SpyObj<RecitationsService>;
  let message: jasmine.SpyObj<NzMessageService>;
  let modal: jasmine.SpyObj<NzModalService>;

  function create(canUpdate = true, canDelete = true, canReview = true, canPublish = true) {
    const fixture = TestBed.createComponent(RecitationVersionsPanelComponent);
    fixture.componentRef.setInput('recitationSlug', 'rec');
    fixture.componentRef.setInput('qualitySlug', 'default');
    fixture.componentRef.setInput('canUpdate', canUpdate);
    fixture.componentRef.setInput('canDelete', canDelete);
    fixture.componentRef.setInput('canReview', canReview);
    fixture.componentRef.setInput('canPublish', canPublish);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    service = jasmine.createSpyObj<RecitationsService>('RecitationsService', [
      'recitationVersionsList',
      'recitationVersionsPending',
      'recitationVersionCreate',
      'recitationVersionPublish',
      'recitationVersionApproveChanges',
      'recitationVersionReviewChange',
      'recitationVersionChanges',
      'recitationVersionUpdate',
      'recitationVersionDelete',
      'recitationVersionRestore',
      'recitationQualityUnpublish',
    ]);
    service.recitationVersionsList.and.returnValue(
      of([
        makeVersion({ id: 2, name: '1.1' }),
        makeVersion({
          is_latest: false,
          status: 'published',
          is_published: true,
          first_published_at: '2026-12-09T10:00:00Z',
          delete_blocked_reason: 'version_published',
        }),
      ])
    );
    service.recitationVersionsPending.and.returnValue(of(PENDING));
    message = jasmine.createSpyObj<NzMessageService>('NzMessageService', ['success', 'error']);
    modal = jasmine.createSpyObj<NzModalService>('NzModalService', ['confirm']);

    TestBed.configureTestingModule({
      imports: [RecitationVersionsPanelComponent, TranslateModule.forRoot()],
      providers: [
        { provide: RecitationsService, useValue: service },
        { provide: NzMessageService, useValue: message },
        provideNoopAnimations(),
      ],
    }).overrideProvider(NzModalService, { useValue: modal });
  });

  it('loads the versions and the pending changes of the quality', () => {
    const fixture = create();
    const el: HTMLElement = fixture.nativeElement;

    expect(service.recitationVersionsList).toHaveBeenCalledWith('rec', 'default');
    expect(service.recitationVersionsPending).toHaveBeenCalledWith('rec', 'default');
    expect(fixture.componentInstance.versions().length).toBe(2);
    expect(el.querySelector('[data-testid="versions-create"]')).not.toBeNull();
    expect(el.querySelectorAll('[data-testid="versions-status"]').length).toBe(2);
    expect(el.querySelector('[data-testid="versions-not-published"]')).toBeNull();
  });

  it('warns that apps get nothing while the quality has no published version', () => {
    service.recitationVersionsPending.and.returnValue(of({ ...PENDING, published_version: null }));
    const el: HTMLElement = create().nativeElement;

    expect(el.querySelector('[data-testid="versions-not-published"]')).not.toBeNull();
  });

  it('offers a version when only the lower-quality copies changed', () => {
    service.recitationVersionsPending.and.returnValue(
      of({ ...PENDING, changes: [], copies_changed: true })
    );
    const fixture = create();
    const el: HTMLElement = fixture.nativeElement;

    expect(fixture.componentInstance.onlyCopiesChanged()).toBeTrue();
    expect(el.querySelector('[data-testid="versions-create"]')).not.toBeNull();
    expect(el.textContent).toContain('ADMIN.RECITATIONS.VERSIONS.PENDING_COPIES');
  });

  it('offers no version when neither the draft nor the copies changed', () => {
    service.recitationVersionsPending.and.returnValue(
      of({ ...PENDING, changes: [], copies_changed: false })
    );
    const el: HTMLElement = create().nativeElement;

    expect(el.querySelector('[data-testid="versions-create"]')).toBeNull();
  });

  it('explains that a generated quality follows its source when the parent marks it read-only', () => {
    const fixture = TestBed.createComponent(RecitationVersionsPanelComponent);
    fixture.componentRef.setInput('recitationSlug', 'rec');
    fixture.componentRef.setInput('qualitySlug', 'default-64-kbps');
    fixture.componentRef.setInput('generatedFrom', 'Default');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('[data-testid="versions-generated"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="versions-create"]')).toBeNull();
    expect(el.querySelector('[data-testid="versions-publish"]')).toBeNull();
    expect(el.querySelector('[data-testid="versions-unpublish"]')).toBeNull();
  });

  it('clears the previous quality rows when switching quality, even if the new load fails', () => {
    const fixture = create();
    service.recitationVersionsList.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 500 }))
    );

    fixture.componentRef.setInput('qualitySlug', 'echo');
    fixture.detectChanges();

    expect(fixture.componentInstance.versions()).toEqual([]);
    expect(fixture.componentInstance.pending()).toBeNull();
    expect(fixture.componentInstance.loadError()).not.toBeNull();
  });

  it('ignores a superseded load that finishes after the newer one', () => {
    const slowList = new Subject<RecitationVersion[]>();
    service.recitationVersionsList.and.returnValue(slowList);
    const fixture = create();
    service.recitationVersionsList.and.returnValue(of([makeVersion({ id: 9, name: '3.0' })]));

    fixture.componentRef.setInput('qualitySlug', 'echo');
    fixture.detectChanges();
    slowList.next([makeVersion({ id: 1, name: '1.0' })]);
    slowList.complete();

    expect(fixture.componentInstance.versions().map((v) => v.name)).toEqual(['3.0']);
    expect(fixture.componentInstance.loading()).toBeFalse();
  });

  it('keeps a row closed when it was collapsed while its changes were loading', () => {
    const slowChanges = new Subject<RecitationPendingChanges['changes']>();
    service.recitationVersionChanges.and.returnValue(slowChanges);
    const component = create().componentInstance;
    const version = component.versions()[0];

    component.toggleChanges(version);
    component.toggleChanges(version);
    slowChanges.next(PENDING.changes);
    slowChanges.complete();

    expect(component.changesOf(version)).toBeUndefined();
  });

  it('keeps a row closed when it was collapsed while its post-approve reload was in flight', () => {
    const component = create().componentInstance;
    const version = component.versions()[0];
    service.recitationVersionChanges.and.returnValue(of(PENDING.changes));
    component.toggleChanges(version);
    expect(Array.isArray(component.changesOf(version))).toBeTrue();
    const slowReload = new Subject<RecitationPendingChanges['changes']>();
    service.recitationVersionChanges.and.returnValue(slowReload);
    service.recitationVersionApproveChanges.and.returnValue(of({ approved: 1 }));

    component.approveAll(version);
    component.toggleChanges(version);
    slowReload.next(PENDING.changes);
    slowReload.complete();

    expect(component.changesOf(version)).toBeUndefined();
  });

  it('unpublishes the published version with a reason and tells the parent', () => {
    service.recitationQualityUnpublish.and.returnValue(of(undefined));
    const fixture = create();
    const component = fixture.componentInstance;
    const emitted = jasmine.createSpy('unpublished');
    component.unpublished.subscribe(emitted);
    const published = component.versions().find((v) => v.is_published)!;
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('[data-testid="versions-unpublish"]').length).toBe(1);

    component.openUnpublish(published);
    component.submitUnpublish();
    expect(service.recitationQualityUnpublish).not.toHaveBeenCalled();
    component.unpublishReason.set('  Wrong reciter  ');
    component.submitUnpublish();

    expect(service.recitationQualityUnpublish).toHaveBeenCalledWith('rec', 'default', {
      reason: 'Wrong reciter',
    });
    expect(emitted).toHaveBeenCalled();
    expect(component.unpublishTarget()).toBeNull();
    expect(message.success).toHaveBeenCalledTimes(1);
  });

  it('hides unpublish without the publish permission', () => {
    const el: HTMLElement = create(true, true, true, false).nativeElement;

    expect(el.querySelector('[data-testid="versions-unpublish"]')).toBeNull();
  });

  it('shows the backend message once when unpublishing fails', () => {
    service.recitationQualityUnpublish.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { error_name: 'not_published', message: 'Nothing is published.' },
          })
      )
    );
    const component = create().componentInstance;
    component.openUnpublish(component.versions().find((v) => v.is_published)!);
    component.unpublishReason.set('x');

    component.submitUnpublish();

    expect(message.error).toHaveBeenCalledTimes(1);
    expect(component.unpublishTarget()).not.toBeNull();
  });

  it('reloads when the parent bumps the refresh key', () => {
    const fixture = create();
    fixture.componentRef.setInput('refreshKey', 1);
    fixture.detectChanges();

    expect(service.recitationVersionsPending).toHaveBeenCalledTimes(2);
  });

  it('hides create without the update permission and delete on blocked versions', () => {
    const fixture = create(false, true);
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('[data-testid="versions-create"]')).toBeNull();
    expect(el.querySelectorAll('[data-testid="versions-delete"]').length).toBe(1);
    expect(el.querySelectorAll('[data-testid="versions-restore"]').length).toBe(0);
  });

  it('creates a version from the draft with the chosen bump and summaries, then reloads', () => {
    service.recitationVersionCreate.and.returnValue(of(makeVersion({ id: 3, name: '2.0' })));
    const fixture = create();
    const component = fixture.componentInstance;

    component.openCreate();
    component.bump.set('major');
    component.form.patchValue({ summary_ar: 'تصحيح', summary_en: 'Fix' });
    component.submitForm();

    expect(service.recitationVersionCreate).toHaveBeenCalledWith('rec', 'default', {
      bump: 'major',
      label_en: '',
      label_ar: '',
      summary_en: 'Fix',
      summary_ar: 'تصحيح',
    });
    expect(component.formOpen()).toBeFalse();
    expect(message.success).toHaveBeenCalled();
    expect(service.recitationVersionsList).toHaveBeenCalledTimes(2);
  });

  it('shows the backend message once when creating fails', () => {
    service.recitationVersionCreate.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: {
              error_name: 'no_changes',
              message: 'Nothing changed since the latest version of this quality.',
            },
          })
      )
    );
    const component = create().componentInstance;

    component.openCreate();
    component.submitForm();

    expect(message.error).toHaveBeenCalledTimes(1);
    expect(message.error.calls.mostRecent().args[0]).toContain('Nothing changed');
    expect(component.formOpen()).toBeTrue();
  });

  it('restores into the draft after confirmation and tells the parent', () => {
    service.recitationVersionRestore.and.returnValue(of(PENDING));
    const fixture = create();
    const component = fixture.componentInstance;
    const restored = jasmine.createSpy('restored');
    component.restored.subscribe(restored);

    component.confirmRestore(makeVersion({ is_latest: false }));
    (modal.confirm.calls.mostRecent().args[0]!.nzOnOk as () => void)();

    expect(service.recitationVersionRestore).toHaveBeenCalledWith('rec', 'default', 1);
    expect(restored).toHaveBeenCalled();
  });

  it('names changed surahs by name in the UI language, not by number', () => {
    const translate = TestBed.inject(TranslateService);
    translate.use('en');
    const fixture = create();
    let text = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="versions-pending"]'
    )!.textContent!;
    expect(text).toContain('Al-Baqarah');
    expect(text).not.toContain('Surah 2');

    translate.use('ar');
    fixture.detectChanges();
    text = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="versions-pending"]'
    )!.textContent!;
    expect(text).toContain('البقرة');
  });

  it('loads and toggles the changes of one version', () => {
    service.recitationVersionChanges.and.returnValue(of(PENDING.changes));
    const component = create().componentInstance;
    const version = makeVersion({ id: 2, name: '1.1' });

    component.toggleChanges(version);
    expect(component.changesOf(version)).toEqual(PENDING.changes);
    component.toggleChanges(version);
    expect(component.changesOf(version)).toBeUndefined();
  });

  it('shows publish only for approved versions and with the publish permission', () => {
    let el: HTMLElement = create().nativeElement;
    expect(el.querySelectorAll('[data-testid="versions-publish"]').length).toBe(1);

    el = create(true, true, true, false).nativeElement;
    expect(el.querySelectorAll('[data-testid="versions-publish"]').length).toBe(0);
  });

  it('publishes after confirmation and tells the parent', () => {
    service.recitationVersionPublish.and.returnValue(
      of(makeVersion({ id: 2, name: '1.1', status: 'published', is_published: true }))
    );
    const component = create().componentInstance;
    const published = jasmine.createSpy('published');
    component.published.subscribe(published);

    component.confirmPublish(makeVersion({ id: 2, name: '1.1' }));
    (modal.confirm.calls.mostRecent().args[0]!.nzOnOk as () => void)();

    expect(service.recitationVersionPublish).toHaveBeenCalledWith('rec', 'default', 2, {});
    expect(published).toHaveBeenCalled();
  });

  it('offers publishing a version that was published before, but not the published one', () => {
    const component = create().componentInstance;

    expect(
      component.canPublishVersion(
        makeVersion({ status: 'previously_published', is_published: false })
      )
    ).toBeTrue();
    expect(
      component.canPublishVersion(makeVersion({ status: 'approved', is_published: false }))
    ).toBeTrue();
    expect(
      component.canPublishVersion(makeVersion({ status: 'published', is_published: true }))
    ).toBeFalse();
    expect(
      component.canPublishVersion(makeVersion({ status: 'awaiting_review', is_published: false }))
    ).toBeFalse();
  });

  it('asks a reason before a rollback publish and sends it', () => {
    service.recitationVersionPublish.and.returnValue(of(makeVersion({ status: 'published' })));
    const component = create().componentInstance;
    const older = makeVersion({ publishing_rolls_back: true, status: 'previously_published' });

    component.confirmPublish(older);
    expect(modal.confirm).not.toHaveBeenCalled();
    expect(component.rollbackTarget()).toBe(older);

    component.submitRollback();
    expect(service.recitationVersionPublish).not.toHaveBeenCalled();

    component.rollbackReason.set('Timings of 1.1 were wrong');
    component.submitRollback();
    expect(service.recitationVersionPublish).toHaveBeenCalledWith('rec', 'default', 1, {
      reason: 'Timings of 1.1 were wrong',
    });
    expect(component.rollbackTarget()).toBeNull();
  });

  it('shows the backend message once when publishing fails', () => {
    service.recitationVersionPublish.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: {
              error_name: 'version_not_approved',
              message: 'This version has 1 change(s) that are not approved yet.',
            },
          })
      )
    );
    const component = create().componentInstance;

    component.confirmPublish(makeVersion({ id: 2, name: '1.1' }));
    (modal.confirm.calls.mostRecent().args[0]!.nzOnOk as () => void)();

    expect(message.error).toHaveBeenCalledTimes(1);
    expect(message.error.calls.mostRecent().args[0]).toContain('not approved');
  });

  describe('review', () => {
    const awaiting = makeVersion({
      id: 5,
      name: '1.2',
      status: 'awaiting_review',
      approved_count: 0,
    });
    const change = {
      ...PENDING.changes[0],
      change_id: 9,
      review_state: null,
      comment: '',
      reviewed_by: null,
      reviewed_at: null,
    };

    beforeEach(() => {
      service.recitationVersionsList.and.returnValue(of([awaiting]));
      service.recitationVersionChanges.and.returnValue(of([change]));
    });

    it('approves one surah change and refreshes the version row', () => {
      service.recitationVersionReviewChange.and.returnValue(
        of({ ...change, review_state: 'approved', reviewed_by: 'Reviewer' })
      );
      const fixture = create();
      const component = fixture.componentInstance;
      component.toggleChanges(awaiting);
      fixture.detectChanges();

      (
        (fixture.nativeElement as HTMLElement).querySelector(
          '[data-testid="versions-approve"]'
        ) as HTMLButtonElement
      ).click();

      expect(service.recitationVersionReviewChange).toHaveBeenCalledWith('rec', 'default', 5, 9, {
        state: 'approved',
        comment: '',
      });
      const changes = component.changesOf(awaiting) as { review_state?: string | null }[];
      expect(changes[0].review_state).toBe('approved');
      expect(service.recitationVersionsList).toHaveBeenCalledTimes(2);
    });

    it('comments on a change only with a comment', () => {
      service.recitationVersionReviewChange.and.returnValue(
        of({ ...change, review_state: 'commented', comment: 'Check ayah 3' })
      );
      const component = create().componentInstance;
      component.toggleChanges(awaiting);

      component.openComment(awaiting, change);
      component.submitComment();
      expect(service.recitationVersionReviewChange).not.toHaveBeenCalled();

      component.commentText.set('Check ayah 3');
      component.submitComment();
      expect(service.recitationVersionReviewChange).toHaveBeenCalledWith('rec', 'default', 5, 9, {
        state: 'commented',
        comment: 'Check ayah 3',
      });
      expect(component.commentTarget()).toBeNull();
    });

    it('approves all changes of a version', () => {
      service.recitationVersionApproveChanges.and.returnValue(of({ approved: 1 }));
      const fixture = create();
      fixture.componentInstance.toggleChanges(awaiting);
      fixture.detectChanges();

      (
        (fixture.nativeElement as HTMLElement).querySelector(
          '[data-testid="versions-approve-all"]'
        ) as HTMLButtonElement
      ).click();

      expect(service.recitationVersionApproveChanges).toHaveBeenCalledWith('rec', 'default', 5);
      expect(message.success).toHaveBeenCalled();
    });

    it('hides the review controls without the review permission', () => {
      const fixture = create(true, true, false);
      fixture.componentInstance.toggleChanges(awaiting);
      fixture.detectChanges();
      const el: HTMLElement = fixture.nativeElement;

      expect(el.querySelector('[data-testid="versions-approve-all"]')).toBeNull();
      expect(el.querySelector('[data-testid="versions-approve"]')).toBeNull();
      expect(el.querySelector('[data-testid="versions-comment"]')).toBeNull();
    });
  });
});
