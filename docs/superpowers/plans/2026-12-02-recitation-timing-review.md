# B32 Recitation Timing Review Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the timestamp editor into a review/QA tool. It gets:

- ayahs flagged as suspects, with keyboard triage between them;
- a review status per ayah that is saved;
- bounded and looped playback, linked joints and undo;
- a safe per-track save API.

**Architecture:**

- **Backend.** Three portal endpoints on a track, `GET`/`PUT /timings/` and `POST /timings/review/`.
  They read the database, validate, check a revision and re-slice only the changed ayahs. The
  file-upload path stays untouched.
- **Frontend.** The existing `features/admin/audio/` editor keeps its canvas renderer and marker
  utils. New pure utils cover joints, undo, suspects and bounded playback. The page gains an ayah
  panel, a virtual ayah list and a review drawer.

**Tech stack:**

- Backend: Django 5.2 + django-ninja, simple-history, Celery, pytest.
- Frontend: Angular 20 (standalone + signals), NG-ZORRO 20, `@angular/cdk` 20 `ScrollingModule`,
  ngx-translate, Karma + Jasmine, Canvas 2D.

**Spec:** `docs/superpowers/specs/2026-12-02-recitation-timing-review-design.md` (this repo). Cited
below as "spec §n".

## Workspaces

- **Frontend:** this worktree, `cms-frontend-b32`. Rename the branch from `docs/b32-timing-review`
  to `feat/b32-timing-review` before the first code commit, and do it before any PR exists. A rename
  after a PR is open closes the PR.
- **Backend:** create `itqan-cms-backend-b32` with
  `git worktree add --no-track -b feat/b32-timing-review ../itqan-cms-backend-b32 origin/staging`.
- **Scratch databases:** `DB_NAME=b32_dev` and `AUDIT_DB_NAME=b32_audit_dev`. Run `migrate` and
  `migrate --database=audit`. Never use the shared databases.
- **Review servers:** backend on :8221, frontend on :4441 (`proxy` → :8221).

## Global Constraints

**Backend**

- Tests extend `BaseTestCase`, never a raw `django.test.TestCase`. Name them
  `test_<function>_where_<criteria>_should_<result>`, with Arrange/Act/Assert comments.
  `authenticate_user` goes inside the test. Every 4xx assertion checks `error_name`. Patch with
  `patch.object(module, symbol.__name__)`.
- Errors are `ItqanError` with `_()`-localised messages and are declared with `NinjaErrorResponse`.
  Then run `makemessages`, add the Arabic `msgstr`, and confirm `msgfmt --check --statistics` shows
  0 untranslated.
- Revert `uv.lock` after every `uv run`.
- Pre-commit runs one file at a time. With many files it silently skips its hooks.
- Update `docs/ARCHITECTURE.md` for the new model fields and endpoints.

**Frontend**

- The rules in `AGENTS.md`: smallest code that works, TDD, no TODOs, update `PROJECT_MAP.md`.
- Type-check with `npx tsc --noEmit -p tsconfig.app.json`. `npm run type-check` checks nothing.
- Also run `npx ng build`, because strict-template errors get past `ng test`.
- `npm run lint` must pass with `--max-warnings=0`, and `npx prettier --check .` must pass (it
  covers Markdown).
- Every string goes in both `public/i18n/en.json` and `ar.json` under `ADMIN.AUDIO.TIMESTAMPS`.
  Check with `npm run check:i18n`.
- Show backend errors with `resolveApiErrorMessage(err, { fallbackKey }, translate)` plus
  `context: callerShowsErrors()`, so each failure shows one toast.
- Specs for a component that imports `NzModalModule` stub `NzModalService` with `overrideProvider`.
- Wrap every `localStorage` access in try/catch. Keys are `fanar.timing.sensitivity`,
  `fanar.timing.rate`, `fanar.timing.follow` and `fanar.timing.height`.

**Shared constants (spec §4–6)**

| Constant               | Value                                  |
| ---------------------- | -------------------------------------- |
| `JOINT_MS`             | 30                                     |
| `MIN_MARKER_GAP_MS`    | 10 (exists)                            |
| `PREROLL_MS`           | 1500                                   |
| `POSTROLL_MS`          | 1500                                   |
| `UNDO_LIMIT`           | 200                                    |
| `SENSITIVITY`          | `{ low: 0.8, medium: 0.6, high: 0.4 }` |
| Playback rates         | `[0.75, 1, 1.25, 1.5]`                 |
| Waveform heights       | `[160, 240, 360]`                      |
| End-of-track tolerance | 500 ms (backend)                       |
| Review batch limit     | 300 keys (backend)                     |

**Commits**

- One change per commit, on `feat/*` branches only. No Claude attribution lines.

## Review Focus

These failure modes are owned by tasks below; each line names its pinning test.

