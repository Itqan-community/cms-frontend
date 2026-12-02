import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { TimingReviewTagComponent } from './timing-review-tag.component';

describe('TimingReviewTagComponent', () => {
  function render(track: { timed_ayahs_count: number; reviewed_ayahs_count?: number }) {
    TestBed.configureTestingModule({
      imports: [TimingReviewTagComponent, TranslateModule.forRoot()],
    });
    const fixture = TestBed.createComponent(TimingReviewTagComponent);
    fixture.componentRef.setInput('track', track);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows reviewed count only for timed tracks', () => {
    expect(
      render({ timed_ayahs_count: 0, reviewed_ayahs_count: 0 }).querySelector('nz-tag')
    ).toBeNull();
  });

  it('shows the reviewed share of a timed track', () => {
    const tag = render({ timed_ayahs_count: 7, reviewed_ayahs_count: 3 }).querySelector('nz-tag');

    expect(tag?.textContent).toContain('ADMIN.RECITATIONS.TIMINGS.REVIEWED');
  });
});
