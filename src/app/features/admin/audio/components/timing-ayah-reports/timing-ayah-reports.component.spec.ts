import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import type { TrackIssue } from '../../models/audio-timestamps.models';
import { TimingAyahReportsComponent } from './timing-ayah-reports.component';

const PENDING: TrackIssue = {
  id: 5,
  description: 'The ayah starts too late.',
  status: 'pending',
  createdAt: '2026-12-08T10:00:00Z',
  sourceApp: 'Tilawah',
};
const UNDER_REVIEW: TrackIssue = {
  id: 6,
  description: 'Cut short at the end.',
  status: 'under_review',
  createdAt: '2026-12-09T10:00:00Z',
  sourceApp: null,
};

describe('TimingAyahReportsComponent', () => {
  let fixture: ComponentFixture<TimingAyahReportsComponent>;
  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TimingAyahReportsComponent, TranslateModule.forRoot()],
      providers: [provideRouter([])],
    });
    fixture = TestBed.createComponent(TimingAyahReportsComponent);
  });

  function render(issues: TrackIssue[], canChangeStatus = true, busy: number[] = []) {
    fixture.componentRef.setInput('ayahKey', '2:3');
    fixture.componentRef.setInput('issues', issues);
    fixture.componentRef.setInput('canChangeStatus', canChangeStatus);
    fixture.componentRef.setInput('busyIds', new Set(busy));
    fixture.detectChanges();
  }

  it('lists each report with its description, source and a link to its page', () => {
    render([PENDING, UNDER_REVIEW]);

    const items = el().querySelectorAll('.ayah-reports__item');
    expect(items.length).toBe(2);
    expect(items[0].textContent).toContain('The ayah starts too late.');
    expect(items[0].textContent).toContain('Tilawah');
    const link = items[0].querySelector('a.ayah-reports__open') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/admin/issues/5');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('renders nothing when the ayah has no open reports', () => {
    render([]);

    expect(el().querySelector('.ayah-reports')).toBeNull();
  });

  it('emits the new status when resolve is pressed', () => {
    render([PENDING]);
    const emitted: unknown[] = [];
    fixture.componentInstance.statusChange.subscribe((e) => emitted.push(e));

    (el().querySelector('.ayah-reports__resolve') as HTMLButtonElement).click();

    expect(emitted).toEqual([{ issue: PENDING, status: 'resolved' }]);
  });

  it('offers "start review" only for a pending report', () => {
    render([PENDING, UNDER_REVIEW]);

    const items = el().querySelectorAll('.ayah-reports__item');
    expect(items[0].querySelector('.ayah-reports__start')).not.toBeNull();
    expect(items[1].querySelector('.ayah-reports__start')).toBeNull();
  });

  it('hides the status buttons from someone who may not change a status', () => {
    render([PENDING], false);

    expect(el().querySelector('.ayah-reports__resolve')).toBeNull();
    expect(el().querySelector('.ayah-reports__staff-only')).not.toBeNull();
  });

  it('disables the buttons of a report whose change is in flight', () => {
    render([PENDING], true, [5]);

    const resolve = el().querySelector('.ayah-reports__resolve') as HTMLButtonElement;
    expect(resolve.disabled).toBeTrue();
  });
});