1. **Two editors save the same surah.** The second save must get 409 and see a dialog. It must not
   silently overwrite. Pinned by Task 3 `..._where_revision_is_stale_should_409` and Task 8
   `conflict opens the reload dialog`.
2. **A joint dragged into a neighbour's limit.** Both edges must stop together, with no half move.
   Pinned by Task 7 `moveJoint stops both edges at the outer limit`.
3. **A surah where few ayahs are timed (under 5), or an ayah whose letter count comes out as 0.**
   Must not divide by zero or flag everything. Pinned by Task 9
   `duration-outlier is skipped below 5 timed ayahs` and `zero-letter ayah is skipped`.
4. **Review keys for untimed ayahs, or another publisher's track.** Must return 400 `ayah_not_timed`
   or 404 `track_not_found`, never a write. Pinned by Task 4 tests.
5. **Approved ayah edited then saved.** Status goes back to unreviewed; a flagged ayah stays
   flagged. Pinned by Task 3 `..._where_approved_ayah_changes_should_reset_review` and
   `..._where_flagged_ayah_changes_should_stay_flagged`.

---

## Part A: Backend (`itqan-cms-backend-b32`)

### Task 1: Review fields on `RecitationAyahTiming`

**Files:**

- Modify: `apps/content/models.py` (class `RecitationAyahTiming`, ~:1717)
- Create: migrations under `apps/content/migrations/` and `apps/core/audit_migrations/` (from
  `makemigrations`)
- Test: `apps/content/tests/portal/recitations/test_recitation_timings_api.py` (new; Tasks 2–4 add
  to it)

**Interfaces:**

- Produces:
  - `RecitationAyahTiming.ReviewStatus` (TextChoices: `UNREVIEWED="unreviewed"`,
    `APPROVED="approved"`, `FLAGGED="flagged"`);
  - fields `review_status` (default `UNREVIEWED`, `max_length=16`), `reviewed_by` (FK
    `settings.AUTH_USER_MODEL`, `null=True`, `on_delete=SET_NULL`, `related_name="+"`) and
    `reviewed_at` (`DateTimeField(null=True, blank=True)`);
  - `Meta.indexes += [Index(fields=["track", "review_status"])]`.

- [ ] **Step 1:** Write `test_recitation_ayah_timing_where_created_should_default_to_unreviewed`.
      Assert `review_status == "unreviewed"` and that `reviewed_by` and `reviewed_at` are `None`.
      Use baker. An Asset needs a category; a recitation needs a reciter.
- [ ] **Step 2:** Run
      `uv run pytest apps/content/tests/portal/recitations/test_recitation_timings_api.py -q`.
      Expect a FAIL (field missing).
- [ ] **Step 3:** Add the fields, then
      `DB_NAME=b32_dev AUDIT_DB_NAME=b32_audit_dev uv run manage.py makemigrations content core`.
      Check that the history model gains the same fields.
- [ ] **Step 4:** Run `migrate` and `migrate --database=audit` on the scratch DBs, then run the
      test. Expect a PASS.
- [ ] **Step 5:** Update `docs/ARCHITECTURE.md` (model fields). Commit:
      `feat(content): review status on recitation ayah timings (B32)`.

### Task 2: `GET /portal/recitation-tracks/{track_id}/timings/`

**Files:**

- Create: `apps/content/services/admin/recitation_track_timings_service.py`
- Create: `apps/content/api/portal/recitation_timings.py`. Register its router the same way
  `timing_delete.py` is.
- Test: `apps/content/tests/portal/recitations/test_recitation_timings_api.py`

**Interfaces:**

- Produces (service):
  - `class RecitationTrackTimingsService`
  - `get_track(user, track_id: int, publisher=None) -> RecitationSurahTrack`
    - selects the asset and quality;
    - scoped with `portal_publisher_q(user, publisher, lookup="asset__publisher")`;
    - raises `ItqanError("track_not_found", 404)`.
  - `read(track) -> TrackTimingsOut`
  - `revision(track) -> str`: sha1 hex of the timings ordered by ayah number, joined as
    `"key:start:end;"`.
- Produces (schemas, in the API module):
  - `TrackTimingAyahOut{ayah_key: str, number: int, text: str, start_ms: int|None, end_ms: int|None, review_status: str|None, reviewed_by: str|None, reviewed_at: datetime|None}`.
    `reviewed_by` is the user's display name, or the email when there is no name.
  - `TrackTimingsOut{track_id, asset_id, quality_id, surah_number, duration_ms: int|None, revision: str, ayahs: list[TrackTimingAyahOut]}`.
- Endpoint:
  - `GET recitation-tracks/{int:track_id}/timings/`
  - `@permission_required(PORTAL_READ_RECITATION)`
  - `response={200: TrackTimingsOut, 404: NinjaErrorResponse[Literal["track_not_found"]]}`

