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
