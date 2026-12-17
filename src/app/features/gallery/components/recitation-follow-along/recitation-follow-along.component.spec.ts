import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideIcons } from '@ng-icons/core';
import { lucideChevronLeft, lucideChevronRight } from '@ng-icons/lucide';
import { TranslateModule } from '@ngx-translate/core';
import type { QvpLitePage, QvpLiteWord } from '@quran.ws/engine/lite';
import { Observable, Subject, of, throwError } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import type { TimingLevel } from '../../../../shared/components/timing-level-badge/timing-level-badge.component';
import type { RecitationPreviewTimings, TimingEntry } from '../../models/assets.model';
import {
  MushafPagesService,
  type MushafPage,
  type MushafPageRange,
} from '../../services/mushaf-pages.service';
import {
  RecitationFollowAlongComponent,
  activeEntry,
  wordAt,
} from './recitation-follow-along.component';

const URL = `${environment.API_BASE_URL}/assets/9/recitation-preview/surahs/1/timings/`;
const AYAHS = [
  { ayah_key: '1:1', text: 'بِسۡمِ ٱللَّهِ' },
  { ayah_key: '1:2', text: 'ٱلۡحَمۡدُ لِلَّهِ' },
];

/**
 * A printed page holding the given `[surah, ayah, word, text]`, each word 20 units wide on one
 * line, with its ink from 100 units down (as on the opening pages).
 */
function page(number: number, words: [number, number, number, string][]): MushafPage {
  const records: QvpLiteWord[] = words.map(([surah, ayah, word, text], index) => ({
    index,
    surah,
    ayah,
    word,
    text,
    lineIndex: 0,
    box: [300 - 20 * (index + 1), 110, 300 - 20 * index, 130],
  }));
  const page = {
    width: 345,
    height: 550,
    number,
    words: records,
    draw: () => undefined,
    drawWords: jasmine.createSpy('drawWords'),
    drawDecorations: () => undefined,
    hitTest: (x: number, y: number) =>
      records.find(({ box: [x0, y0, x1, y1] }) => x >= x0 && x <= x1 && y >= y0 && y <= y1) ?? null,
  } as unknown as QvpLitePage;
  return { page, top: 100, bottom: 200 };
}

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

describe('wordAt', () => {
  // Words 20 units wide from x=300 leftwards, on a line from y=110 to 130.
  const { page: printed } = page(1, [
    [1, 1, 1, 'بِسْمِ'],
    [1, 1, 2, 'ٱللَّهِ'],
  ]);

  it('finds the word under the point, or the nearest on its line when the point is just beside one', () => {
    // Arrange / Act / Assert
    expect(wordAt(printed, 290, 120)?.word).toBe(1);
    expect(wordAt(printed, 304, 120)?.word).toBe(1);
    expect(wordAt(printed, 255, 120)?.word).toBe(2);
  });

  it('finds nothing far from any word or off the line', () => {
    // Arrange / Act / Assert
    expect(wordAt(printed, 200, 120)).toBeNull();
    expect(wordAt(printed, 290, 140)).toBeNull();
  });
});

