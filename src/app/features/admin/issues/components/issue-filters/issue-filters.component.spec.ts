import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { IssueFiltersComponent, IssueFiltersPayload } from './issue-filters.component';

describe('IssueFiltersComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [IssueFiltersComponent, TranslateModule.forRoot()],
      providers: [provideNoopAnimations()],
    });
  });

  function create(initial: Record<string, string> = {}) {
    const fixture = TestBed.createComponent(IssueFiltersComponent);
    fixture.componentRef.setInput('initialFilters', initial);
    fixture.detectChanges();
    const emitted: IssueFiltersPayload[] = [];
    fixture.componentInstance.filtersChange.subscribe((payload) => emitted.push(payload));
    return { component: fixture.componentInstance, emitted };
  }

  it('restores the source from the URL and ignores an unknown one', () => {
    // Act
    const fromApps = create({ source: 'app' }).component;
    const unknown = create({ source: 'toString' }).component;

    // Assert
    expect(fromApps.selectedSource).toBe('app');
    expect(unknown.selectedSource).toBeNull();
  });

  it('emits the picked source with the statuses, and clears it', () => {
    // Arrange
    const { component, emitted } = create({ status: 'pending' });

    // Act
    component.onSourceChange('app');
    component.clearFilters();

    // Assert
    expect(emitted).toEqual([
      { status: ['pending'], source: 'app' },
      { status: undefined, source: null },
    ]);
  });
});
