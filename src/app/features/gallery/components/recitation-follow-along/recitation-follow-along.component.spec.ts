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

  /** Ids of the highlighted words, in reading order. */
  function activeWords(fixture: { nativeElement: unknown }): (string | null)[] {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.follow-along__word.is-active')
    ).map((el) => el.getAttribute('data-word'));
  }

  it('starts on the finest level and highlights the written words a timed segment covers', () => {
    // Arrange: 1:1's two words, the second recited again (a restart), then 1:2 as one segment
    const fixture = render(['ayah', 'word'], 1300);
    const word = (
      ayah: string,
      position: number,
      end: number,
      start_ms: number,
      end_ms: number
    ) => ({
      ayah_key: ayah,
      order: 1,
      position,
      end_position: end,
      text: '',
      start_ms,
      end_ms,
      repetition_type: null,
    });

    // Act
    flush('word', {
      entries: [
        word('1:1', 1, 1, 0, 500),
        word('1:1', 2, 2, 500, 1000),
        { ...word('1:1', 2, 2, 1200, 1600), repetition_type: 'waqf_ibtida' },
        word('1:2', 1, 2, 2000, 3000),
      ],
    });
    fixture.detectChanges();

    // Assert: the repetition lights the word where it is written
    expect(activeWords(fixture)).toEqual(['1:1#2']);
    fixture.componentRef.setInput('positionMs', 2500);
    fixture.detectChanges();
    expect(activeWords(fixture)).toEqual(['1:2#1', '1:2#2']);
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.follow-along__gap.is-active').length).toBe(1);
    expect(element.textContent).toContain('الحمد');
  });

  it('highlights the whole ayah at ayah level', () => {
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
    expect(activeWords(fixture)).toEqual(['1:2#1', '1:2#2']);
  });

  it('highlights a sentence across ayahs from its first word to its last', () => {
    // Arrange
    const fixture = render(['ayah', 'sentence'], 100);

    // Act
    flush('sentence', {
      levels: ['ayah', 'sentence'],
      entries: [
        {
          index: 1,
          start_ayah_key: '1:1',
          start_position: 2,
          end_ayah_key: '1:2',
          end_position: 1,
          start_ms: 0,
          end_ms: 1000,
        },
      ],
    });
    fixture.detectChanges();

    // Assert
    expect(activeWords(fixture)).toEqual(['1:1#2', '1:2#1']);
  });

  it('highlights nothing while an entry that could not be placed is recited', () => {
    // Arrange
    const fixture = render(['word'], 100);

    // Act
    flush('word', {
      levels: ['word'],
      entries: [{ ayah_key: '1:1', position: null, end_position: null, start_ms: 0, end_ms: 500 }],
    });
    fixture.detectChanges();

    // Assert
    expect(activeWords(fixture)).toEqual([]);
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

  it('asks the player to jump to where a clicked word or an ayah number is first recited', () => {
    // Arrange: 1:1's first word is timed twice (a restart); 1:2 is untimed
    const fixture = render(['word']);
    flush('word', {
      levels: ['word'],
      entries: [
        { ayah_key: '1:1', position: 1, end_position: 1, start_ms: 400, end_ms: 800 },
        { ayah_key: '1:1', position: 2, end_position: 2, start_ms: 800, end_ms: 1200 },
        { ayah_key: '1:1', position: 1, end_position: 1, start_ms: 1500, end_ms: 1900 },
      ],
    });
    fixture.detectChanges();
    const seeks: number[] = [];
    fixture.componentInstance.seek.subscribe((ms) => seeks.push(ms));
    const element = fixture.nativeElement as HTMLElement;
    const numbers = element.querySelectorAll<HTMLElement>('.follow-along__number');

    // Act
    element.querySelector<HTMLElement>('[data-word="1:1#2"]')!.click();
    element.querySelector<HTMLElement>('[data-word="1:1#1"]')!.click();
    element.querySelector<HTMLElement>('[data-word="1:2#1"]')!.click();
    numbers[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    numbers[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    // Assert: untimed 1:2 asks for nothing
    expect(seeks).toEqual([800, 400, 400]);
  });

  it('keeps each ayah-end marker on the line of its last word', () => {
    // Arrange
    const fixture = render(['ayah']);

    // Act
    flush('ayah', { levels: ['ayah'], entries: [] });
    fixture.detectChanges();

    // Assert
    const number = (fixture.nativeElement as HTMLElement).querySelector('.follow-along__number')!;
    expect(number.previousElementSibling?.textContent).toBe('\u00a0');
  });
});
