import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { appLucideIconsProvider } from '../../../icons/provide-app-lucide-icons';
import { RecitationFiltersComponent } from './recitation-filters.component';
import { EMPTY_RECITATION_FILTERS, RecitationFilters } from './recitation-filters.model';

describe('RecitationFiltersComponent', () => {
  let fixture: ComponentFixture<RecitationFiltersComponent>;
  let emitted: RecitationFilters[];

  function render(value: RecitationFilters = EMPTY_RECITATION_FILTERS) {
    TestBed.configureTestingModule({
      imports: [RecitationFiltersComponent, TranslateModule.forRoot()],
      providers: [provideNoopAnimations(), appLucideIconsProvider],
    });
    fixture = TestBed.createComponent(RecitationFiltersComponent);
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('options', {
      riwayahs: [{ id: 3, name: 'Warsh', qiraah_id: 2, count: 4 }],
      qiraahs: [{ id: 2, name: 'Nafi', count: 5 }],
      bitrates: [
        { kbps: 192, count: 2 },
        { kbps: 128, count: 7 },
      ],
    });
    emitted = [];
    fixture.componentInstance.valueChange.subscribe((v) => emitted.push(v));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('lists the timing levels, the used qiraahs riwayahs and bitrates with counts', () => {
    const el = render();

    expect(el.querySelectorAll('[data-timing-level]').length).toBe(4);
    expect(el.querySelector('[data-qiraah="2"]')?.textContent).toContain('5');
    expect(el.querySelector('[data-riwayah="3"]')?.textContent).toContain('Warsh');
    expect(el.querySelectorAll('[data-kbps]').length).toBe(2);
    expect(el.querySelector('[data-kbps="128"]')?.textContent).toContain('7');
  });

  it('keeps timing levels coarsest first whatever order they are ticked in', () => {
    render({ ...EMPTY_RECITATION_FILTERS, timingLevels: ['word'] });

    fixture.componentInstance.toggleTiming('ayah', true);

    expect(emitted.at(-1)?.timingLevels).toEqual(['ayah', 'word']);
  });

  it('unticks a riwayah and ticks a bitrate without touching the other filters', () => {
    render({ ...EMPTY_RECITATION_FILTERS, riwayahIds: [3, 4], timingLevels: ['none'] });

    fixture.componentInstance.toggleId('riwayahIds', 3, false);
    fixture.componentInstance.toggleId('bitrateKbps', 128, true);

    expect(emitted[0]).toEqual({
      ...EMPTY_RECITATION_FILTERS,
      riwayahIds: [4],
      timingLevels: ['none'],
    });
    expect(emitted[1].bitrateKbps).toEqual([128]);
  });

  it('offers Clear only while a filter is set', () => {
    expect(render().querySelector('.recitation-filters__clear')).toBeNull();
    TestBed.resetTestingModule();
    expect(
      render({ ...EMPTY_RECITATION_FILTERS, bitrateKbps: [192] }).querySelector(
        '.recitation-filters__clear'
      )
    ).not.toBeNull();
  });
});
