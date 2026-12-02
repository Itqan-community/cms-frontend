import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import type { AyahReviewRow } from '../../models/audio-timestamps.models';
import { TimingAyahListComponent } from './timing-ayah-list.component';

function row(number: number, suspect = false): AyahReviewRow {
  return {
    ayah: {
      ayahKey: `2:${number}`,
      number,
      text: 'ذَٰلِكَ ٱلۡكِتَٰبُ',
      startMs: number * 1_000,
      endMs: number * 1_000 + 900,
      reviewStatus: 'unreviewed',
      reviewedBy: null,
      reviewedAt: null,
    },
    severity: suspect ? 0.8 : 0,
    reasons: suspect ? [{ reason: 'too-short', edge: null }] : [],
    suspect,
  };
}

describe('TimingAyahListComponent', () => {
  let fixture: ComponentFixture<TimingAyahListComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TimingAyahListComponent, TranslateModule.forRoot()],
    });
    fixture = TestBed.createComponent(TimingAyahListComponent);
  });

  async function render(rows: AyahReviewRow[], filter: 'all' | 'suspects' = 'all') {
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('filter', filter);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const renderedRows = () =>
    (fixture.nativeElement as HTMLElement).querySelectorAll('.ayah-list__row');

  it('filter suspects shows only suspects', async () => {
    await render([row(1), row(2, true), row(3)], 'suspects');

    expect(fixture.componentInstance.visibleRows().map((r) => r.ayah.ayahKey)).toEqual(['2:2']);
  });

  it('renders fewer than 50 rows for 286 ayahs', async () => {
    await render(Array.from({ length: 286 }, (_, i) => row(i + 1)));

    expect(renderedRows().length).toBeGreaterThan(0);
    expect(renderedRows().length).toBeLessThan(50);
  });

  it('a click selects the row', async () => {
    const selected = jasmine.createSpy('select');
    fixture.componentInstance.ayahSelected.subscribe(selected);
    await render([row(1), row(2)]);

    (renderedRows()[1] as HTMLButtonElement).click();

    expect(selected).toHaveBeenCalledWith(
      jasmine.objectContaining({ ayah: jasmine.objectContaining({ ayahKey: '2:2' }) })
    );
  });
});
