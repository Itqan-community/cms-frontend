import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { NzMessageService } from 'ng-zorro-antd/message';
import { of, throwError } from 'rxjs';
import { PORTAL_PERMISSIONS } from '../../../constants/portal-permission.constants';
import { AdminAuthService } from '../../../services/admin-auth.service';
import { IssuesService } from '../../services/issues.service';
import { IssueFormComponent } from './issue-form.component';

describe('IssueFormComponent', () => {
  const isStaff = signal(false);
  const currentUser = signal<{ id: string } | null>({ id: '1' });
  let permissions: string[];
  let getAssets: jasmine.Spy;
  let create: jasmine.Spy;
  let message: jasmine.SpyObj<NzMessageService>;

  beforeEach(() => {
    isStaff.set(false);
    currentUser.set({ id: '1' });
    permissions = [];
    getAssets = jasmine.createSpy('getAssets').and.returnValue(of({ results: [] }));
    create = jasmine.createSpy('create').and.returnValue(of({ id: 5 }));
    message = jasmine.createSpyObj('NzMessageService', ['error', 'success']);
    TestBed.configureTestingModule({
      imports: [IssueFormComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: new Map(), routeConfig: { path: 'new' } } },
        },
        { provide: IssuesService, useValue: { create, searchAssets: getAssets } },
        { provide: NzMessageService, useValue: message },
        {
          provide: AdminAuthService,
          useValue: {
            isStaff,
            currentUser,
            hasPermission: (code: string) => permissions.includes(code),
          },
        },
      ],
    });
  });

  function search(query: string): void {
    const component = TestBed.createComponent(IssueFormComponent).componentInstance;
    component.ngOnInit();
    component.onAssetSearch(query);
    tick(300);
  }

  it("searches through the portal's publisher-scoped asset search", fakeAsync(() => {
    // Act
    search('mushaf');

    // Assert
    expect(getAssets).toHaveBeenCalledWith('mushaf');
  }));

  function formWithAsset(category: string) {
    getAssets.and.returnValue(
      of({ results: [{ id: 11, name: 'Asset', category, mushaf_layout: null }] })
    );
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const fixture = TestBed.createComponent(IssueFormComponent);
    const component = fixture.componentInstance;
    component.ngOnInit();
    tick(300);
    component.form.patchValue({ asset_id: 11, description: 'A long enough description.' });
    return component;
  }

  it('asks for surah and ayah on a recitation and sends them', fakeAsync(() => {
    // Arrange
    const component = formWithAsset('recitation');

    // Act
    component.contextForm.patchValue({ surah: 2, ayah: 255 });
    component.onSubmit();

    // Assert
    expect(component.contextKind()).toBe('ayah');
    expect(create).toHaveBeenCalledWith({
      asset_id: 11,
      description: 'A long enough description.',
      context: { surah: 2, ayah: 255 },
    });
  }));

  it('sends no location for a program', fakeAsync(() => {
    // Arrange
    const component = formWithAsset('program');

    // Act
    component.onSubmit();

    // Assert
    expect(component.contextKind()).toBeNull();
    expect(create).toHaveBeenCalledWith(jasmine.objectContaining({ context: null }));
  }));

  it('blocks submit until a recitation has both surah and ayah', fakeAsync(() => {
    // Arrange
    const component = formWithAsset('recitation');

    // Act
    component.onSubmit();
    component.contextForm.patchValue({ surah: 2 });
    component.onSubmit();

    // Assert
    expect(create).not.toHaveBeenCalled();
    expect(component.contextForm.controls.surah.touched).toBeTrue();
  }));

  it('keeps the location fields after a blocked submit when the picked asset left the list', fakeAsync(() => {
    // Arrange — a later search no longer lists the picked asset
    const component = formWithAsset('recitation');
    getAssets.and.returnValue(
      of({ results: [{ id: 12, name: 'Other', category: 'program', mushaf_layout: null }] })
    );
    component.onAssetSearch('other');
    tick(300);

    // Act
    component.onSubmit();

    // Assert
    expect(component.contextKind()).toBe('ayah');
    expect(component.contextForm.controls.surah.hasError('required')).toBeTrue();
    expect(create).not.toHaveBeenCalled();
  }));

  it('blocks submit until a mushaf has a page', fakeAsync(() => {
    // Arrange
    const component = formWithAsset('mushaf');

    // Act
    component.onSubmit();

    // Assert
    expect(create).not.toHaveBeenCalled();
    expect(component.contextForm.controls.page.hasError('required')).toBeTrue();
  }));

  it('accepts a font report with a glyph only, but not with neither', fakeAsync(() => {
    // Arrange
    const component = formWithAsset('font');

    // Act
    component.onSubmit();
    const blockedWithNeither = create.calls.count() === 0;
    component.contextForm.patchValue({ glyph: 'لا' });
    component.onSubmit();

    // Assert
    expect(blockedWithNeither).toBeTrue();
    expect(create).toHaveBeenCalledWith(jasmine.objectContaining({ context: { glyph: 'لا' } }));
  }));

  it('resets the location and its rules when the asset changes', fakeAsync(() => {
    // Arrange
    getAssets.and.returnValue(
      of({
        results: [
          { id: 11, name: 'Recitation', category: 'recitation', mushaf_layout: null },
          { id: 12, name: 'Program', category: 'program', mushaf_layout: null },
        ],
      })
    );
    const component = TestBed.createComponent(IssueFormComponent).componentInstance;
    component.ngOnInit();
    tick(300);
    component.form.controls.asset_id.setValue(11);
    component.contextForm.patchValue({ surah: 2, ayah: 1 });

    // Act
    component.form.controls.asset_id.setValue(12);

    // Assert
    expect(component.contextForm.getRawValue().surah).toBeNull();
    expect(component.contextForm.valid).toBeTrue();
  }));

  it("shows the backend's message once when the location is rejected", fakeAsync(() => {
    // Arrange
    const component = formWithAsset('mushaf');
    create.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: {
              error_name: 'invalid_issue_context',
              message: 'Page must be a positive number.',
            },
          })
      )
    );

    // Act
    component.contextForm.patchValue({ page: 4 });
    component.onSubmit();

    // Assert
    expect(message.error).toHaveBeenCalledOnceWith('Page must be a positive number.');
  }));

  /**
   * The edit form on report 9. By default the user filed it, it is pending, and they may edit the
   * asset, so they may change its text, location and status alike.
   */
  function editForm(
    context: object | null,
    asset: { category?: string; template?: string } = {},
    report: { reporterId?: number; status?: string; mayEditAsset?: boolean } = {}
  ) {
    if (report.mayEditAsset ?? true) {
      permissions.push(
        PORTAL_PERMISSIONS.PORTAL_UPDATE_MUSHAF,
        PORTAL_PERMISSIONS.PORTAL_UPDATE_TEXT_ASSET
      );
    }
    const patch = jasmine.createSpy('patch').and.returnValue(of({ id: 9 }));
    const issue = {
      id: 9,
      reporter: { id: report.reporterId ?? 1, name: 'Reporter', email: null },
      asset_id: 11,
      asset_name: 'Mushaf',
      asset_category: asset.category ?? 'mushaf',
      asset_template: asset.template ?? null,
      description: 'An existing description.',
      status: report.status ?? 'pending',
      context,
    };
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        snapshot: { paramMap: new Map([['id', '9']]), routeConfig: { path: ':id/edit' } },
      },
    });
    TestBed.overrideProvider(IssuesService, {
      useValue: { get: () => of(issue), patch },
    });
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const component = TestBed.createComponent(IssueFormComponent).componentInstance;
    component.ngOnInit();
    return { component, patch };
  }

  it('lets an older report without a location change status and keeps it unlocated', fakeAsync(() => {
    // Arrange
    const { component, patch } = editForm(null);

    // Act
    component.form.patchValue({ status: 'resolved' });
    component.onSubmit();

    // Assert
    expect(component.contextRequired()).toBeFalse();
    expect(patch).toHaveBeenCalledWith(9, {
      description: 'An existing description.',
      status: 'resolved',
    });
  }));

  it('keeps the location required when editing a report that has one', fakeAsync(() => {
    // Arrange
    const { component, patch } = editForm({ page: 4 });

    // Act
    component.contextForm.patchValue({ page: null });
    component.onSubmit();

    // Assert
    expect(component.contextRequired()).toBeTrue();
    expect(patch).not.toHaveBeenCalled();
  }));

  it('keeps an older surah + ayah location on a page-based asset while status changes', fakeAsync(() => {
    // Arrange
    const { component, patch } = editForm(
      { surah: 2, ayah: 255 },
      { category: 'text', template: 'page' }
    );

    // Act
    component.form.patchValue({ status: 'resolved' });
    component.onSubmit();

    // Assert
    expect(component.contextKind()).toBe('page');
    expect(component.contextRequired()).toBeFalse();
    expect(component.legacyContextLabel()).toContain('2:255');
    expect(patch).toHaveBeenCalledWith(9, {
      description: 'An existing description.',
      status: 'resolved',
    });
  }));

  it('replaces an older location on a page-based asset when a page is entered', fakeAsync(() => {
    // Arrange
    const { component, patch } = editForm(
      { surah: 2, ayah: 255 },
      { category: 'text', template: 'page' }
    );

    // Act
    component.contextForm.patchValue({ page: 7 });
    component.onSubmit();

    // Assert
    expect(patch).toHaveBeenCalledWith(9, jasmine.objectContaining({ context: { page: 7 } }));
  }));

  it('keeps an older ayah-only location on a word asset while status changes', fakeAsync(() => {
    // Arrange: the word is required now; a report from before keeps its ayah untouched
    const { component, patch } = editForm(
      { surah: 1, ayah: 1 },
      { category: 'text', template: 'word' }
    );

    // Act
    component.form.patchValue({ status: 'resolved' });
    component.onSubmit();

    // Assert
    expect(component.contextKind()).toBe('word');
    expect(component.contextRequired()).toBeFalse();
    expect(component.legacyContextLabel()).toContain('1:1');
    expect(patch).toHaveBeenCalledWith(9, {
      description: 'An existing description.',
      status: 'resolved',
    });
  }));

  it('replaces an older ayah-only location on a word asset when the word is entered', fakeAsync(() => {
    // Arrange
    const { component, patch } = editForm(
      { surah: 1, ayah: 1 },
      { category: 'text', template: 'word' }
    );

    // Act
    component.contextForm.patchValue({ surah: 1, ayah: 1, word: 2 });
    component.onSubmit();

    // Assert
    expect(patch).toHaveBeenCalledWith(
      9,
      jasmine.objectContaining({ context: { surah: 1, ayah: 1, word: 2 } })
    );
  }));

  describe('what an edit may change', () => {
    it("lets a triager change only the status of someone else's report", fakeAsync(() => {
      // Arrange
      permissions = [PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS];
      const { component, patch } = editForm({ page: 4 }, {}, { reporterId: 2, status: 'resolved' });

      // Act
      component.form.patchValue({ status: 'under_review' });
      component.onSubmit();

      // Assert
      expect(component.canEditText()).toBeFalse();
      expect(component.form.controls.description.disabled).toBeTrue();
      expect(component.contextForm.disabled).toBeTrue();
      expect(component.form.controls.status.enabled).toBeTrue();
      expect(patch).toHaveBeenCalledWith(9, { status: 'under_review' });
    }));

    it("keeps a triager's location fields read-only once the form renders", () => {
      // Arrange
      permissions = [
        PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS,
        PORTAL_PERMISSIONS.PORTAL_UPDATE_RECITATION,
      ];
      TestBed.overrideProvider(ActivatedRoute, {
        useValue: {
          snapshot: { paramMap: new Map([['id', '9']]), routeConfig: { path: ':id/edit' } },
        },
      });
      TestBed.overrideProvider(IssuesService, {
        useValue: {
          get: () =>
            of({
              id: 9,
              reporter: { id: 2, name: 'Someone else', email: null },
              asset_id: 11,
              asset_name: 'Recitation',
              asset_category: 'recitation',
              description: 'An existing description.',
              status: 'pending',
              context: { surah: 2, ayah: 255 },
            }),
          searchAssets: getAssets,
        },
      });
      const fixture = TestBed.createComponent(IssueFormComponent);

      // Act
      fixture.detectChanges();
      fixture.detectChanges();

      // Assert
      const { surah, ayah } = fixture.componentInstance.contextForm.controls;
      expect(fixture.nativeElement.querySelector('app-issue-context-fields')).not.toBeNull();
      expect(surah.disabled).toBeTrue();
      expect(ayah.disabled).toBeTrue();
    });

    it('lets a reporter who may not edit the asset change only the text', fakeAsync(() => {
      // Arrange
      const { component, patch } = editForm({ page: 4 }, {}, { mayEditAsset: false });

      // Act
      component.form.patchValue({ description: 'A clearer description now.' });
      component.onSubmit();

      // Assert
      expect(component.canChangeStatus()).toBeFalse();
      expect(component.form.controls.status.disabled).toBeTrue();
      expect(patch).toHaveBeenCalledWith(9, {
        description: 'A clearer description now.',
        context: { page: 4 },
      });
    }));

    it('lets staff change everything', fakeAsync(() => {
      // Arrange
      isStaff.set(true);
      const { component, patch } = editForm(
        { page: 4 },
        {},
        { reporterId: 2, status: 'resolved', mayEditAsset: false }
      );

      // Act
      component.form.patchValue({ status: 'dismissed' });
      component.onSubmit();

      // Assert
      expect(patch).toHaveBeenCalledWith(9, {
        description: 'An existing description.',
        status: 'dismissed',
        context: { page: 4 },
      });
    }));
  });

  describe('links to the issues list', () => {
    function listLinks(): number {
      const fixture = TestBed.createComponent(IssueFormComponent);
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelectorAll('a[href="/admin/issues"]')
        .length;
    }

    it('leads back and cancels to the list for a member who may view reports', () => {
      // Arrange
      permissions = [PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS];

      // Act & Assert
      expect(listLinks()).toBe(1);
      expect(TestBed.createComponent(IssueFormComponent).componentInstance.cancelLink()).toBe(
        '/admin/issues'
      );
    });

    it('drops them for staff without the view right, as the list guard turns staff away too', () => {
      // Arrange
      isStaff.set(true);

      // Act & Assert
      expect(listLinks()).toBe(0);
      expect(TestBed.createComponent(IssueFormComponent).componentInstance.cancelLink()).toBe(
        '/admin'
      );
    });

    it('drops the back link and cancels a new report to home without the view right', () => {
      // Act & Assert
      expect(listLinks()).toBe(0);
      expect(TestBed.createComponent(IssueFormComponent).componentInstance.cancelLink()).toBe(
        '/admin'
      );
    });

    it('cancels an edit back to the report without the view right', fakeAsync(() => {
      // Arrange
      const { component } = editForm({ page: 3 });

      // Act & Assert
      expect(component.cancelLink()).toEqual(['/admin/issues', 9]);
    }));
  });
});