- [ ] **Step 1:** Write the tests:
  - `test_get_track_timings_where_surah_has_untimed_ayahs_should_list_every_ayah_with_text`: a surah
    with 3 ayahs (seed `apps.quran` Surah/Ayah) and 2 timed. Assert 3 rows, the untimed row has
    `start_ms is None`, and the text equals `Ayah.text`.
  - `test_get_track_timings_where_track_of_other_publisher_should_404`: assert
    `error_name == "track_not_found"`.
  - `test_get_track_timings_where_called_should_use_constant_queries`: wrap in
    `assertNumQueries(N)`. Pin N from the first green run; it must not grow with the ayah count.
    Check with 3 and with 7 ayahs.
  - `test_get_track_timings_where_reviewed_should_return_reviewer_name`.
- [ ] **Step 2:** Run them. Expect FAIL (404 route).
- [ ] **Step 3:** Implement the service and the endpoint. Make one query for
      `Ayah.objects.filter(surah_id=track.surah_number).order_by("number_in_surah").only(...)` and
      one for the timings with `select_related("reviewed_by")`. Merge them in Python by ayah number.
- [ ] **Step 4:** Run. Expect PASS. Commit:
      `feat(content): read a track's ayah timings with text and review status (B32)`.

### Task 3: `PUT /portal/recitation-tracks/{track_id}/timings/`

**Files:**

- Modify: `apps/content/services/admin/recitation_track_timings_service.py`
- Modify: `apps/content/api/portal/recitation_timings.py`
- Test: same test file

**Interfaces:**

- Consumes: `get_track`, `revision` and `read` from Task 2; `sync_asset_recitations_json_file`
  (`services/admin/asset_recitation_json_file_sync_service.py:69`);
  `invalidate_recitation_quality_cache` (`apps/content/cache.py:131`); and
  `slice_recitation_track_task` (Task 5 adds its `ayah_keys` kwarg).
- Produces:
  - `TrackTimingsIn{revision: str, ayahs: list[TrackTimingIn{ayah_key: str, start_ms: int>=0, end_ms: int>=0}]}`
  - `save(track, data: TrackTimingsIn, user) -> tuple[TrackTimingsOut, list[str]]`, which returns
    the response and the changed keys.
  - Response schema `TrackTimingsSaveOut(TrackTimingsOut){changed: list[str]}`.
  - Errors:
    - 400 `validation_error`, with `extra=[{"ayah_key", "code"}]` and codes `ayah_not_in_surah`,
      `duplicate_ayah`, `start_not_before_end`, `end_after_track` and `overlap`;
    - 409 `timings_conflict`, with `extra={"revision": current}`;
    - 404 `track_not_found`.
  - Permission: `PORTAL_UPLOAD_TIMING`.

**Validation order.** Check each row first, then check overlaps across the merged set: the stored
rows, with the body's rows applied on top, sorted by ayah number. `end_after_track` applies only
when `track.duration_ms` is known (+500 ms).

