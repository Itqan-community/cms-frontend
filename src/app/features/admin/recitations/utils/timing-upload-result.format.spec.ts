import { TranslateService } from '@ngx-translate/core';

import type { RecitationTimingUploadOut } from '../models/recitation-timings.models';
import { buildTimingUploadSuccessDescription } from './timing-upload-result.format';

const translate = {
  instant: (key: string, params?: Record<string, unknown>) =>
    params ? `${key} ${JSON.stringify(params)}` : key,
} as unknown as TranslateService;

function uploadOut(overrides: Partial<RecitationTimingUploadOut> = {}): RecitationTimingUploadOut {
  return {
    asset_id: 1,
    created_total: 7,
    updated_total: 0,
    skipped_total: 0,
    missing_tracks: [],
    file_errors: [],
    synced_file_url: null,
    synced_filename: 'recitations.json',
    ...overrides,
  };
}

describe('buildTimingUploadSuccessDescription', () => {
  it('lists the upload warnings under their heading', () => {
    const text = buildTimingUploadSuccessDescription(
      uploadOut({
        warnings: ['Surah 1: the timings end at 2.000s but the audio file is 1.500s long.'],
      }),
      translate
    );

    expect(text.split('\n').slice(-2)).toEqual([
      'ADMIN.RECITATIONS.TIMINGS.ERRORS.EXTRA_WARNINGS',
      '• Surah 1: the timings end at 2.000s but the audio file is 1.500s long.',
    ]);
  });

  it('adds no warnings heading when there are none', () => {
    const text = buildTimingUploadSuccessDescription(uploadOut({ warnings: [] }), translate);

    expect(text).not.toContain('EXTRA_WARNINGS');
  });
});
