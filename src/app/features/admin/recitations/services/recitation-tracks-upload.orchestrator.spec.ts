import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { HttpErrorResponse } from '@angular/common/http';
import { NEVER, Observable, from, of, throwError } from 'rxjs';
import {
  RECITATION_TRACKS_CHUNK_SIZE,
  RECITATION_TRACKS_CONCURRENCY_STORAGE_KEY,
  RecitationTracksUploadOrchestratorService,
  extractDurationMs,
} from './recitation-tracks-upload.orchestrator';
import { RecitationsService } from './recitations.service';
import { mp3Bytes } from '../utils/mp3-length-header.util.spec';
import { MP3_LENGTH_HEADER_FIX_URL } from '../utils/mp3-length-header.util';

/** Stands in for the <audio> duration probe: errors right after its src is set. */
class FakeAudio {
  preload = '';
  duration = Number.NaN;
  onloadedmetadata: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(_url: string) {
    setTimeout(() => this.onerror?.(), 0);
  }
  removeAttribute(): void {
    // The probe clears src on abort; nothing to release here.
  }
  load(): void {
    // See removeAttribute.
  }
}

async function waitFor(cond: () => boolean, timeoutMs = 2000): Promise<void> {
  const startedAt = Date.now();
  while (!cond()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error('waitFor timed out');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

describe('RecitationTracksUploadOrchestratorService', () => {
  let service: RecitationTracksUploadOrchestratorService;
  /** Pending `upload/start` calls; resolving one lets that file proceed and finish. */
  let pendingStarts: { filename: string; release: () => void }[];
  let startedFilenames: string[];
  let activeFiles: number;
  let maxActiveFiles: number;
  /** When set, `upload/start` never answers (a stuck request). */
  let hangStart: boolean;
  /** When set, signing a part never answers. */
  let hangSignPart: boolean;
  let abortedUploads: string[];
  let finishBodies: Record<string, unknown>[];
  /** When set, the multipart abort request never answers. */
  let hangAbort: boolean;
  /** When set, `upload/start` fails with this error. */
  let failStart: HttpErrorResponse | null;
  /** When set, `upload/finish` fails with this error. */
  let failFinish: HttpErrorResponse | null;

  const file = (name: string): { filename: string; blob: File } => ({
    filename: name,
    blob: new File([new Uint8Array(16)], name, { type: 'audio/mpeg' }),
  });
  const cbs = { onRowPatch: jasmine.createSpy('onRowPatch') };

  function setup(stored: string | null): void {
    localStorage.removeItem(RECITATION_TRACKS_CONCURRENCY_STORAGE_KEY);
    if (stored !== null) localStorage.setItem(RECITATION_TRACKS_CONCURRENCY_STORAGE_KEY, stored);

    pendingStarts = [];
    startedFilenames = [];
    activeFiles = 0;
    maxActiveFiles = 0;
    hangStart = false;
    hangSignPart = false;
    abortedUploads = [];
    hangAbort = false;
    finishBodies = [];
    failStart = null;
    failFinish = null;

    const recitationsService = {
      recitationTracksUploadStart: (body: { filename: string }) =>
        failStart
          ? throwError(() => failStart)
          : hangStart
            ? trackStuckStart(body.filename)
            : from(
                new Promise<{ key: string; upload_id: string; surah_number: number }>((resolve) => {
                  startedFilenames.push(body.filename);
                  activeFiles++;
                  maxActiveFiles = Math.max(maxActiveFiles, activeFiles);
                  pendingStarts.push({
                    filename: body.filename,
                    release: () =>
                      resolve({ key: `k-${body.filename}`, upload_id: 'u', surah_number: 1 }),
                  });
                })
              ),
      recitationTracksUploadSignPart: () =>
        hangSignPart ? NEVER : of({ url: 'https://r2.test/part' }),
      recitationTracksUploadFinish: (body: Record<string, unknown>) => {
        finishBodies.push(body);
        activeFiles--;
        return failFinish ? throwError(() => failFinish) : of({ track_id: 1, surah_number: 1 });
      },
      recitationTracksUploadAbort: (body: { key: string }) => {
        abortedUploads.push(body.key);
        return hangAbort ? NEVER : of({});
      },
    };

    TestBed.configureTestingModule({
      providers: [
        RecitationTracksUploadOrchestratorService,
        { provide: RecitationsService, useValue: recitationsService },
        { provide: TranslateService, useValue: { instant: (k: string) => k } },
      ],
    });
    service = TestBed.inject(RecitationTracksUploadOrchestratorService);
  }

  function trackStuckStart(
    filename: string
  ): Observable<{ key: string; upload_id: string; surah_number: number }> {
    startedFilenames.push(filename);
    return hangSignPart ? of({ key: `k-${filename}`, upload_id: 'u', surah_number: 1 }) : NEVER;
  }

  beforeEach(() => {
    // The duration probe must not depend on Chrome's per-page media player pool: specs that
    // run earlier (e.g. the timestamp editor's) can exhaust it, and a real <audio> then never
    // fires, so no upload would ever start. The fake errors like the real one does on 16 bytes.
    spyOn(window, 'Audio').and.callFake(FakeAudio as unknown as () => HTMLAudioElement);
    spyOn(window, 'fetch').and.callFake(() =>
      Promise.resolve(new Response(null, { status: 200, headers: { ETag: '"etag"' } }))
    );
  });

  afterEach(() => {
    localStorage.removeItem(RECITATION_TRACKS_CONCURRENCY_STORAGE_KEY);
  });

  it('uploads in 8 MB parts', () => {
    expect(RECITATION_TRACKS_CHUNK_SIZE).toBe(8 * 1024 * 1024);
  });

  it('defaults to one file at a time', () => {
    setup(null);
    expect(service.fileConcurrency()).toBe(1);
  });

  it('restores a saved concurrency and ignores an invalid one', () => {
    setup('3');
    expect(service.fileConcurrency()).toBe(3);
    TestBed.resetTestingModule();
    setup('99');
    expect(service.fileConcurrency()).toBe(1);
  });

  it('saves the chosen concurrency and rejects values outside the options', () => {
    setup(null);
    service.setFileConcurrency(4);
    expect(service.fileConcurrency()).toBe(4);
    expect(localStorage.getItem(RECITATION_TRACKS_CONCURRENCY_STORAGE_KEY)).toBe('4');
    service.setFileConcurrency(7);
    expect(service.fileConcurrency()).toBe(4);
  });

  it('sends the generation options with each finish call', async () => {
    setup(null);
    const run = service.uploadAllFiles(1, [file('001.mp3')], cbs, 9, {
      generate_lower_qualities: true,
      generated_bitrates_kbps: [64, 32],
    });

    await waitFor(() => pendingStarts.length === 1);
    pendingStarts.shift()?.release();
    await run;

    expect(finishBodies.length).toBe(1);
    expect(finishBodies[0]).toEqual(
      jasmine.objectContaining({
        quality_id: 9,
        generate_lower_qualities: true,
        generated_bitrates_kbps: [64, 32],
      })
    );
  });

  it('shows the backend message on the row when the upload cannot start', async () => {
    setup(null);
    cbs.onRowPatch.calls.reset();
    failStart = new HttpErrorResponse({
      status: 503,
      error: {
        error_name: 'upload_storage_unavailable',
        message: 'File storage is not set up on this server, so audio files cannot be uploaded.',
      },
    });

    await service.uploadAllFiles(1, [file('001.mp3')], cbs, 9);

    expect(cbs.onRowPatch).toHaveBeenCalledWith(
      '001.mp3',
      jasmine.objectContaining({
        phase: 'failed',
        errorMessage:
          'File storage is not set up on this server, so audio files cannot be uploaded.',
      })
    );
  });

  it('adds a missing length header and uploads the fixed file with its exact length', async () => {
    setup(null);
    cbs.onRowPatch.calls.reset();
    const soundForge = new File([mp3Bytes()], '067.mp3');
    const run = service.uploadAllFiles(1, [{ filename: '067.mp3', blob: soundForge }], cbs, 9);

    await waitFor(() => pendingStarts.length === 1);
    pendingStarts.shift()?.release();
    await run;

    const putBody = (window.fetch as jasmine.Spy).calls.mostRecent().args[1].body as Blob;
    expect(putBody.size).toBe(soundForge.size + 417);
    expect(finishBodies[0]).toEqual(
      jasmine.objectContaining({ size_bytes: soundForge.size + 417, duration_ms: 522 })
    );
    expect(cbs.onRowPatch).toHaveBeenCalledWith(
      '067.mp3',
      jasmine.objectContaining({ phase: 'success', lengthHeaderAdded: true })
    );
  });

  it('refuses an MP3 whose missing header cannot be added, before uploading any of it', async () => {
    setup(null);
    cbs.onRowPatch.calls.reset();
    const frame112 = new Uint8Array(365);
    frame112.set([0xff, 0xfb, 0x80, 0x00]);
    const vbr = new File([mp3Bytes(), frame112, mp3Bytes()], '067.mp3');

    await service.uploadAllFiles(1, [{ filename: '067.mp3', blob: vbr }], cbs, 9);

    expect(startedFilenames).toEqual([]);
    expect(window.fetch).not.toHaveBeenCalled();
    expect(cbs.onRowPatch).toHaveBeenCalledWith(
      '067.mp3',
      jasmine.objectContaining({
        phase: 'failed',
        errorMessage: 'ADMIN.RECITATIONS.TRACKS.UPLOAD_ERRORS.LENGTH_HEADER_MISSING',
        errorHelpUrl: MP3_LENGTH_HEADER_FIX_URL,
      })
    );
  });

  it('uploads an MP3 that has a length header', async () => {
    setup(null);
    const run = service.uploadAllFiles(
      1,
      [{ filename: '067.mp3', blob: new File([mp3Bytes('Info')], '067.mp3') }],
      cbs,
      9
    );

    await waitFor(() => pendingStarts.length === 1);
    pendingStarts.shift()?.release();
    await run;

    expect(finishBodies.length).toBe(1);
  });

  it('shows the server refusal and its fix link on the row', async () => {
    setup(null);
    cbs.onRowPatch.calls.reset();
    failFinish = new HttpErrorResponse({
      status: 400,
      error: {
        error_name: 'mp3_length_header_missing',
        message: 'Al-Mulk: this MP3 file has no length header (Xing/Info).',
        extra: { surah_number: 67, fix_url: 'https://example.org/fix' },
      },
    });
    const run = service.uploadAllFiles(1, [file('067.mp3')], cbs, 9);

    await waitFor(() => pendingStarts.length === 1);
    pendingStarts.shift()?.release();
    await run;

    expect(cbs.onRowPatch).toHaveBeenCalledWith(
      '067.mp3',
      jasmine.objectContaining({
        phase: 'failed',
        errorMessage: 'Al-Mulk: this MP3 file has no length header (Xing/Info).',
        errorHelpUrl: 'https://example.org/fix',
      })
    );
  });

  it('keeps the limit across separate batches and single-file retries', async () => {
    setup(null);
    const batch = service.uploadAllFiles(1, [file('001.mp3'), file('002.mp3')], cbs);
    const retry = service.uploadAllFiles(1, [file('003.mp3')], cbs);

    await waitFor(() => pendingStarts.length === 1);
    pendingStarts.shift()?.release();
    await waitFor(() => pendingStarts.length === 1);
    pendingStarts.shift()?.release();
    await waitFor(() => pendingStarts.length === 1);
    pendingStarts.shift()?.release();
    await Promise.all([batch, retry]);

    expect(maxActiveFiles).toBe(1);
    expect(startedFilenames).toEqual(['001.mp3', '002.mp3', '003.mp3']);
  });

  it('starts more queued files when the limit is raised mid-run', async () => {
    setup(null);
    const run = service.uploadAllFiles(1, [file('001.mp3'), file('002.mp3'), file('003.mp3')], cbs);
    await waitFor(() => pendingStarts.length === 1);

    service.setFileConcurrency(3);
    await waitFor(() => pendingStarts.length === 3);
    pendingStarts.splice(0).forEach((p) => p.release());
    await run;

    expect(maxActiveFiles).toBe(3);
  });

  it('settles queued files when all uploads are aborted', async () => {
    setup(null);
    const run = service.uploadAllFiles(1, [file('001.mp3'), file('002.mp3')], cbs);
    await waitFor(() => pendingStarts.length === 1);

    service.abortCurrentUploadRun();
    pendingStarts.shift()?.release();
    await run;

    expect(startedFilenames).toEqual(['001.mp3']);
  });

  it('marks a queued single-file retry cancelled when all uploads are aborted', async () => {
    setup(null);
    const retryCbs = { onRowPatch: jasmine.createSpy('retryOnRowPatch') };
    const batch = service.uploadAllFiles(1, [file('001.mp3')], cbs);
    const retry = service.uploadAllFiles(1, [file('002.mp3')], retryCbs);
    await waitFor(() => pendingStarts.length === 1);

    service.abortCurrentUploadRun();
    pendingStarts.shift()?.release();
    await Promise.all([batch, retry]);

    expect(retryCbs.onRowPatch).toHaveBeenCalledWith('002.mp3', {
      phase: 'cancelled',
      progress: 0,
      uploadedBytes: 0,
    });
  });

  it('frees the slot and marks the row cancelled when a stuck file is cancelled', async () => {
    setup(null);
    hangStart = true;
    const rowCbs = { onRowPatch: jasmine.createSpy('rowPatch') };
    const run = service.uploadAllFiles(1, [file('001.mp3'), file('002.mp3')], rowCbs);
    await waitFor(() => startedFilenames.length === 1);

    service.abortSingleFileUpload('001.mp3');
    await waitFor(() => startedFilenames.length === 2);
    service.abortSingleFileUpload('002.mp3');
    await run;

    expect(startedFilenames).toEqual(['001.mp3', '002.mp3']);
    expect(rowCbs.onRowPatch).toHaveBeenCalledWith(
      '001.mp3',
      jasmine.objectContaining({ phase: 'cancelled' })
    );
  });

  it('keeps uploading after every slot was held by a stuck file that got cancelled', async () => {
    setup('4');
    hangStart = true;
    const names = ['001.mp3', '002.mp3', '003.mp3', '004.mp3', '005.mp3'];
    const run = service.uploadAllFiles(1, names.map(file), cbs);
    await waitFor(() => startedFilenames.length === 4);

    names.slice(0, 4).forEach((n) => service.abortSingleFileUpload(n));
    await waitFor(() => startedFilenames.length === 5);
    service.abortSingleFileUpload('005.mp3');
    await run;

    expect([...startedFilenames].sort()).toEqual(names);
  });

  it('cancels a file stuck while signing a part and aborts its multipart upload', async () => {
    setup(null);
    hangStart = true;
    hangSignPart = true;
    const run = service.uploadAllFiles(1, [file('001.mp3')], cbs);
    await waitFor(() => startedFilenames.length === 1);
    await new Promise((resolve) => setTimeout(resolve, 20));

    service.abortSingleFileUpload('001.mp3');
    await run;

    expect(abortedUploads).toContain('k-001.mp3');
  });

  it('settles a stuck run when all uploads are aborted', async () => {
    setup(null);
    hangStart = true;
    const run = service.uploadAllFiles(1, [file('001.mp3'), file('002.mp3')], cbs);
    await waitFor(() => startedFilenames.length === 1);

    service.abortCurrentUploadRun();
    await run;

    expect(startedFilenames).toEqual(['001.mp3']);
  });

  it('frees the slot without waiting for the multipart abort to answer', async () => {
    setup(null);
    hangStart = true;
    hangSignPart = true;
    hangAbort = true;
    const run = service.uploadAllFiles(1, [file('001.mp3'), file('002.mp3')], cbs);
    await waitFor(() => startedFilenames.length === 1);
    await new Promise((resolve) => setTimeout(resolve, 20));

    service.abortSingleFileUpload('001.mp3');
    await waitFor(() => startedFilenames.length === 2);
    service.abortSingleFileUpload('002.mp3');
    await run;

    expect(abortedUploads).toContain('k-001.mp3');
    expect(startedFilenames).toEqual(['001.mp3', '002.mp3']);
  });

  it('releases the duration probe when it is cancelled', async () => {
    const revoke = spyOn(URL, 'revokeObjectURL').and.callThrough();
    const ac = new AbortController();
    const probe = extractDurationMs(file('001.mp3').blob, ac.signal);

    ac.abort();

    expect(await probe).toBeNull();
    expect(revoke).toHaveBeenCalledTimes(1);
  });
});