- [ ] **Step 1:** Write the tests:
  - `test_put_track_timings_where_valid_should_update_changed_rows_and_return_new_revision`. Assert
    `changed == ["2:2"]` and that the revision differs.
  - `test_put_track_timings_where_revision_is_stale_should_409`. Assert `error_name` and
    `extra.revision`.
  - `test_put_track_timings_where_overlap_should_400_with_ayah_code`:
    `extra[0] == {"ayah_key": "2:3", "code": "overlap"}`.
  - One 400 test per remaining code. That is 4 more tests, each asserting `error_name` and `code`.
  - `test_put_track_timings_where_approved_ayah_changes_should_reset_review`.
  - `test_put_track_timings_where_flagged_ayah_changes_should_stay_flagged`.
  - `test_put_track_timings_where_unchanged_rows_sent_should_not_touch_them`. Check that their
    `updated_at` is unchanged and that `changed == []`.
  - `test_put_track_timings_where_saved_should_sync_json_invalidate_cache_and_slice_changed`. Patch
    all three at the call site in `recitation_timings`, run under
    `self.captureOnCommitCallbacks(execute=True)`, and assert
    `slice.delay.assert_called_once_with(track.id, ayah_keys=["2:2"])`.
  - `test_put_track_timings_where_saved_should_record_history_user`. Assert the latest
    `history_user == user`.
  - `test_put_track_timings_where_new_ayah_key_sent_should_create_row`. This is the upsert meaning
    (spec §7.3).
  - `test_put_track_timings_where_called_should_use_constant_queries`. Pin N for 2 rows and for 6
    rows.
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3:** Implement `save` inside `transaction.atomic()`:
  1. `select_for_update` the track.
  2. Compare the revision.
  3. Validate.
  4. `bulk_update_with_history(..., default_user=user)` for the changed rows, and
     `bulk_create_with_history` for the new ones.
  5. Reset review on the changed rows.
  6. `transaction.on_commit`, three separate `robust=True` callbacks so a failure in one never skips
     the others: sync the JSON (under the quality row's lock), invalidate the cache, then
     `slice_recitation_track_task.delay(track.id, ayah_keys=changed)` when `changed` is not empty. A
     failed JSON sync is logged and the save still answers 200 (the timings are committed); the next
     save of that quality rebuilds the file. Pinned by
     `test_put_track_timings_where_json_sync_fails_should_still_clear_cache_and_slice`.
- [ ] **Step 4:** Run. Expect PASS. Then `makemessages`, add the Arabic translations and run
      `msgfmt --check`. Commit:
      `feat(content): save a track's ayah timings with validation and a revision check (B32)`.

### Task 4: `POST /portal/recitation-tracks/{track_id}/timings/review/`

**Files:** the service, the API module and the test file.

**Interfaces:**

- Produces:
  - `TrackTimingsReviewIn{ayah_keys: list[str] (1..300), status: Literal["approved","flagged","unreviewed"]}`
  - `TrackTimingsReviewOut{ayahs: list[{ayah_key, review_status, reviewed_by, reviewed_at}], reviewed_count: int, timed_count: int}`
  - `set_review(track, data, user) -> TrackTimingsReviewOut`
  - Errors: 400 `ayah_not_timed` (`extra=[keys]`), 400 `validation_error` (over 300 keys or an empty
    list), 404 `track_not_found`.
  - Permission: `PORTAL_UPLOAD_TIMING`.

- [ ] **Step 1:** Write the tests:
  - `..._where_approve_should_set_reviewer_and_time`. Freeze the time with the project's existing
    helper, or compare against `timezone.now()` bounds.
  - `..._where_unreviewed_should_clear_reviewer`.
  - `..._where_untimed_key_should_400_ayah_not_timed_and_write_nothing`.
  - `..._where_other_publisher_should_404`.
  - `..._where_called_should_not_change_revision_or_sync_json`. Patch the sync and assert it was not
    called.
  - `..._where_301_keys_should_400`.
  - A query-count test.
- [ ] **Step 2:** Run. Expect FAIL. **Step 3:** Implement with one `bulk_update_with_history`.
      **Step 4:** Run. Expect PASS. Do the i18n step. Commit:
      `feat(content): mark ayah timings approved or flagged (B32)`.

### Task 5: Re-slice only the changed ayahs

**Files:**

- Modify: `apps/content/services/admin/recitation_audio_slicing_service.py:111` (`slice_track`)
- Modify: `apps/content/tasks.py:241` (`slice_recitation_track_task`)
- Test: that service's existing test module (find it with
  `git grep -l RecitationAudioSlicingService apps/content/tests`)

**Interfaces:**

- Produces:
  - `slice_track(self, track_id: int, ayah_keys: list[str] | None = None) -> dict`
  - `slice_recitation_track_task(self, track_id: int, ayah_keys: list[str] | None = None)`
  - `None` means every ayah, as today.

- [ ] **Step 1:** Write the tests:
  - `test_slice_track_where_ayah_keys_given_should_slice_only_those`. Patch the ffmpeg call and
    assert it is called for exactly those keys.
  - `test_slice_recitation_track_task_where_ayah_keys_given_should_pass_them_through`.
- [ ] **Step 2–4:** Make them fail, implement by filtering the timings queryset, then pass. Commit:
      `feat(content): re-slice only the ayahs whose timing changed (B32)`.

### Task 6: `reviewed_ayahs_count` on the track list

**Files:**

- Modify: `apps/content/timing_coverage.py`. Add a `track_reviewed_ayahs_expression()` next to
  `track_timed_ayahs_expression()` and annotate it in the same `annotate`.
- Modify: `apps/content/api/portal/recitation_tracks.py` (`RecitationTrackOut`, :23-31)
- Test: `apps/content/tests/portal/recitations/test_recitation_timing_coverage.py`

**Interfaces:**

- Produces: `RecitationTrackOut.reviewed_ayahs_count: int` (approved only).

- [ ] **Step 1:** Write the tests:
  - `test_recitation_tracks_list_where_some_approved_should_return_reviewed_count`.
  - Extend the existing query-count test for the list. The count must stay the same.
- [ ] **Step 2–4:** Fail, implement (a `Subquery`/`Count` filtered on `review_status="approved"`,
      shaped like the timed expression), pass. Commit:
      `feat(content): count reviewed ayahs per recitation track (B32)`.

**Part A gate.**

