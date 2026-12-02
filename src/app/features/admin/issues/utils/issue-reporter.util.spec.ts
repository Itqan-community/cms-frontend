import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { IssueReportOut, IssueReportReporter } from '../models/issues.models';
import { reporterLabel } from './issue-reporter.util';

function issue(overrides: Partial<IssueReportOut>): IssueReportOut {
  return {
    id: 1,
    reporter: null,
    asset_id: 9,
    asset_name: 'Asset',
    asset_category: 'recitation',
    description: 'The ayah audio is cut short.',
    context: null,
    context_label: '',
    status: 'pending',
    created_at: '2026-12-02T10:00:00Z',
    updated_at: '2026-12-02T10:00:00Z',
    ...overrides,
  };
}

function byReporter(reporter: IssueReportReporter): IssueReportOut {
  return issue({ reporter });
}

describe('reporterLabel', () => {
  let translate: TranslateService;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      ADMIN: {
        ISSUES: {
          DETAIL: { REPORTER_FALLBACK: 'Reporter #{{id}}' },
          REPORTED_VIA: 'Via {{app}}',
          REPORTED_VIA_UNKNOWN_APP: 'Via an app',
        },
      },
    });
    translate.use('en');
  });

  it('shows the name when the reporter has one', () => {
    // Act
    const label = reporterLabel(
      byReporter({ id: 3, name: 'Amina', email: 'amina@example.com' }),
      translate
    );

    // Assert
    expect(label).toBe('Amina');
  });

  it('falls back to the email staff see when the name is blank', () => {
    // Act
    const label = reporterLabel(
      byReporter({ id: 3, name: '  ', email: 'amina@example.com' }),
      translate
    );

    // Assert
    expect(label).toBe('amina@example.com');
  });

  it('shows "Reporter #id" to publisher members when there is no name and the email is hidden', () => {
    // Act
    const label = reporterLabel(byReporter({ id: 3, name: '', email: null }), translate);

    // Assert
    expect(label).toBe('Reporter #3');
  });

  it('names the app that sent a report on behalf of its user', () => {
    // Act
    const label = reporterLabel(
      issue({ source_app: { name: 'Quran Player', slug: 'quran-player' } }),
      translate
    );

    // Assert
    expect(label).toBe('Via Quran Player');
  });

  it('still says an app sent the report when the app is gone', () => {
    // Act
    const label = reporterLabel(issue({ source_app: null }), translate);

    // Assert
    expect(label).toBe('Via an app');
  });
});
