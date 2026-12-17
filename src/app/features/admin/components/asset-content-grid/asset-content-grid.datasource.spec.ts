import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import type { GridApi, IGetRowsParams } from 'ag-grid-community';

import { AssetContentGridComponent } from './asset-content-grid.component';
import { AdminAuthService } from '../../services/admin-auth.service';
import { LastActiveLanguageService } from '../../services/last-active-language.service';
import type { ContentDraftVersion } from '../../models/asset-content.models';

/**
 * No one signed in. The real service restores a user from localStorage, which another spec
 * may have left signed in with permissions; the grid would then also ask for issue reports.
 */
const ANONYMOUS = {
  provide: AdminAuthService,
  useValue: { hasPermission: () => false, isStaff: () => false, currentUser: () => null },
};

/**
 * `versionId` is not a real input on `AssetContentGridComponent` — the draft
 * version is created internally by `loadForLanguage()` and exposed via the
 * `draftId` signal, not bound from outside. So every scenario here flushes
 * the `languages/` and `draft/` requests the same way the running app would,
 * then drives the datasource from the resulting `draftId`. Matched by slug
 * (not just `draft/`) so two fixtures' requests pending at once don't collide
 * on `expectOne`.
 */
function flushDraft(httpMock: HttpTestingController, slug: string, id: number): void {
  // The grid loads the asset's text columns for its headers.
  httpMock
    .expectOne((r) => r.url.includes(slug) && r.url.endsWith('/columns/'))
    .flush([{ key: 'text', label_en: '', label_ar: '', order: 0, committed: false }]);
  // No signed-in user may view issue reports here, so the grid asks for none.
  httpMock.expectNone((r) => r.url.includes(slug) && r.url.endsWith('/issues/'));
  httpMock
    .expectOne((r) => r.url.includes(slug) && r.url.includes('languages/'))
    .flush([{ language: 'ar', is_source: true, is_available: true }]);
  const draft: ContentDraftVersion = {
    id,
    asset_id: 1,
    language: 'ar',
    name: '',
    label_en: '',
    label_ar: '',
    summary_en: '',
    summary_ar: '',
    state: 'draft',
    entries_count: 0,
    created_at: '2026-01-01T00:00:00Z',
    column_keys: ['text'],
    requires_major: false,
  };
  httpMock.expectOne((r) => r.url.includes('draft/') && r.url.includes(slug)).flush(draft);
  // The editor counts the draft's real changes to know whether Commit applies.
  httpMock
    .expectOne((r) => r.url.includes('pending-diff/') && r.url.includes(slug))
    .flush({ results: [], count: 0 });
}