- Run `uv run pytest apps/content -q`. Expect all green. Revert `uv.lock`.
- Run pre-commit one file at a time on the touched files.
- Compare the endpoint query counts with the old upload path. Note them for the PR.
- Open the backend PR against `staging`.

---

## Part B: Frontend (`cms-frontend-b32`, all paths under `src/app/features/admin/audio/`)

### Task 7: Joints and undo (pure utils)

**Files:**

- Create: `utils/timestamp-joints.util.ts` and its `.spec.ts`
- Create: `utils/undo-stack.ts` and its `.spec.ts`
- Modify: `utils/timestamp-markers.util.ts`
  - drop the `surah-start`/`surah-end` kinds from `buildMarkers` and `ayahChain` (spec §5.1);
  - update its spec.

**Interfaces:**

- Consumes: `EditorMarker{id,kind,ayah,ms,originalMs}`, `moveMarker` and `MIN_MARKER_GAP_MS` from
  `timestamp-markers.util.ts`.
- Produces:
  - `JOINT_MS = 30`
  - `jointPartner(markers: readonly EditorMarker[], id: string): string | null`. Returns the id of
    the other edge when ayah N's end and N+1's start are ≤ 30 ms apart.
  - `moveHandle(markers: readonly EditorMarker[], id: string, ms: number, durationMs: number, opts: { unlink: boolean }): EditorMarker[]`:
    - With a partner and `!unlink`, both edges get the same clamped value. The bounds are the start
      of ayah N + 10 and the end of ayah N+1 − 10.
    - Otherwise it delegates to `moveMarker`.
  - `nearestHandle(markers, ms): string | null`. Joints count once.
  - `class UndoStack<T>`:
    - `constructor(limit = 200)`
    - `push(snapshot: T): void` (clears redo)
    - `undo(current: T): T | null`
    - `redo(current: T): T | null`
    - `readonly canUndo: boolean`, `readonly canRedo: boolean`
  - The snapshot type used by the page is `ReadonlyMap<string, number>` (id → ms).

- [ ] **Step 1:** Write the specs:
  - `jointPartner pairs end N with start N+1 within 30 ms`
  - `jointPartner returns null at 31 ms`
  - `moveJoint moves both edges to the same ms`
  - `moveJoint stops both edges at the outer limit`: drag past ayah N+1's end, and both edges stop
    at end − 10.
  - `unlink moves one edge only`
  - `nearestHandle counts a joint once`
  - `UndoStack drops oldest past limit`
  - `push after undo clears redo`
  - `undo on empty returns null`
- [ ] **Step 2:** Run `npx ng test --watch=false --include='src/app/features/admin/audio/utils/**'`.
      Expect FAIL.
- [ ] **Step 3:** Implement. **Step 4:** Run. Expect PASS. Commit:
      `feat(timing): linked joints and an undo stack for the timing editor (B32)`.

### Task 8: Service and models on the new endpoints

**Files:**

- Modify: `models/audio-timestamps.models.ts`
- Modify: `services/audio-timestamps.service.ts` and its `.spec.ts`
- Modify: `components/timestamp-editor/timestamp-editor.component.ts`
  - load and save through the new calls;
  - drop the R2 JSON path and `ayah_timings_url` and the surah-bounds code;
  - add a `@HostListener('window:beforeunload')` that calls `preventDefault` while `dirty()`;
  - add the 409 dialog.
- Modify: the component spec
- Modify: `recitations/models/recitation-timings.models.ts`. Add `reviewed_ayahs_count` to the track
  row type.

**Interfaces:**

- Consumes: Task 2–4 contracts.
- Produces:
  - `type ReviewStatus = 'unreviewed' | 'approved' | 'flagged'`
  - `interface TimingAyah { ayahKey: string; number: number; text: string; startMs: number | null; endMs: number | null; reviewStatus: ReviewStatus | null; reviewedBy: string | null; reviewedAt: string | null }`
  - `interface TrackTimings { trackId: number; assetId: number; qualityId: number; surahNumber: number; durationMs: number | null; revision: string; ayahs: TimingAyah[] }`
  - Service methods:
    - `loadTrackTimings(trackId: number): Observable<TrackTimings>`
    - `saveTrackTimings(trackId: number, revision: string, rows: { ayahKey: string; startMs: number; endMs: number }[]): Observable<TrackTimings & { changed: string[] }>`
    - `setReview(trackId: number, ayahKeys: string[], status: ReviewStatus): Observable<{ ayahs: Pick<TimingAyah,'ayahKey'|'reviewStatus'|'reviewedBy'|'reviewedAt'>[]; reviewedCount: number; timedCount: number }>`
  - Every call sends `context: callerShowsErrors()`.
  - `class TimingsConflictError { revision: string }` is thrown by `saveTrackTimings` on 409
    `timings_conflict`.
  - The old `TimingUploadRejectedError` / `assertAccepted` path is removed from the editor's save.
    The recitation page's upload keeps its own.

