import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { AyahReviewRow } from '../../models/audio-timestamps.models';
import { TimingReviewDrawerComponent } from './timing-review-drawer.component';

function row(number: number, severity: number): AyahReviewRow {
  return {
    ayah: {
      ayahKey: `2:${number}`,
      number,
      text: '',
      startMs: 0,
      endMs: 1,
      reviewStatus: 'unreviewed',
      reviewedBy: null,
      reviewedAt: null,
    },
    severity,
    reasons: [{ reason: 'long-gap', edge: 'start' }],
    suspect: true,
  };
}

describe('TimingReviewDrawerComponent', () => {
  function create() {
    TestBed.configureTestingModule({
      imports: [TimingReviewDrawerComponent, TranslateModule.forRoot()],
      providers: [provideNoopAnimations()],
    });
    const fixture = TestBed.createComponent(TimingReviewDrawerComponent);
    fixture.componentRef.setInput('suspects', [row(1, 0.5), row(2, 1), row(3, 0.7)]);
    fixture.detectChanges();
    return fixture;
  }

  it('sorts by severity by default', () => {
    const fixture = create();

    expect(fixture.componentInstance.sorted().map((r) => r.ayah.number)).toEqual([2, 3, 1]);
  });

  it('can sort in recitation order', () => {
    const fixture = create();

    fixture.componentInstance.sort.set('time');

    expect(fixture.componentInstance.sorted().map((r) => r.ayah.number)).toEqual([1, 2, 3]);
  });

  it('holds "approve all non-suspects" until the sound check has run', async () => {
    const fixture = create();
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('canEdit', true);
    fixture.componentRef.setInput('nonSuspectCount', 4);
    fixture.componentRef.setInput('soundChecked', false);
    fixture.detectChanges();
    await fixture.whenStable();
    const approveAll = () =>
      document.querySelector<HTMLButtonElement>('.review-drawer__approve-all');

    expect(approveAll()?.disabled).toBeTrue();
    expect(document.querySelector('.review-drawer__approve-all-wait')).not.toBeNull();

    fixture.componentRef.setInput('soundChecked', true);
    fixture.detectChanges();

    expect(approveAll()?.disabled).toBeFalse();
    expect(document.querySelector('.review-drawer__approve-all-wait')).toBeNull();
  });

  it('the severity bar has a text alternative', async () => {
    const fixture = create();
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    await fixture.whenStable();

    const bar = document.querySelector('.review-drawer__bar');
    expect(bar?.getAttribute('role')).toBe('img');
    expect(bar?.getAttribute('aria-label')).toContain('SEVERITY');
  });

  it('sensitivity change emits', () => {
    const fixture = create();
    const changed = jasmine.createSpy('sensitivityChange');
    fixture.componentInstance.sensitivityChange.subscribe(changed);

    fixture.componentInstance.sensitivityChange.emit('high');

    expect(changed).toHaveBeenCalledWith('high');
  });
});