describe('AssetContentGridComponent word datasource', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AssetContentGridComponent, TranslateModule.forRoot()],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        ANONYMOUS,
      ],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  /** Answer any other pending entries request (e.g. the live grid's own first block). */
  function drainEntries(): void {
    httpMock
      .match((r) => r.url.includes('entries/'))
      .forEach((req) => req.flush({ results: [], count: 0 }));
  }

  it('translates a block request into a page request and reports the total', async () => {
    // Arrange
    const fixture = TestBed.createComponent(AssetContentGridComponent);
    fixture.componentRef.setInput('kind', 'text');
    fixture.componentRef.setInput('slug', 'a-translation');
    fixture.componentRef.setInput('template', 'word');
    fixture.detectChanges();

    // ngOnInit's initDraft() -> loadAllEntries(1) fires first; give it a
    // draft id and a word-shaped first page so it derives the template and
    // stops (word never finishes the client-side pagination loop).
    flushDraft(httpMock, 'a-translation', 7);
    httpMock
      .expectOne((r) => r.url.includes('entries/'))
      .flush({
        results: [
          {
            unit_type: 'word',
            unit_id: 1,
            label: '1:1:1',
            reference_text: '',
            surah: 1,
            ayah: 1,
            text: '',
            order: 1,
          },
        ],
        count: 77431,
      });

    const datasource = fixture.componentInstance.buildDatasource();
    const successCallback = jasmine.createSpy('successCallback');
    const params: IGetRowsParams = {
      api: {} as GridApi,
      context: {},
      startRow: 100,
      endRow: 200,
      successCallback,
      failCallback: jasmine.createSpy('failCallback'),
      sortModel: [],
      filterModel: {},
    };

    // Act — getRows saves pending edits first, then fetches
    datasource.getRows(params);
    await new Promise((resolve) => setTimeout(resolve));
    // The live grid (template bound) also fetched its own first block; drain it.
    const req = httpMock.expectOne(
      (r) => r.url.includes('entries/') && r.params.get('page') === '2'
    );
    req.flush({ results: [{ unit_id: 101, text: '' }], count: 77431 });
    drainEntries();

    // Assert
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('page_size')).toBe('100');
    expect(req.request.params.has('filters')).toBeFalse();
    expect(successCallback).toHaveBeenCalledWith([{ unit_id: 101, text: '' }], 77431);
  });

  it('sends the grid filter model to the server and reports the filtered total', async () => {
    // Arrange
    const fixture = TestBed.createComponent(AssetContentGridComponent);
    fixture.componentRef.setInput('kind', 'text');
    fixture.componentRef.setInput('slug', 'a-filtered-tafsir');
    fixture.componentRef.setInput('template', 'ayah');
    fixture.detectChanges();
    flushDraft(httpMock, 'a-filtered-tafsir', 9);
    httpMock.expectOne((r) => r.url.includes('entries/')).flush({ results: [], count: 6236 });
    const filterModel = {
      surah: { filterType: 'number', type: 'equals', filter: 2 },
      text: { filterType: 'text', type: 'contains', filter: 'mercy' },
    };
    const successCallback = jasmine.createSpy('successCallback');

    // Act
    fixture.componentInstance.buildDatasource().getRows({
      api: {} as GridApi,
      context: {},
      startRow: 0,
      endRow: 100,
      successCallback,
      failCallback: jasmine.createSpy('failCallback'),
      sortModel: [],
      filterModel,
    });
    await new Promise((resolve) => setTimeout(resolve));
    // The live grid (template bound) also fetched its own first block; drain it.
    const req = httpMock.expectOne((r) => r.url.includes('entries/') && r.params.has('filters'));
    req.flush({ results: [], count: 12 });

    // Assert
    expect(JSON.parse(req.request.params.get('filters') ?? 'null')).toEqual(filterModel);
    expect(successCallback).toHaveBeenCalledWith([], 12);
    expect(fixture.componentInstance.entriesTotal()).toBe(12);
    drainEntries();
  });

  it('shows the loading overlay while a first block (e.g. after a filter change) is in flight', async () => {
    // Arrange
    const fixture = TestBed.createComponent(AssetContentGridComponent);
    fixture.componentRef.setInput('kind', 'text');
    fixture.componentRef.setInput('slug', 'a-loading-tafsir');
    fixture.componentRef.setInput('template', 'ayah');
    fixture.detectChanges();
    flushDraft(httpMock, 'a-loading-tafsir', 11);
    httpMock.expectOne((r) => r.url.includes('entries/')).flush({ results: [], count: 6236 });
    await new Promise((resolve) => setTimeout(resolve));
    drainEntries();
    const grid = fixture.componentInstance;
    const getRows = (startRow: number) =>
      grid.buildDatasource().getRows({
        api: {} as GridApi,
        context: {},
        startRow,
        endRow: startRow + 100,
        successCallback: jasmine.createSpy('successCallback'),
        failCallback: jasmine.createSpy('failCallback'),
        sortModel: [],
        filterModel: { text: { filterType: 'text', type: 'contains', filter: 'x' } },
      });

    // Act — a scroll block alone doesn't show the overlay
    getRows(100);
    await new Promise((resolve) => setTimeout(resolve));
    const scrollLoading = grid.refreshing();
    httpMock.expectOne((r) => r.url.includes('entries/')).flush({ results: [], count: 1 });

    // Act — a first block does, until its response arrives
    getRows(0);
    const loadingBeforeResponse = grid.refreshing();
    await new Promise((resolve) => setTimeout(resolve));
    httpMock.expectOne((r) => r.url.includes('entries/')).flush({ results: [], count: 1 });

    // Assert
    expect(scrollLoading).toBeFalse();
    expect(loadingBeforeResponse).toBeTrue();
    expect(grid.refreshing()).toBeFalse();
  });

  it('shows "all changes saved" only after an edit is saved, not on open', async () => {
    // Arrange — opening the editor always creates or reuses a draft
    const fixture = TestBed.createComponent(AssetContentGridComponent);
    fixture.componentRef.setInput('kind', 'text');
    fixture.componentRef.setInput('slug', 'a-saved-tafsir');
    fixture.detectChanges();
    flushDraft(httpMock, 'a-saved-tafsir', 9);
    httpMock.expectOne((r) => r.url.includes('entries/')).flush({ results: [], count: 0 });
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 50));
    for (const req of httpMock.match((r) => r.method === 'GET' && r.url.includes('entries/'))) {
      req.flush({ results: [], count: 0 });
    }
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    // Assert — nothing was edited, so nothing claims to be saved
    expect(el.querySelector('.content-grid__saved')).toBeNull();

    // Act — edit a cell and let it save
    const grid = fixture.componentInstance;
    grid.onCellValueChanged({ data: { unit_id: 1, text: 'new' }, oldValue: '' } as never);
    const saved = grid.keepDraftOnLeave();
    httpMock.expectOne((r) => r.method === 'PATCH' && r.url.includes('entries/')).flush([]);
    expect(await saved).toBeTrue();
    // A save re-counts the draft's changes (for the Commit button).
    httpMock.expectOne((r) => r.url.includes('pending-diff/')).flush({ results: [], count: 1 });
    fixture.detectChanges();

    // Assert
    expect(el.querySelector('.content-grid__saved')).not.toBeNull();
  });

  it('scrolls an ayah asset through the infinite datasource too', async () => {
    // Arrange — no template bound: the one-row probe tells the grid it's ayah
    const fixture = TestBed.createComponent(AssetContentGridComponent);
    fixture.componentRef.setInput('kind', 'text');
    fixture.componentRef.setInput('slug', 'an-ayah-tafsir');
    fixture.detectChanges();
    flushDraft(httpMock, 'an-ayah-tafsir', 5);
    const probe = httpMock.expectOne((r) => r.url.includes('entries/'));
    expect(probe.request.params.get('page_size')).toBe('1');
    probe.flush({
      results: [
        {
          unit_type: 'ayah',
          unit_id: 1,
          label: '1:1',
          reference_text: '',
          surah: 1,
          ayah: 1,
          text: '',
          order: 1,
        },
      ],
      count: 6236,
    });

    // Act
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Assert — the live grid asked the datasource for its first block
    const block = httpMock.expectOne((r) => r.url.includes('entries/'));
    expect(block.request.params.get('page')).toBe('1');
    expect(block.request.params.get('page_size')).toBe(
      String(fixture.componentInstance.cacheBlockSize)
    );
    block.flush({ results: [], count: 6236 });
  });

  it('scrolls a word asset through the infinite datasource when the template input is unbound', async () => {
    // Arrange — the real editor page binds no `template`, so the grid only
    // learns it from the first page of rows. `rowModelType` is an @initial AG
    // Grid option: the live grid must be created *after* that, or it stays
    // client-side with no rows and never asks the datasource for a block.
    const fixture = TestBed.createComponent(AssetContentGridComponent);
    fixture.componentRef.setInput('kind', 'text');
    fixture.componentRef.setInput('slug', 'a-word-tafsir');
    fixture.detectChanges();
    flushDraft(httpMock, 'a-word-tafsir', 3);
    httpMock
      .expectOne((r) => r.url.includes('entries/'))
      .flush({
        results: [
          {
            unit_type: 'word',
            unit_id: 1,
            label: '1:1:1',
            reference_text: 'بِسْمِ',
            surah: 1,
            ayah: 1,
            text: '',
            order: 1,
          },
        ],
        count: 77431,
      });

    // Act
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Assert — the live grid requested its first block from the datasource.
    const block = httpMock.expectOne((r) => r.url.includes('entries/'));
    expect(block.request.params.get('page')).toBe('1');
    expect(block.request.params.get('page_size')).toBe(
      String(fixture.componentInstance.cacheBlockSize)
    );
    block.flush({ results: [], count: 77431 });
  });

  it('reports the total unit count for a word asset in the page title', () => {
    const fixture = TestBed.createComponent(AssetContentGridComponent);
    fixture.componentRef.setInput('kind', 'text');
    fixture.componentRef.setInput('slug', 'a-counted-tafsir');
    fixture.detectChanges();
    flushDraft(httpMock, 'a-counted-tafsir', 4);

    httpMock
      .expectOne((r) => r.url.includes('entries/'))
      .flush({
        results: [
          {
            unit_type: 'word',
            unit_id: 1,
            label: '1:1:1',
            reference_text: 'بِسْمِ',
            surah: 1,
            ayah: 1,
            text: '',
            order: 1,
          },
        ],
        count: 77432,
      });

    expect(fixture.componentInstance.entriesTotal()).toBe(77432);
    fixture.destroy();
  });
});