- [ ] **Step 1:** Write the specs. Use `HttpTestingController`:
  - `loadTrackTimings maps snake_case to TimingAyah`
  - `saveTrackTimings PUTs revision and ms rows`
  - `saveTrackTimings maps 409 timings_conflict to TimingsConflictError`
  - `setReview POSTs keys and status`
  - Component:
    - `opens a non-default quality with its timings`: the route has `quality=echo`, and the GET is
      made by track id.
    - `conflict opens the reload dialog`
    - `beforeunload is prevented only when dirty`
    - `save sends only ayah rows (no surah bounds)`
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS, plus type-check and `ng build`.
      Commit: `feat(timing): load and save the editor through the track timings API (B32)`.

### Task 9: Suspect detection (pure util)

**Files:**

- Create: `utils/timing-suspects.util.ts` and its `.spec.ts`

**Interfaces:**

- Consumes: `Float32Array` min/max peaks at `peaksPerSecond` (as `peaks()` holds today), plus
  `TimingAyah[]` and `validateMarkers` issues (`MarkerIssue[]`).
- Produces:
  - `type SuspectReason = 'invalid' | 'edge-in-sound' | 'duration-outlier' | 'too-short' | 'long-gap'`
  - `interface SuspectFinding { reason: SuspectReason; edge: 'start' | 'end' | null; severity: number }`
  - `interface AyahSuspicion { ayahKey: string; severity: number; findings: SuspectFinding[] }`
  - `interface LoudnessProfile { floor: number; speech: number }`
  - `loudnessProfile(peaks: Float32Array, peaksPerSecond: number): LoudnessProfile`: the 20th and
    60th percentiles of 100 ms window means of |peak|.
  - `arabicLetterCount(text: string): number`: counts `[ء-يٱ]` after removing `[ً-ٰٟۖ-ۭ]`.
  - `detectSuspects(ayahs: TimingAyah[], issues: MarkerIssue[], peaks: Float32Array | null, peaksPerSecond: number, durationMs: number | null): Map<string, AyahSuspicion>`
  - `SENSITIVITY = { low: 0.8, medium: 0.6, high: 0.4 } as const`
  - `isSuspect(s: AyahSuspicion | undefined, threshold: number): boolean`: true when there is an
    `invalid` finding or `severity >= threshold`.
- Formulas and constants are exactly spec §6.1. They are the only non-obvious code, so here they
  are:

```ts
const edgeSeverity = (e: number, p: LoudnessProfile) =>
  p.speech <= p.floor ? 0 : clamp01((e - p.floor) / (p.speech - p.floor));
const durationSeverity = (r: number, median: number) =>
  clamp01((Math.abs(Math.log(r / median)) - Math.log(1.6)) / Math.log(2));
// too-short: end-start < 400 → 0.9 ; long-gap: start - prevEnd > 3000 → 0.5
// edge-in-sound window ±40 ms; skip first start / last end within 200 ms of track edges
// duration-outlier needs ≥5 timed ayahs; skip ayahs with 0 letters
```

- [ ] **Step 1:** Write the specs. Use synthetic peaks: silence at 0.01, speech at 0.5.
  - `edge in silence has severity 0`
  - `edge mid-speech has severity 1`
  - `duration-outlier is skipped below 5 timed ayahs`
  - `zero-letter ayah is skipped`
  - `3.2x median scores 1, 1.6x scores 0`
  - `too-short flags 399 ms not 400 ms`
  - `long-gap flags 3001 ms`
  - `invalid issue is a suspect at any threshold`
  - `untimed ayahs produce no findings`
  - `no peaks skips edge-in-sound only`
  - `arabicLetterCount ignores tashkeel and Quranic marks`. Use "بِسۡمِ" → 3.
  - Performance: `runs under 30 ms for 286 ayahs and 2 h of peaks`. Use `performance.now()` and give
    CI headroom with a 100 ms assert.
- [ ] **Step 2–4:** FAIL, implement, PASS. Commit:
      `feat(timing): flag ayah timings that may need a look (B32)`.

### Task 10: Bounded playback and a 60 Hz playhead

**Files:**

- Modify: `utils/audio-playback.ts` and its `.spec.ts`

**Interfaces:**

- Produces (new members on `AudioPlayback`):
  - `setRate(rate: 0.75 | 1 | 1.25 | 1.5): void`. Sets `playbackRate` and `preservesPitch = true`.
  - `playRange(fromMs: number, toMs: number, opts?: { loop?: boolean }): void`
  - `cancelRange(): void`
  - `readonly rangeActive: Signal<boolean>`
  - `positionMs` is now written on every animation frame while playing (rAF loop, started on `play`
    and stopped on `pause`/`ended`/destroy), as well as on `timeupdate`/`seeked`.
  - Range end rule: in the rAF tick, when `currentTime*1000 >= toMs`, a loop seeks to `fromMs`;
    otherwise it pauses and seeks to `toMs`.
  - A manual seek outside the range, or a `pause()` call, cancels the range.

