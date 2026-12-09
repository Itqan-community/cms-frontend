import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalService } from 'ng-zorro-antd/modal';
import { of, throwError } from 'rxjs';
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
    unfrozen_count: 0,
    is_latest: true,
    delete_blocked_reason: null,
    ...overrides,
  };
}

const PENDING: RecitationPendingChanges = {
  latest_version: '1.0',
  next_minor: '1.1',
  next_major: '2.0',
  changes: [{ surah_number: 2, change: 'modified', audio_changed: false, timings_changed: true }],
};

describe('RecitationVersionsPanelComponent', () => {
  let service: jasmine.SpyObj<RecitationsService>;
  let message: jasmine.SpyObj<NzMessageService>;
  let modal: jasmine.SpyObj<NzModalService>;

  function create(canUpdate = true, canDelete = true) {
    const fixture = TestBed.createComponent(RecitationVersionsPanelComponent);
    fixture.componentRef.setInput('recitationSlug', 'rec');
    fixture.componentRef.setInput('qualitySlug', 'default');
    fixture.componentRef.setInput('canUpdate', canUpdate);
    fixture.componentRef.setInput('canDelete', canDelete);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    service = jasmine.createSpyObj<RecitationsService>('RecitationsService', [
      'recitationVersionsList',
      'recitationVersionsPending',
      'recitationVersionPublish',
      'recitationVersionChanges',
      'recitationVersionUpdate',
      'recitationVersionDelete',
      'recitationVersionRestore',
    ]);
    service.recitationVersionsList.and.returnValue(
      of([
        makeVersion({ id: 2, name: '1.1' }),
        makeVersion({ is_latest: false, delete_blocked_reason: 'version_not_latest' }),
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
      ],
    }).overrideProvider(NzModalService, { useValue: modal });
  });

  it('loads the versions and the pending changes of the quality', () => {
    const fixture = create();
    const el: HTMLElement = fixture.nativeElement;

    expect(service.recitationVersionsList).toHaveBeenCalledWith('rec', 'default');
    expect(service.recitationVersionsPending).toHaveBeenCalledWith('rec', 'default');
    expect(fixture.componentInstance.versions().length).toBe(2);
    expect(el.querySelector('[data-testid="versions-publish"]')).not.toBeNull();
  });

  it('reloads when the parent bumps the refresh key', () => {
    const fixture = create();
    fixture.componentRef.setInput('refreshKey', 1);
    fixture.detectChanges();

    expect(service.recitationVersionsPending).toHaveBeenCalledTimes(2);
  });

  it('hides publish without the update permission and delete on non-latest versions', () => {
    const fixture = create(false, true);
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('[data-testid="versions-publish"]')).toBeNull();
    expect(el.querySelectorAll('[data-testid="versions-delete"]').length).toBe(1);
    expect(el.querySelectorAll('[data-testid="versions-restore"]').length).toBe(0);
  });

  it('publishes with the chosen bump and summaries, then reloads', () => {
    service.recitationVersionPublish.and.returnValue(of(makeVersion({ id: 3, name: '2.0' })));
    const fixture = create();
    const component = fixture.componentInstance;

    component.openPublish();
    component.bump.set('major');
    component.form.patchValue({ summary_ar: 'تصحيح', summary_en: 'Fix' });
    component.submitForm();

    expect(service.recitationVersionPublish).toHaveBeenCalledWith('rec', 'default', {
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

  it('shows the backend message once when publishing fails', () => {
    service.recitationVersionPublish.and.returnValue(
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

    component.openPublish();
    component.submitForm();

    expect(message.error).toHaveBeenCalledTimes(1);
    expect(message.error.calls.mostRecent().args[0]).toContain('Nothing changed');
    expect(component.formOpen()).toBeTrue();
  });

  it('restores after confirmation and tells the parent', () => {
    service.recitationVersionRestore.and.returnValue(of(makeVersion({ id: 4, name: '1.2' })));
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
});