describe('AssetContentGridComponent opening', () => {
  let httpMock: HttpTestingController;
  let remembered: string | null;

  const draftFor = (language: string, template?: 'ayah'): ContentDraftVersion => ({
    id: 9,
    asset_id: 1,
    language,
    name: '',
    label_en: '',
    label_ar: '',
    summary_en: '',
    summary_ar: '',
    state: 'draft',
    entries_count: 0,
    created_at: '2026-01-01T00:00:00Z',
    column_keys: ['text'],
    requires_major: false,
    template,
  });
  const languages = [
    { language: 'ar', is_source: true, is_available: true },
    { language: 'en', is_source: false, is_available: true },
  ];

  beforeEach(async () => {
    remembered = null;
    await TestBed.configureTestingModule({
      imports: [AssetContentGridComponent, TranslateModule.forRoot()],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        ANONYMOUS,
        {
          provide: LastActiveLanguageService,
          useValue: { get: () => remembered, set: () => void 0 },
        },
      ],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  function open(slug: string) {
    const fixture = TestBed.createComponent(AssetContentGridComponent);
    fixture.componentRef.setInput('kind', 'text');
    fixture.componentRef.setInput('slug', slug);
    fixture.detectChanges();
    httpMock
      .expectOne((r) => r.url.includes(slug) && r.url.endsWith('/columns/'))
      .flush([{ key: 'text', label_en: '', label_ar: '', order: 0, committed: false }]);
    // No signed-in user may view issue reports here, so the grid asks for none.
    httpMock.expectNone((r) => r.url.includes(slug) && r.url.endsWith('/issues/'));
    return fixture;
  }

  it('opens the draft while the languages are still loading', () => {
    // Arrange / Act
    open('early-tafsir');

    // Assert — both requests are in flight at once; the source is the server's default
    const draft = httpMock.expectOne((r) => r.url.includes('draft/'));
    expect(draft.request.body).toEqual({});
    httpMock.expectOne((r) => r.url.includes('languages/')).flush(languages);
    draft.flush(draftFor('ar', 'ayah'));
    httpMock.expectOne((r) => r.url.includes('pending-diff/')).flush({ results: [], count: 0 });
  });

  it('opens the remembered language early', () => {
    // Arrange
    remembered = 'en';

    // Act
    open('remembered-tafsir');

    // Assert
    const draft = httpMock.expectOne((r) => r.url.includes('draft/'));
    expect(draft.request.body).toEqual({ language: 'en' });
    httpMock.expectOne((r) => r.url.includes('languages/')).flush(languages);
    draft.flush(draftFor('en', 'ayah'));
    httpMock.expectOne((r) => r.url.includes('pending-diff/')).flush({ results: [], count: 0 });
  });

  it('opens the source draft when the remembered language is gone', () => {
    // Arrange — "fr" was removed since it was last edited
    remembered = 'fr';
    const fixture = open('gone-tafsir');

    // Act
    httpMock.expectOne((r) => r.url.includes('languages/')).flush(languages);
    httpMock
      .expectOne((r) => r.url.includes('draft/'))
      .flush(
        { error_name: 'language_not_available', message: 'x' },
        { status: 404, statusText: 'Not Found' }
      );

    // Assert — the editor falls back to the source language, quietly
    const retry = httpMock.expectOne((r) => r.url.includes('draft/'));
    expect(retry.request.body).toEqual({ language: 'ar' });
    retry.flush(draftFor('ar', 'ayah'));
    httpMock.expectOne((r) => r.url.includes('pending-diff/')).flush({ results: [], count: 0 });
    expect(fixture.componentInstance.selectedLanguage()).toBe('ar');
  });

  it('skips the one-row probe when the draft names its template', async () => {
    // Arrange
    const fixture = open('templated-tafsir');
    httpMock.expectOne((r) => r.url.includes('languages/')).flush(languages);
    httpMock.expectOne((r) => r.url.includes('draft/')).flush(draftFor('ar', 'ayah'));
    httpMock.expectOne((r) => r.url.includes('pending-diff/')).flush({ results: [], count: 0 });

    // Act
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Assert — the only entries request is the grid's first block
    const block = httpMock.expectOne((r) => r.url.includes('entries/'));
    expect(block.request.params.get('page_size')).toBe(
      String(fixture.componentInstance.cacheBlockSize)
    );
    block.flush({ results: [], count: 6236 });
    expect(fixture.componentInstance.effectiveTemplate()).toBe('ayah');
    fixture.destroy();
  });
});