- [ ] **Step 1:** Write the specs. Use a fake media element and a fake `requestAnimationFrame` fed
      by `jasmine.clock` or a manual tick:
  - `positionMs follows currentTime each frame while playing`
  - `playRange pauses at toMs`
  - `loop seeks back to fromMs`
  - `seek outside range cancels it`
  - `setRate sets playbackRate and preservesPitch`
  - `rAF loop stops on pause and destroy`
- [ ] **Step 2–4:** FAIL, implement, PASS. Commit:
      `feat(timing): bounded and looped playback with a frame-accurate playhead (B32)`.

### Task 11: Canvas: status tints, joints, drag badge, smooth redraw

**Files:**

- Modify: `components/waveform-canvas/waveform-renderer.ts` and its spec
- Modify: `components/waveform-canvas/waveform-canvas.component.ts` and its spec

**Interfaces:**

- Consumes: `jointPartner` (Task 7), `AyahSuspicion` (Task 9) and `ReviewStatus` (Task 8).
- Produces (new renderer inputs):
  - `regions: { ayahKey: string; startMs: number; endMs: number; tint: 'neutral'|'approved'|'suspect'|'flagged'; selected: boolean; label: string }[]`
  - `playedUntilMs: number`
  - `dragBadge: { ms: number; unlinked: boolean } | null`
  - Joints are drawn as one handle.
- New tokens, read like the existing colours: `--timing-approved`, `--timing-suspect`,
  `--timing-flagged`, `--timing-played`.
- Canvas component:
  - redraws are coalesced to one per `requestAnimationFrame`;
  - the pointer hit-test uses binary search over the sorted markers;
  - `markerMoved` gains `unlink: boolean` (`event.shiftKey`);
  - the height input is one of `160|240|360`.

- [ ] **Step 1:** Write the specs, using the stub-context `fillRect`/`fillText` assertions already
      used in `waveform-renderer.spec`:
  - `approved region uses the approved token`
  - `joint draws one handle`
  - `badge text is mm:ss.mmm at the handle`
  - `peaks left of playedUntilMs use the played token`
  - `three signal changes in one frame draw once`
  - `shift-drag emits unlink true`
- [ ] **Step 2–4:** FAIL, implement, PASS. Commit:
      `feat(timing): tint ayah regions by review state and show the drag time (B32)`.

### Task 12: Page layout: ayah panel, virtual list, review drawer, header

**Files:**

- Create: `components/timing-ayah-panel/timing-ayah-panel.component.{ts,html,less,spec.ts}`. Inputs:
  `ayah`, `suspicion` and `playing`. Outputs: `play`, `loop`, `playEdge('start'|'end')`, `approve`,
  `flag` and `approveNext`.
- Create: `components/timing-ayah-list/timing-ayah-list.component.{ts,html,less,spec.ts}`. It uses
  `cdk-virtual-scroll-viewport` with `itemSize` 56. Inputs: `ayahs`, `suspicions`, `selectedKey`,
  `followKey` and `filter: 'all'|'suspects'|'unreviewed'|'flagged'`. Outputs: `select` and
  `playAyah`.
- Create: `components/timing-review-drawer/timing-review-drawer.component.{ts,html,less,spec.ts}`.
  It is an `nz-drawer`, placed `end`. Inputs: `suspects` and `sensitivity`. Outputs: `goTo`,
  `listen`, `approve`, `flag`, `sensitivityChange` and `approveNonSuspects`. Sorting (severity or
  time) is local state.
- Modify: `components/timestamp-editor/timestamp-editor.component.{ts,html,less}`:
  - header capsule with ‹ ›;
  - "Reviewed x/y" bar;
  - undo/redo buttons;
  - rate, loop and follow toggles;
  - height presets;
  - wiring for the children.
- Modify: `public/i18n/en.json` and `ar.json`. New keys go under `ADMIN.AUDIO.TIMESTAMPS.REVIEW.*`,
  `.PANEL.*`, `.LIST.*`, `.SUSPECT.<reason>`, `.SHORTCUTS.*` and `.CONFLICT.*`. The Arabic wording
  follows spec §6.3: "قد يحتاج إلى مراجعة".

**Interfaces (page state added):**

- `ayahs = signal<TimingAyah[]>`, `revision = signal<string>`,
  `undo = new UndoStack<ReadonlyMap<string, number>>()`
