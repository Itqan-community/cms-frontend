import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import type { AyahReviewRow } from '../../models/audio-timestamps.models';
import { TimingAyahPanelComponent } from './timing-ayah-panel.component';

const ROW: AyahReviewRow = {
  ayah: {
    ayahKey: '2:5',
    number: 5,
    text: 'أُوْلَٰٓئِكَ عَلَىٰ هُدٗى',
    startMs: 79_800,
    endMs: 91_000,
    reviewStatus: 'unreviewed',
    reviewedBy: null,
    reviewedAt: null,
  },
  severity: 0.9,
  reasons: [{ reason: 'edge-in-sound', edge: 'start' }],
  suspect: true,
};

describe('TimingAyahPanelComponent', () => {
  let fixture: ComponentFixture<TimingAyahPanelComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TimingAyahPanelComponent, TranslateModule.forRoot()],
    });
    fixture = TestBed.createComponent(TimingAyahPanelComponent);
    fixture.componentRef.setInput('row', ROW);
    fixture.componentRef.setInput('canEdit', true);
    fixture.detectChanges();
  });

  it('shows Uthmani text and reasons', () => {
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.ayah-panel__text')?.textContent).toContain(ROW.ayah.text);
    expect(el.querySelector('.ayah-panel__reasons')?.textContent).toContain(
      'ADMIN.AUDIO.TIMESTAMPS.SUSPECT.edge-in-sound'
    );
    expect(el.querySelector('.ayah-panel__times')?.textContent).toContain('00:01:19.800');
  });

  it('says who reviewed the ayah and when', () => {
    fixture.componentRef.setInput('row', {
      ...ROW,
      ayah: {
        ...ROW.ayah,
        reviewStatus: 'approved',
        reviewedBy: 'Reviewer',
        reviewedAt: '2026-12-02T10:00:00Z',
      },
    });
    fixture.detectChanges();

    const review = (fixture.nativeElement as HTMLElement).querySelector('.ayah-panel__reviewed');
    expect(review?.textContent).toContain('REVIEWED_BY');
    expect(fixture.componentInstance.reviewedWhen()).toContain('2026');
  });

  describe('words', () => {
    const word = (order: number, startMs: number, endMs: number, extra = {}) => ({
      ayahKey: '2:5',
      ayahNumber: 5,
      order,
      position: order,
      text: `w${order}`,
      startMs,
      endMs,
      confidence: 1,
      repetitionType: '',
      ...extra,
    });

    beforeEach(() => {
      fixture.componentRef.setInput('words', [
        word(1, 79_800, 80_500),
        word(2, 80_600, 81_400, { confidence: 0.7 }),
        word(3, 81_500, 82_000, { repetitionType: 'waqf_ibtida' }),
      ]);
      fixture.componentRef.setInput('confidenceThreshold', 90);
      fixture.componentRef.setInput('playheadMs', 80_700);
      fixture.detectChanges();
    });

    const chips = () => [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        '.ayah-panel__word'
      ),
    ];

    it('shows a chip per recited word and highlights the one playing', () => {
      expect(chips().map((c) => c.textContent?.trim())).toEqual([
        jasmine.stringContaining('w1'),
        jasmine.stringContaining('w2'),
        jasmine.stringContaining('w3'),
      ]);
      expect(chips()[1].classList).toContain('ayah-panel__word--current');
      expect(chips()[0].classList).not.toContain('ayah-panel__word--current');
    });

    it('marks low-confidence words and repetitions', () => {
      expect(chips()[1].classList).toContain('ayah-panel__word--low');
      expect(chips()[2].classList).toContain('ayah-panel__word--repetition');
    });

    it('a chip plays its word', () => {
      const played = jasmine.createSpy('playWord');
      fixture.componentInstance.playWord.subscribe(played);

      chips()[0].click();

      expect(played).toHaveBeenCalledWith(jasmine.objectContaining({ order: 1 }));
    });
  });

  it('lists the ayah’s sentences with their text; a click plays one', () => {
    fixture.componentRef.setInput('sentences', [
      {
        index: 4,
        startAyah: 5,
        endAyah: 5,
        text: 'أُوْلَٰٓئِكَ',
        startMs: 79_800,
        endMs: 85_000,
        confidence: null,
        repetitionType: '',
      },
      {
        index: 5,
        startAyah: 5,
        endAyah: 5,
        text: 'عَلَىٰ هُدٗى',
        startMs: 85_000,
        endMs: 91_000,
        confidence: null,
        repetitionType: 'mystery_type',
      },
    ]);
    const played = jasmine.createSpy('playSentence');
    fixture.componentInstance.playSentence.subscribe(played);
    fixture.detectChanges();

    const items = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
      '.ayah-panel__sentence'
    );
    expect(items.length).toBe(2);
    expect(items[1].textContent).toContain('عَلَىٰ هُدٗى');
    expect(fixture.componentInstance.repetitionLabel('mystery_type')).toBe('mystery_type');
    items[0].click();
    expect(played).toHaveBeenCalledWith(jasmine.objectContaining({ index: 4 }));
  });

  it('shows a confidence of 0 %', () => {
    fixture.componentRef.setInput('row', { ...ROW, ayah: { ...ROW.ayah, confidence: 0 } });
    fixture.detectChanges();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.ayah-panel__confidence')
    ).not.toBeNull();
  });

  it('shows the aligner confidence when there is one', () => {
    fixture.componentRef.setInput('row', { ...ROW, ayah: { ...ROW.ayah, confidence: 0.82 } });
    fixture.detectChanges();

    expect(fixture.componentInstance.confidencePercent()).toBe(82);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.ayah-panel__confidence--low')
    ).not.toBeNull();
  });

  it('edit times and reset emit', () => {
    const edit = jasmine.createSpy('editTimes');
    const reset = jasmine.createSpy('resetTimes');
    fixture.componentInstance.editTimes.subscribe(edit);
    fixture.componentInstance.resetTimes.subscribe(reset);
    const el = fixture.nativeElement as HTMLElement;

    el.querySelector<HTMLButtonElement>('.ayah-panel__edit')!.click();
    el.querySelector<HTMLButtonElement>('.ayah-panel__reset')!.click();

    expect(edit).toHaveBeenCalled();
    expect(reset).toHaveBeenCalled();
  });

  it('approve emits', () => {
    const approved = jasmine.createSpy('approve');
    fixture.componentInstance.approve.subscribe(approved);

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.ayah-panel__approve')!
      .click();

    expect(approved).toHaveBeenCalled();
  });

  it('hides the review actions without edit rights', () => {
    fixture.componentRef.setInput('canEdit', false);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.ayah-panel__approve')).toBeNull();
  });
});
