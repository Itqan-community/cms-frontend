import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { environment } from '../../../../../environments/environment';
import type { TimingLevel } from '../../../../shared/components/timing-level-badge/timing-level-badge.component';
import type { RecitationPreviewTimings, TimingEntry } from '../../models/assets.model';
import { RecitationFollowAlongComponent, activeEntry } from './recitation-follow-along.component';

const URL = `${environment.API_BASE_URL}/assets/9/recitation-preview/surahs/1/timings/`;
const AYAHS = [
  { ayah_key: '1:1', text: 'بسم الله' },
  { ayah_key: '1:2', text: 'الحمد لله' },
];

describe('activeEntry', () => {
  const entries: TimingEntry[] = [
    { start_ms: 0, end_ms: 1000 },
    { start_ms: 1500, end_ms: 2000 },
  ];

  it('returns the entry being recited, and none before the start or in a gap', () => {
    // Arrange / Act / Assert
    expect(activeEntry(entries, 500)).toBe(entries[0]);
    expect(activeEntry(entries, 1500)).toBe(entries[1]);
    expect(activeEntry(entries, 1200)).toBeNull();
    expect(activeEntry(entries, 2000)).toBeNull();
    expect(activeEntry([], 10)).toBeNull();
  });
});

describe('RecitationFollowAlongComponent', () => {
  let httpMock: HttpTestingController;

  function render(levels: TimingLevel[], positionMs = 0) {
    const fixture = TestBed.createComponent(RecitationFollowAlongComponent);
    fixture.componentRef.setInput('assetId', 9);
    fixture.componentRef.setInput('surahNumber', 1);
    fixture.componentRef.setInput('levels', levels);
    fixture.componentRef.setInput('positionMs', positionMs);
    fixture.detectChanges();
    return fixture;
  }

  function flush(level: TimingLevel, body: Partial<RecitationPreviewTimings>) {
    httpMock
      .expectOne((req) => req.url === URL && req.params.get('level') === level)
      .flush({
        surah_number: 1,
        level,
        levels: ['ayah', 'word'],
        ayahs: AYAHS,
        entries: [],
        ...body,
      });
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RecitationFollowAlongComponent, TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('starts on the finest level and highlights the word being recited where it is written', () => {
    // Arrange: the second word of 1:1 is recited again (a restart) at 1200 ms
    const fixture = render(['ayah', 'word'], 1300);
    const word = (order: number, start: number, end: number, extra: Partial<TimingEntry> = {}) => ({
      ayah_key: '1:1',
      order,
      position: order > 2 ? 2 : order,
      text: order === 1 ? 'بسم' : 'الله',
      start_ms: start,
      end_ms: end,
      repetition_type: null,
      ...extra,
    });

    // Act
    flush('word', {
      entries: [
        word(1, 0, 500),
        word(2, 500, 1000),
        word(3, 1200, 1600, { repetition_type: 'waqf_ibtida' }),
      ],
    });
    fixture.detectChanges();

    // Assert
    const element = fixture.nativeElement as HTMLElement;
    const words = element.querySelectorAll('.follow-along__unit--word');
    expect(words.length).toBe(2);
    expect(words[1].classList).toContain('is-active');
    expect(words[0].classList).not.toContain('is-active');
    expect(element.textContent).toContain('الحمد لله');
  });

  it('highlights the ayah being recited at ayah level', () => {
    // Arrange
    const fixture = render(['ayah'], 1500);

    // Act
    flush('ayah', {
      levels: ['ayah'],
      entries: [
        { ayah_key: '1:1', start_ms: 0, end_ms: 1000 },
        { ayah_key: '1:2', start_ms: 1000, end_ms: 2000 },
      ],
    });
    fixture.detectChanges();

    // Assert
    const active = (fixture.nativeElement as HTMLElement).querySelector('.is-active');
    expect(active?.getAttribute('data-unit')).toBe('1:2');
    expect(active?.textContent).toContain('الحمد لله');
  });

  it("shows the backend's message when the timings cannot be loaded", () => {
    // Arrange
    const fixture = render(['ayah']);

    // Act
    httpMock
      .expectOne((req) => req.url === URL)
      .flush(
        {
          error_name: 'timing_level_not_found',
          message: 'This surah has no timings at this level (ayah).',
        },
        { status: 404, statusText: 'Not Found' }
      );
    fixture.detectChanges();

    // Assert
    const alert = (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('This surah has no timings at this level (ayah).');
  });

  it('asks the player to jump to where a clicked ayah or word is first recited', () => {
    // Arrange
    const fixture = render(['ayah']);
    flush('ayah', {
      levels: ['ayah'],
      entries: [
        { ayah_key: '1:1', start_ms: 0, end_ms: 1000 },
        { ayah_key: '1:2', start_ms: 1000, end_ms: 2000 },
      ],
    });
    fixture.detectChanges();
    const seeks: number[] = [];
    fixture.componentInstance.seek.subscribe((ms) => seeks.push(ms));
    const second = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '[data-unit="1:2"]'
    )!;

    // Act
    second.click();
    second.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    // Assert
    expect(seeks).toEqual([1000, 1000]);
  });
});