- `sensitivity = signal<'low'|'medium'|'high'>` (persisted)
- `suspicions = computed(() => detectSuspects(...))`
- `suspectKeys = computed(...)`: the not-approved suspects, ordered by time.
- `selectedAyahKey = signal<string|null>`
- The list filter is synced with the `?show=` query param through
  `router.navigate(..., { replaceUrl: true, queryParamsHandling: 'merge' })`.
- Review actions call `setReview` with optimistic update and roll back on error.
  - "Approve & next" moves to the next not-approved suspect, then to the next unreviewed ayah.
  - "Approve all non-suspects" approves every unreviewed ayah that is not a suspect, in batches of
    at most 300, after an `NzModalService.confirm` that shows the count.

- [ ] **Step 1:** Write the specs. Stub `NzModalService` through `overrideProvider`.
  - Panel: `shows Uthmani text and reasons`, `approve emits`.
  - List: `filter suspects shows only suspects`, `renders fewer than 50 rows for 286 ayahs`.
  - Drawer: `sorts by severity by default`, `sensitivity change emits`.
  - Page:
    - `capsule next selects next suspect and seeks`
    - `approve & next moves to next suspect`
    - `approve rolls back on error and shows one toast`
    - `approve all non-suspects confirms with count and batches by 300`
    - `?show=flagged restores the list filter`
    - `follow keeps the playhead inside the middle 80% of the view`
    - `follow keeps the playing row in the list viewport`
    - `undo after drag restores previous ms`
- [ ] **Step 2–4:** FAIL, implement, PASS. Run `npm run check:i18n`, type-check and `ng build`.
      Commit: `feat(timing): review layout with ayah panel, ayah list and review drawer (B32)`.

### Task 13: Keyboard map and shortcut help

**Files:**

- Modify: `components/timestamp-editor/timestamp-editor.component.ts` (the existing key handler,
  :588-625)
- Modify: its `.html`, for a "?" `nz-popover` listing `SHORTCUTS.*`
- Modify: its spec

**Interfaces:** the exact key table in spec §5.4. ↑/↓ move between ayahs; `[`/`]` keep moving
between handles. The existing typing and focused-button skips stay.

- [ ] **Step 1:** Write the specs, one per new key:
  - `M moves nearest handle to playhead while playing`
  - `P plays the selected ayah range`
  - `L toggles loop`
  - `B plays PREROLL/POSTROLL around the selected handle`
  - `N and Shift+N cycle suspects`
  - `A, Shift+A, F set review`
  - `Cmd+Z / Cmd+Shift+Z / Ctrl+Y undo and redo`
  - `Esc cancels loop and deselects`
  - `keys are ignored while typing in an input`
- [ ] **Step 2–4:** FAIL, implement, PASS. Commit:
      `feat(timing): review keyboard shortcuts and help (B32)`.

### Task 14: Recitation page progress, docs and the full gate

**Files:**

- Modify: `recitations/components/recitation-detail/recitation-detail.component.html`, next to the
  timing coverage tag in the track list. Add a "Reviewed x/y" tag, shown when
  `timed_ayahs_count > 0`.
- Modify: the matching spec, `features/admin/audio/README.md` (rewrite the stale contract section to
  describe the new endpoints) and `PROJECT_MAP.md`.

- [ ] **Step 1:** Spec: `shows reviewed count only for timed tracks`. FAIL, then implement, then
      PASS.
- [ ] **Step 2:** Full gate:
  - `npx ng test --watch=false`
  - `npx tsc --noEmit -p tsconfig.app.json`
  - `npx ng build`
  - `npm run lint`
  - `npx prettier --check .`
  - `npm run check:i18n`

  All must be clean.

- [ ] **Step 3:** Browser check. Dispatch a `sonnet` agent with claude-in-chrome against FE :4441 →
      BE :8221 (scratch DB seeded with one recitation, two qualities, and surah 2 timed with 2
      overlaps and one ayah 3× too long). It should check and report screenshots for:
  - the non-default quality opens with its timings;
  - the capsule count matches the planted problems;
  - N jumps between them;
  - a joint drag moves both edges and shows the badge;
  - Shift splits the joint;
  - undo and redo;
  - P, L and B play the right ranges;
  - A / Shift+A update the status and the "Reviewed" bar;
  - save, then a second tab's stale save shows the conflict dialog;
  - closing a dirty tab warns;
  - Arabic RTL and the dark theme both look right.
- [ ] **Step 4:** Performance. Record a Chrome trace during a 5-second drag on a 2-hour track and
      confirm no long frames over 16 ms from our code. Log the result in the PR.
- [ ] **Step 5:** Commit the docs. Open the frontend PR against `staging` and link the backend PR.
      Merge order: backend first. Add Q1–5 from spec §9 to `cms/QUESTIONS.md`. Update `cms/TODO.md`
      B32 with the PRs, worktrees and ports.