describe('RecitationFollowAlongComponent', () => {
  let httpMock: HttpTestingController;
  let ranges: Observable<MushafPageRange[]>;
  let pages: Record<number, MushafPage>;

  const PAGE_1 = page(1, [
    [1, 1, 1, 'بِسْمِ'],
    [1, 1, 2, 'ٱللَّهِ'],
    [1, 2, 1, 'ٱلْحَمْدُ'],
  ]);
  const PAGE_2 = page(2, [[1, 2, 2, 'لِلَّهِ']]);

  function render(levels: TimingLevel[], positionMs = 0) {
    const fixture = TestBed.createComponent(RecitationFollowAlongComponent);
    fixture.componentRef.setInput('assetId', 9);
    fixture.componentRef.setInput('surahNumber', 1);
    fixture.componentRef.setInput('surahName', 'الفاتحة');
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
    ranges = of([
      { page: 1, first: 1001, last: 1002 },
      { page: 2, first: 1002, last: 1002 },
    ]);
    pages = { 1: PAGE_1, 2: PAGE_2 };
    const service: Partial<MushafPagesService> = {
      surahPages: () => ranges,
      page: (n: number) => (pages[n] ? of(pages[n]) : throwError(() => new Error('404'))),
    };
    await TestBed.configureTestingModule({
      imports: [RecitationFollowAlongComponent, TranslateModule.forRoot()],
      providers: [
        provideIcons({ lucideChevronLeft, lucideChevronRight }),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        { provide: MushafPagesService, useValue: service },
      ],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('starts on the finest level and follows the words a timed segment covers, repetitions included', () => {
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
      position,
      end_position: end,
      start_ms,
      end_ms,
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

    // Assert
    expect(fixture.componentInstance.activeWords()).toEqual(['1:1#2']);
    fixture.componentRef.setInput('positionMs', 2500);
    fixture.detectChanges();
    expect(fixture.componentInstance.activeWords()).toEqual(['1:2#1', '1:2#2']);
  });

  it('follows the whole ayah at ayah level and a sentence across ayahs at sentence level', () => {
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
    const sentence = fixture.componentInstance.activeWords();
    fixture.componentInstance.level.set('ayah');
    fixture.detectChanges();
    flush('ayah', {
      levels: ['ayah', 'sentence'],
      entries: [{ ayah_key: '1:2', start_ms: 0, end_ms: 900 }],
    });
    fixture.detectChanges();

    // Assert
    expect(sentence).toEqual(['1:1#2', '1:2#1']);
    expect(fixture.componentInstance.activeWords()).toEqual(['1:2#1', '1:2#2']);
  });

  it('matches each printed word of the surah to our text and turns to the page being recited', () => {
    // Arrange: 1:2's second word is on page 2
    const fixture = render(['word'], 0);
    flush('word', {
      levels: ['word'],
      entries: [
        { ayah_key: '1:1', position: 1, end_position: 1, start_ms: 0, end_ms: 500 },
        { ayah_key: '1:2', position: 2, end_position: 2, start_ms: 2000, end_ms: 2500 },
      ],
    });
    fixture.detectChanges();
    const component = fixture.componentInstance;

    // Act
    fixture.componentRef.setInput('positionMs', 2200);
    fixture.detectChanges();
    fixture.detectChanges();

    // Assert
    expect(component.idsByPage().get(1)).toEqual(['1:1#1', '1:1#2', '1:2#1']);
    expect(component.pageNumber()).toBe(2);
    expect(component.idsByPage().get(2)).toEqual(['1:2#2']);
  });

  it('stops following the recitation after a turn by hand, until a word is clicked or the recitation reaches that page', () => {
    // Arrange: 1:1 on page 1, 1:2's second word on page 2
    const fixture = render(['word'], 0);
    flush('word', {
      levels: ['word'],
      entries: [
        { ayah_key: '1:1', position: 1, end_position: 1, start_ms: 0, end_ms: 500 },
        { ayah_key: '1:1', position: 2, end_position: 2, start_ms: 500, end_ms: 1000 },
        { ayah_key: '1:2', position: 2, end_position: 2, start_ms: 2000, end_ms: 2500 },
      ],
    });
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const at = (ms: number) => {
      fixture.componentRef.setInput('positionMs', ms);
      fixture.detectChanges();
      fixture.detectChanges();
      return component.pageNumber();
    };
    component.turn(1); // read ahead while 1:1 is recited

    // Act
    const whileReadingAhead = at(700);
    const reachedIt = at(2200);
    component.turn(-1);
    const turnedBack = at(2300);
    component.jump('1:1#1');
    const afterClick = at(100);

    // Assert
    expect(whileReadingAhead).toBe(2);
    expect(reachedIt).toBe(2);
    expect(turnedBack).toBe(1);
    expect(afterClick).toBe(1);
    expect(at(2200)).toBe(2);
  });

  it('puts the next page on the left and the previous on the right, in any interface language', () => {
    // Arrange
    document.documentElement.setAttribute('dir', 'rtl');
    const fixture = render(['word']);
    flush('word', { levels: ['word'] });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    // Act
    const next = el.querySelector('.follow-along__turn--next')!.getBoundingClientRect();
    const previous = el.querySelector('.follow-along__turn--previous')!.getBoundingClientRect();
    const page = el.querySelector('.follow-along__sheet')!.getBoundingClientRect();
    document.documentElement.removeAttribute('dir');

    // Assert
    expect(next.right).toBeLessThanOrEqual(page.left);
    expect(previous.left).toBeGreaterThanOrEqual(page.right);
  });

  it('turns pages by hand within the surah', () => {
    // Arrange
    const fixture = render(['word']);
    flush('word', { levels: ['word'] });
    fixture.detectChanges();
    const component = fixture.componentInstance;

    // Act
    component.turn(1);
    component.turn(1);
    const last = component.pageNumber();
    component.turn(-1);

    // Assert
    expect(last).toBe(2);
    expect(component.pageNumber()).toBe(1);
  });

  it('asks the player to jump to where a clicked word is first recited', async () => {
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
    await new Promise((resolve) => setTimeout(resolve, 50)); // the canvas learns its width
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const seeks: number[] = [];
    component.seek.subscribe((ms) => seeks.push(ms));
    // Read the scale off the drawn canvas: the page is 345 units wide plus 12 px each side,
    // and its ink band starts 100 units down.
    const canvas = (fixture.nativeElement as HTMLElement).querySelector('canvas')!;
    const scale = (parseFloat(canvas.style.width) - 24) / 345;
    const at = (word: number) => 12 + (300 - 20 * word - 10) * scale; // a word's centre, in CSS px
    const y = 12 + (120 - 100) * scale;

    // Act
    component.jump(component.idAt(at(1), y)); // 1:1 word 2
    component.jump(component.idAt(at(0), y)); // 1:1 word 1
    component.jump(component.idAt(at(2), y)); // 1:2, untimed

    // Assert
    expect(seeks).toEqual([800, 400]);
  });

  it('lets the keyboard move word by word in reading order, play from a word and turn the page at its end', () => {
    // Arrange: page 1 holds 1:1 (two words) and 1:2's first word; page 2 holds 1:2's second
    const fixture = render(['word']);
    flush('word', {
      levels: ['word'],
      entries: [
        { ayah_key: '1:1', position: 1, end_position: 1, start_ms: 400, end_ms: 800 },
        { ayah_key: '1:1', position: 2, end_position: 2, start_ms: 800, end_ms: 1200 },
        { ayah_key: '1:2', position: 2, end_position: 2, start_ms: 2000, end_ms: 2500 },
      ],
    });
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const canvas = (fixture.nativeElement as HTMLElement).querySelector('canvas')!;
    const seeks: number[] = [];
    component.seek.subscribe((ms) => seeks.push(ms));
    const press = (key: string) => {
      canvas.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
      fixture.detectChanges();
    };

    // Act
    canvas.dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    const first = component.focusedWord();
    press('ArrowLeft'); // forward, in right-to-left reading
    const second = component.focusedWord();
    press('Enter');
    press('End');
    press('ArrowDown'); // past the page's last word
    const turned = [component.pageNumber(), component.focusedWord()];
    press('ArrowRight'); // back onto page 1's last word
    const back = [component.pageNumber(), component.focusedWord()];

    // Assert
    expect([first, second]).toEqual(['1:1#1', '1:1#2']);
    expect(seeks).toEqual([800]);
    expect(turned).toEqual([2, '1:2#2']);
    expect(back).toEqual([1, '1:2#1']);
    expect(canvas.getAttribute('tabindex')).toBe('0');
  });

  it('keeps the keyboard on the page shown when the recitation turns it, or the page loads late', () => {
    // Arrange: the canvas takes focus before the printed page has loaded
    const late = new Subject<MushafPage>();
    const service = TestBed.inject(MushafPagesService);
    const loadPage = service.page.bind(service);
    spyOn(service, 'page').and.callFake((n: number) => (n === 1 ? late : loadPage(n)));
    const fixture = render(['word']);
    const component = fixture.componentInstance;
    flush('word', {
      levels: ['word'],
      entries: [
        { ayah_key: '1:1', position: 1, end_position: 1, start_ms: 400, end_ms: 800 },
        { ayah_key: '1:2', position: 2, end_position: 2, start_ms: 2000, end_ms: 2500 },
      ],
    });
    fixture.detectChanges();
    const canvas = (fixture.nativeElement as HTMLElement).querySelector('canvas')!;
    canvas.dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    const beforeWords = component.focusedWord();

    // Act
    late.next(PAGE_1);
    fixture.detectChanges();
    const onArrival = component.focusedWord();
    fixture.componentRef.setInput('positionMs', 2100); // 1:2's second word, on page 2
    fixture.detectChanges();

    // Assert
    expect(beforeWords).toBeNull();
    expect(onArrival).toBe('1:1#1');
    expect([component.pageNumber(), component.focusedWord()]).toEqual([2, '1:2#2']);
  });

  it('announces the focused word and its ayah to screen readers', () => {
    // Arrange
    const fixture = render(['word']);
    flush('word', { levels: ['word'] });
    fixture.detectChanges();
    const canvas = (fixture.nativeElement as HTMLElement).querySelector('canvas')!;

    // Act
    canvas.dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();

    // Assert
    const live = (fixture.nativeElement as HTMLElement).querySelector('[aria-live="polite"]');
    expect(fixture.componentInstance.focusedLabel()).toBe('GALLERY.FOLLOW_ALONG.WORD_FOCUS');
    expect(live?.textContent?.trim()).toBe('GALLERY.FOLLOW_ALONG.WORD_FOCUS');
  });

  it("shows the backend's message when the timings cannot be loaded", () => {
    // Arrange
    const fixture = render(['ayah']);

    // Act
    httpMock
      .expectOne((req) => req.url === URL)
      .flush(
        { error_name: 'timing_level_not_found', message: 'No timings at this level.' },
        { status: 404, statusText: 'Not Found' }
      );
    fixture.detectChanges();

    // Assert
    const alert = (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('No timings at this level.');
  });

  it('says so when the mushaf page cannot be loaded, keeps the page turns, and tries again', () => {
    // Arrange
    pages = {};
    const fixture = render(['ayah']);
    const element = fixture.nativeElement as HTMLElement;
    flush('ayah', { levels: ['ayah'] });
    fixture.detectChanges();
    const alert = element.querySelector('[role="alert"]')?.textContent ?? '';
    const turns = element.querySelectorAll('.follow-along__turn').length;

    // Act: the page loads on the next try
    pages = { 1: PAGE_1, 2: PAGE_2 };
    element.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    fixture.detectChanges();

    // Assert
    expect(alert).toContain('GALLERY.FOLLOW_ALONG.PAGE_ERROR');
    expect(turns).toBe(2);
    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(fixture.componentInstance.pageShown()).toBeTrue();
  });

  it('clears the sheet when the page turned to cannot be loaded', () => {
    // Arrange: page 1 is drawn, page 2 fails
    pages = { 1: PAGE_1 };
    const fixture = render(['ayah']);
    flush('ayah', { levels: ['ayah'] });
    fixture.detectChanges();
    const canvas = (fixture.nativeElement as HTMLElement).querySelector('canvas')!;
    const clear = spyOn(canvas.getContext('2d')!, 'clearRect').and.callThrough();

    // Act
    fixture.componentInstance.turn(1);
    fixture.detectChanges();

    // Assert
    expect(fixture.componentInstance.pageFailed()).toBeTrue();
    expect(clear).toHaveBeenCalledWith(0, 0, canvas.width, canvas.height);
  });
});
