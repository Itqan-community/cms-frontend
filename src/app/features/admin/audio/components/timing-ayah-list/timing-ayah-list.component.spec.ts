import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import type { AyahListFilter, AyahReviewRow } from '../../models/audio-timestamps.models';
import { TimingAyahListComponent, rowNeedsScroll } from './timing-ayah-list.component';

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

  async function render(rows: AyahReviewRow[], filter: AyahListFilter = 'all') {
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('filter', filter);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const renderedRows = () =>
    (fixture.nativeElement as HTMLElement).querySelectorAll('.ayah-list__row');

  it('search finds an ayah by number, key or text without diacritics', async () => {
    const rows = [row(1), row(2), row(3)];
    rows[1] = { ...rows[1], ayah: { ...rows[1].ayah, text: 'ٱلْحَمْدُ لِلَّهِ' } };
    await render(rows);

    fixture.componentInstance.query.set('3');
    expect(fixture.componentInstance.visibleRows().map((r) => r.ayah.ayahKey)).toEqual(['2:3']);
    fixture.componentInstance.query.set('2:1');
    expect(fixture.componentInstance.visibleRows().map((r) => r.ayah.ayahKey)).toEqual(['2:1']);
    fixture.componentInstance.query.set('الحمد');
    expect(fixture.componentInstance.visibleRows().map((r) => r.ayah.ayahKey)).toEqual(['2:2']);
    fixture.componentInstance.query.set('٣');
    expect(fixture.componentInstance.visibleRows().map((r) => r.ayah.ayahKey)).toEqual(['2:3']);
  });

  it('filter suspects shows only suspects', async () => {
    await render([row(1), row(2, true), row(3)], 'suspects');

    expect(fixture.componentInstance.visibleRows().map((r) => r.ayah.ayahKey)).toEqual(['2:2']);
  });

  it('filter issues shows only ayahs with open reports', async () => {
    await render([row(1), { ...row(2), openIssues: 2 }, { ...row(3), openIssues: 0 }], 'issues');

    expect(fixture.componentInstance.visibleRows().map((r) => r.ayah.ayahKey)).toEqual(['2:2']);
  });

  it('offers the reports filter only when reports are shown', async () => {
    const filterLabels = () =>
      Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('.ayah-list__filters button')
      ).map((b) => b.textContent?.trim());
    await render([row(1)]);
    expect(filterLabels()).toContain('ADMIN.AUDIO.TIMESTAMPS.LIST.issues');

    fixture.componentRef.setInput('showReports', false);
    fixture.detectChanges();

    expect(filterLabels()).not.toContain('ADMIN.AUDIO.TIMESTAMPS.LIST.issues');
    expect(filterLabels().length).toBe(4);
  });

  it('a row with open reports shows how many', async () => {
    await render([row(1), { ...row(2), openIssues: 2 }]);

    const badges = (fixture.nativeElement as HTMLElement).querySelectorAll('.ayah-list__issues');
    expect(badges.length).toBe(1);
    expect(badges[0].textContent).toContain('2');
  });

  it('a row shows where the ayah starts and ends', async () => {
    await render([row(2)]);

    const meta = renderedRows()[0].querySelector('.ayah-list__meta')?.textContent ?? '';
    expect(meta).toContain('00:02.000');
    expect(meta).toContain('00:02.900');
  });

  it('status and hint icons carry text for screen readers', async () => {
    const approved = row(1, true);
    approved.ayah.reviewStatus = 'approved';
    await render([approved]);

    const text = renderedRows()[0].querySelectorAll('.sr-only');
    const said = [...text].map((el) => el.textContent?.trim());
    expect(said).toContain('ADMIN.AUDIO.TIMESTAMPS.REVIEW.STATUS.approved');
    expect(said).toContain('ADMIN.AUDIO.TIMESTAMPS.SUSPECT.too-short');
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

describe('rowNeedsScroll', () => {
  // 56 px rows in a 560 px viewport: ten rows on screen. The CDK renders a buffer beyond them,
  // so the rendered range is no guide to what the reviewer can actually see.
  it('scrolls to a row below the visible rows even when it is already rendered', () => {
    expect(rowNeedsScroll(12, 0, 560, 56)).toBeTrue();
    expect(rowNeedsScroll(9, 0, 560, 56)).toBeTrue();
  });

  it('leaves a row in the visible middle alone', () => {
    expect(rowNeedsScroll(5, 0, 560, 56)).toBeFalse();
    expect(rowNeedsScroll(25, 20 * 56, 560, 56)).toBeFalse();
  });

  it('scrolls to a row above the visible rows', () => {
    expect(rowNeedsScroll(18, 20 * 56, 560, 56)).toBeTrue();
  });
});
