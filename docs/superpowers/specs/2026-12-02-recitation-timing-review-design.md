# B32 Recitation timing review: design

Status: draft, 2026-12-02. TODO item **B32** (`cms/TODO.md`). Frontend-led, with backend work.

## 1. Why

Publishers check and fix ayah timings in the timestamp editor (`/admin/audio/timestamps/:trackId`).
Today the editor can move boundaries, but it gives no help with _finding_ the bad ones and no way to
record that an ayah has been checked. Reviewing a 286-ayah surah means listening to all of it and
remembering where you got to.

Munajjam Desktop (https://github.com/alinice1998/munajjam-desktop) has a review/QA view built around
that job:

- a waveform with ayah regions coloured by quality;
- a "review N" counter with previous/next-problem buttons;
- a triage list of problem ayahs;
- a "now playing" panel with the ayah text;
- item-bounded playback, linked boundary drags and a live time badge;
- "move the nearest boundary to the playhead" while the audio plays.

B32 brings that **layout and workflow** into our editor. The repo has no licence (checked
2026-12-01), so we copy the design and the workflow, never the code.

## 2. Where we start from

### 2.1 Frontend (`src/app/features/admin/audio/`)

- **Page.** `timestamp-editor.component.ts` (680 lines) owns the state through signals.
- **Waveform.** `waveform-canvas.component.ts` (312) and the framework-free `waveform-renderer.ts`
  (396) draw it with Canvas 2D, one min/max column per CSS pixel. Peaks come from the server (B30,
  int8 min/max at 100/s); a browser decode is the fallback.
- **Markers.** Every ayah has two independent markers (`ayah-N-start`, `ayah-N-end`). Ayah N's end
  and N+1's start never move together, so gaps are kept. A drag is clamped to its neighbours with a
  10 ms minimum gap. Nudge steps are ±10 and ±100 ms. Snap to playhead and keyboard shortcuts exist.
- **Playback.** A hidden `<audio>` element. The playhead updates only on `timeupdate` (about 4 Hz).
  There is no rate control, ayah-only play or loop.
- **Missing.** No undo, no review state, no suspect detection, no `beforeunload` guard. The issues
  banner shows only a count.

### 2.2 Backend

- **Model.**
  `RecitationAyahTiming(track, ayah_key "S:A", start_ms, end_ms, duration_ms, audio_file, size_bytes)`
  with a unique `(track, ayah_key)`. It has `HistoricalRecords` and no review fields.
- **Load.** The editor reads the quality's whole R2 recitations JSON. The URL comes from
  `ayah_timings_url`, which exists only for the default quality.
- **Save.** `POST /portal/timing/upload/` takes a multipart timing file. It runs a per-ayah upsert
  that never deletes, then synchronously rebuilds the whole quality JSON and clears the track
  caches.
- **Quran text.** `apps.quran` stores `Ayah.text` (Uthmani) and `Word` for all 6,236 ayahs.

### 2.3 Bugs B32 fixes along the way

1. **Non-default qualities open empty.** The editor finds no timings URL for them.
2. **Sliced per-ayah MP3s go stale.** An edit never re-slices them.
3. **Last writer wins.** Saves have no concurrency check.
4. **Weak validation.** Overlaps, out-of-range ayahs and ends past the track are accepted.
5. **Surah bounds are thrown away.** The surah start/end markers are edited and sent, but the
   backend drops them.
6. **Snap to playhead is imprecise.** It can be off by up to ~250 ms, because the playhead only
   updates on `timeupdate`.
7. **Edits are lost silently.** Closing the tab discards them without warning.

## 3. Goals and non-goals

**Goals**

- **G1.** A reviewer can find the doubtful ayahs of a surah without listening to all of it, and move
  through them with one key.
- **G2.** A reviewer can check one boundary in a few seconds:
  - play around it;
  - loop the ayah;
  - slow it down;
  - drag it with a live time readout;
  - undo a mistake.
- **G3.** Review progress is saved per ayah (unreviewed / approved / flagged) and shown on the
  recitation page.
- **G4.** Saving is safe:
  - it is validated on the server;
  - a stale save gets a conflict error instead of overwriting;
  - it covers every quality;
  - the sliced ayah MP3s are refreshed.
- **G5.** The editor stays smooth on a 2-hour, 286-ayah track.

**Non-goals (not in B32)**

- Word-level or sentence-level timings. Nothing stores them; that would be its own item.
- Automatic alignment, or any machine-learning confidence score.
- Adding a timing to an untimed ayah, or deleting one. Splitting or merging ayahs.
- Gating publication on review. Timings stay live as soon as they are saved, as they are today (see
  §9 Q1).
- Copying Munajjam's breath (pause-group) layer or its repetitions handling. We have no such data.

## 4. Screen

```
+----------------------------------------------------------------------------------+
| ← Recitation · Al-Baqarah (2) · Quality "128k"     [Review 7 ‹ ›] [Undo][Redo]   |
|                                     Reviewed 112/286 ▓▓▓░░  [Discard] [Save ⌘S]  |
+----------------------------------------------------------------------------------+
| toolbar: ▶ | 0.75 1 1.25 1.5 | Loop ayah | Play boundary | Follow | − ==o== + Fit  |
| ruler    00:05        00:10        00:15                                          |
| waveform |  2:4  (status tint)  |  2:5 ⚠  |  2:6 ✓  |   ← regions + peaks         |
|          ●──────────────────────●─────────●─────────●  ← boundary handles         |
|                       ┌ 01:23.456 ┐  ← live time badge while dragging             |
+------------------------------------+---------------------------------------------+
| AYAH PANEL (selected/playing)       | AYAH LIST (virtual scroll)                  |
|  ﴿ Uthmani text of 2:5, large ﴾      | ✓ 2:4  text…        01:10.2–01:19.8  9.6s  |
|  2:5 · 01:19.8 → 01:31.0 · 11.2s     | ⚠ 2:5  text…        01:19.8–01:31.0 11.2s  |
|  ⚠ Boundary in sound (start)        |   2:6  text…        01:31.0–01:38.4  7.4s  |
|  [▶ Ayah] [⟲ Loop] [◀▶ Start edge]  |   filter: All | Suspects | Unreviewed      |
|  [✓ Approve  A] [⚑ Flag  F]         |                                             |
|  [Approve & next  ⇧A]               |                                             |
+------------------------------------+---------------------------------------------+
```

### 4.1 Header

- **Context.** Back link, surah name and quality name.
- **Review capsule.** "Review _n_", where _n_ is the number of suspects that are not approved, with
  ‹ › to the previous/next one. It wraps round and is ordered by time. Clicking the label opens the
  review panel (§4.5).
- **Progress.** Undo/redo, a "Reviewed x/y" progress bar, then Discard and Save.

### 4.2 Waveform (existing component, extended)

- **Region tint per ayah.** The tint shows the ayah's status:
  - flagged: red
  - suspect, not approved: amber
  - approved: green
  - unreviewed: neutral
  - selected: an accent outline on top
- **Region label.** "S:A", with ⚠ only when the ayah is a suspect.
- **Handles.** As today. A drag shows a floating `mm:ss.mmm` badge above the handle.
- **Joints and gaps.** A _joint_ (ayah N's end and N+1's start ≤ `JOINT_MS` = 30 ms apart) is drawn
  as one handle and moves as one. Holding Shift while dragging moves one edge only, and the handle
  colour changes to show it. A gap (more than 30 ms) keeps two independent handles, as today.
- **Played vs unplayed.** Peaks left of the playhead are drawn in the accent colour, the rest in the
  muted colour.
- **Playhead.** Driven by `requestAnimationFrame` while playing (60 Hz), not by `timeupdate`.
- **Kept from today.** Cursor-anchored wheel zoom, pan/scrub and "Fit track". "Follow playhead"
  becomes a toggle that persists per user.
- **Resizable height.** Three presets (160 / 240 / 360 px), remembered per user.

### 4.3 Ayah panel

The panel shows the selected ayah, or the playing ayah when nothing is selected:

- the Uthmani text, large and RTL, from `Ayah.text`;
- the ayah key, start, end and duration;
- its review status, and who reviewed it and when;
- its suspect reasons, in plain words, each naming the edge it concerns.

Actions:

- **Play ayah.** Plays from start to end, then stops.
- **Loop.** Repeats the ayah until stopped.
- **Play start edge / Play end edge.** Plays from edge − `PREROLL_MS` (1,500 ms) to edge +
  `POSTROLL_MS` (1,500 ms).
- **Approve, Flag, Approve & next.** "Approve & next" approves the ayah, then selects the next
  unapproved suspect, or the next unreviewed ayah when there are no suspects left.

### 4.4 Ayah list

- **Virtual scroll.** Uses `@angular/cdk` virtual scroll. It is already a dependency.
- **Row.** Status icon, ayah key, the first ~40 characters of the text, start–end and duration.
  Suspect rows get a ⚠ chip with the top reason.
- **Clicks.** Clicking a row selects the ayah and seeks to its start. Double-click plays the ayah.
- **Filter.** All / Suspects / Unreviewed / Flagged. The filter is kept in the URL query (`?show=`).
- **Following.** With "Follow" on, the list keeps the playing row in view.

### 4.5 Review panel (side drawer, not a modal, so the waveform stays visible)

- **Contents.** Every suspect of the surah, sortable by severity (default) or by time. Each card
  shows the ayah key, its reasons, a severity bar and the status.
- **Card actions.** Listen (play ayah), Go to (select and scroll the waveform there), Approve, Flag.
- **Sensitivity.** Low / Medium / High. It changes the suspect threshold (§6.2) and re-tints
  everything live. It is remembered per user.
- **Bulk approve.** "Approve all non-suspects" approves every unreviewed ayah that is not a suspect,
  after a confirmation that states the count.

### 4.6 Recitation detail page

The track list shows "Reviewed x/y" next to the existing timing coverage tag.

## 5. Editing and playback rules

### 5.1 Boundaries

- **Clamping.** A move is clamped between the chain neighbours with a minimum gap of
  `MIN_MARKER_GAP_MS` (10 ms, as today) and within [0, duration].
- **Joint moves.** Moving a joint moves both edges. The clamp then uses the outer neighbours: the
  start of ayah N and the end of ayah N+1, each with a 10 ms minimum.
- **Linked moves are all or nothing.** If either side would break the clamp, both edges stop at the
  limit. One side never moves without the other.
- **Shift-drag splits a joint.** The edges then become independent. If the gap is still ≤ 30 ms they
  will join again on the next load, which is intended.
- **Nudges.** `,` `.` move ±10 ms and `<` `>` ±100 ms (unchanged). They act on the selected handle,
  so on a joint they move both edges.
- **Snap to playhead (Enter).** Moves the selected handle to the playhead, which is now exact (§2.3
  bug 6).
- **Move nearest to playhead (M), new.** Moves whichever handle is closest to the playhead to the
  playhead. It works while the audio keeps playing, for the tap-along fix.
- **Surah bounds are removed.** The `surah-start`/`surah-end` markers go away, because the backend
  never stored them (§2.3 bug 5).

### 5.2 Undo and redo

- **What is recorded.** A command stack of marker snapshots (`Map<id, ms>`), capped at 200 entries.
- **What counts as one entry.** A whole drag (pointerdown → pointerup, using the existing
  `markerReleased` output), one nudge, one snap, one move-nearest, or one Discard.
- **Shortcuts.** ⌘/Ctrl+Z undoes; ⌘/Ctrl+Shift+Z and Ctrl+Y redo. Both have toolbar buttons.
- **Review statuses are not undone.** They save on their own (§7.3), so they stay out of the stack.
- **After a save.** The stack is kept, so you can still undo past a save. The page then becomes
  dirty again.

### 5.3 Playback

- **Engine.** Stays on the `<audio>` element. The rate is set with `playbackRate` (0.75 / 1 / 1.25 /
  1.5, with `preservesPitch = true`) and remembered per user.
- **Bounded play** (ayah, edge, loop) stops at its end:
  - an rAF check on `currentTime` pauses it within one frame of the end;
  - a loop seeks back to the start instead of pausing.
  - Pressing Space or seeking elsewhere cancels it.
- **Playhead and follow.** The playhead is read from `currentTime` on each animation frame while
  playing. "Follow" keeps the playhead inside the middle 80% of the view.

### 5.4 Keyboard (skipped while typing; shown in a "?" popover)

| Key               | Action                                |
| ----------------- | ------------------------------------- |
| Space             | Play / pause                          |
| ← / → (Shift)     | Seek ±1 s (±5 s)                      |
| ↑ / ↓             | Previous / next ayah: select and seek |
| `[` / `]`         | Previous / next handle                |
| `,` `.` / `<` `>` | Nudge ±10 ms / ±100 ms                |
| Enter             | Snap selected handle to playhead      |
| M                 | Move nearest handle to playhead       |
| P                 | Play selected ayah                    |
| L                 | Loop selected ayah (toggle)           |
| B                 | Play around the selected handle       |
| N / Shift+N       | Next / previous suspect               |
| A / Shift+A       | Approve / approve and go to next      |
| F                 | Flag (toggle)                         |
| ⌘Z / ⌘⇧Z          | Undo / redo                           |
| ⌘S                | Save                                  |
| Esc               | Deselect / stop loop                  |
| ?                 | Shortcut help                         |

Arrow keys always mean earlier or later in time, never a direction on screen, as today.

## 6. Suspect detection (client side, pure functions)

### 6.1 Reasons

We have no aligner confidence, so suspects come from signals we do have: the peaks, the timings and
the ayah text. Each reason gives a severity between 0 and 1.

| Reason             | Rule                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------- |
| `invalid`          | Any existing `validateMarkers` issue (out of range, zero length, crosses neighbour, overlap). Severity 1. |
| `edge-in-sound`    | A start or end edge sits on sound, not silence (formula below).                                           |
| `duration-outlier` | The ayah is unusually long or short for its letter count (formula below).                                 |
| `too-short`        | `end − start < 400 ms`. Severity 0.9.                                                                     |
| `long-gap`         | The gap before this ayah is over 3,000 ms (possible missing audio or a misplaced start). Severity 0.5.    |

**`edge-in-sound`**

- _e_ is the mean |peak| over ±40 ms around the edge.
- _floor_ is the 20th percentile and _speech_ the 60th percentile of 100 ms window energies over the
  whole track. Both are computed once per track.
- Severity = clamp((_e_ − _floor_) / (_speech_ − _floor_), 0, 1).
- Skipped for the first ayah's start and the last ayah's end when they lie within 200 ms of the
  track edge.

**`duration-outlier`**

- _r_ = duration ÷ letter count. Letters are the Arabic letters of `Ayah.text`, with diacritics and
  Quranic marks removed.
- _m_ is the median of _r_ over the surah.
- Severity = clamp((|ln(_r_/_m_)| − ln 1.6) / ln 2, 0, 1). An ayah 1.6× off the median starts at 0,
  and 3.2× off reaches 1.
- Needs at least 5 timed ayahs in the surah; otherwise the reason is skipped.

**Ayah severity.** It is the highest severity among its reasons. An ayah is a **suspect** when its
severity is at or above the sensitivity threshold.

### 6.2 Sensitivity

| Setting          | Threshold |
| ---------------- | --------- |
| Low              | 0.8       |
| Medium (default) | 0.6       |
| High             | 0.4       |

- The setting is stored per user in `localStorage` (`fanar.timing.sensitivity`), wrapped in
  try/catch.
- `invalid` always counts as a suspect, whatever the setting.

### 6.3 Wording

The UI says "may need a look" ("قد يحتاج إلى مراجعة"), never "wrong". Each reason has a one-line
explanation, for example "The start of this ayah sits on sound, not on a pause."

## 7. Backend

### 7.1 Model

New fields on `RecitationAyahTiming`:

| Field           | Definition                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------- |
| `review_status` | `CharField(16)`, choices `unreviewed` (default), `approved`, `flagged`, indexed together with `track` |
| `reviewed_by`   | FK to User, null, `SET_NULL`                                                                          |
| `reviewed_at`   | `DateTimeField`, null                                                                                 |

- Migrations are needed in `content` and for the history model in the audit DB.
- Existing rows become `unreviewed`.
- **Rule:** when a save changes an ayah's `start_ms` or `end_ms`, its status resets to `unreviewed`
  and `reviewed_by`/`reviewed_at` are cleared. A `flagged` ayah stays flagged, because a flag means
  "still wrong" until someone approves it.

### 7.2 `GET /portal/recitation-tracks/{track_id}/timings/`

- **Permission:** `PORTAL_READ_RECITATION`, scoped with `portal_publisher_q` on the track's asset.
- **Response:**

```json
{
  "track_id": 812,
  "asset_id": 31,
  "quality_id": 4,
  "surah_number": 2,
  "duration_ms": 7123456,
  "revision": "9f1c…",
  "ayahs": [
    {
      "ayah_key": "2:1",
      "number": 1,
      "text": "الٓمٓ",
      "start_ms": 12340,
      "end_ms": 15010,
      "review_status": "approved",
      "reviewed_by": "Ahmad",
      "reviewed_at": "2026-12-03T10:00:00Z"
    },
    {
      "ayah_key": "2:2",
      "number": 2,
      "text": "…",
      "start_ms": null,
      "end_ms": null,
      "review_status": null,
      "reviewed_by": null,
      "reviewed_at": null
    }
  ]
}
```

- **Every ayah of the surah is listed**, timed or not, so the panel always has the text.
- **Query budget:** 4 queries — track + asset, ayahs, timings + reviewer, and the permission check.
  The data comes from the database, not the R2 JSON. That fixes §2.3 bug 1 (every quality loads) and
  removes the cross-origin fetch.
- **`revision`:** sha1 over the ordered `(ayah_key, start_ms, end_ms)` of the track's timings.
  Review changes don't alter it.
- **404 codes:** `track_not_found` (also for a track the caller can't see).

### 7.3 `PUT /portal/recitation-tracks/{track_id}/timings/`

- **Permission:** `PORTAL_UPLOAD_TIMING`.
- **Body:**
  `{ "revision": "<from GET>", "ayahs": [{"ayah_key": "2:1", "start_ms": 12340, "end_ms": 15010}, …] }`

**Validation.** Any failure returns 400 `validation_error` in the standard A10 shape, with `extra`
listing `{ayah_key, code}`:

| Code                   | Meaning                                        |
| ---------------------- | ---------------------------------------------- |
| `ayah_not_in_surah`    | The ayah key is not in this surah              |
| `duplicate_ayah`       | The same ayah key appears twice                |
| `start_not_before_end` | `start_ms` is not below `end_ms`               |
| `end_after_track`      | `end_ms` is past `duration_ms` + 500 ms        |
| `overlap`              | The ayah starts before the previous ayah's end |

**Conflict.** If the revision doesn't match, the server answers 409 `timings_conflict`, with
`extra.revision` set to the current revision.

**Semantics.** The request **replaces the track's timings for the ayahs it lists**. Ayahs left out
of the body are left alone. B32 doesn't delete timings (§3), so this keeps the existing upsert
meaning.

**In one transaction:**

1. Update the changed rows with history and `default_user=request.user`.
2. Reset review on the changed rows (§7.1).
3. Then, `on_commit`:
   - `sync_asset_recitations_json_file(asset_id, quality_id)`;
   - `invalidate_recitation_quality_cache(asset_id, quality)`;
   - queue `slice_recitation_track_task.delay(track_id, ayah_keys=[changed])`.

**Response:** the same shape as GET, with the new revision, plus `changed: [ayah_key…]`.

**Old upload.** `POST /portal/timing/upload/` stays unchanged for file uploads from the recitation
page.

### 7.4 `POST /portal/recitation-tracks/{track_id}/timings/review/`

- **Permission:** `PORTAL_UPLOAD_TIMING`.
- **Body:**
  `{ "ayah_keys": ["2:5","2:6"], "status": "approved" | "flagged" | "unreviewed", "revision": "…" }`.
  At most 300 keys, and only timed ayahs of this track; anything else is `ayah_not_timed`.
  `revision` is the one the reviewer read (the editor always sends it): when the track's timings
  changed since, the review is refused with 409 `timings_conflict`, so an approval always covers the
  times the reviewer saw. The check is track-wide, like a save's — any change to the track's timings
  refuses the whole batch, and the editor offers the reload dialog.
- **Writes:** one `bulk_update` with history. It sets `reviewed_by`/`reviewed_at` to the caller and
  now, or clears them for `unreviewed`.
- **Response:**
  `{ "ayahs": [{ayah_key, review_status, reviewed_by, reviewed_at}…], "reviewed_count": n, "timed_count": m }`.
- **Side effects:** none on the JSON export or the caches, because review status is not published.

### 7.5 Slicing a subset

- `RecitationAudioSlicingService.slice_track(track_id, ayah_keys: list[str] | None = None)` slices
  only the listed ayahs when `ayah_keys` is given.
- `slice_recitation_track_task(track_id, ayah_keys=None)` passes it through.
- The existing callers are unchanged.

### 7.6 Track list

- `RecitationTrackOut` gains `reviewed_ayahs_count` (approved only). It is computed with the same
  annotated query as `timed_ayahs_count`, so it adds no query.

## 8. Quality bars

- **Tests.**
  - Backend: tests extend `BaseTestCase`, and every new endpoint pins its query count.
  - Frontend: every pure util is unit-tested (joints, undo, suspects, playback bounds), plus
    component specs for the page.
- **Performance budgets:**
  - a 2-hour, 286-ayah track holds 60 fps while dragging (rAF-coalesced redraws, binary-search
    marker lookup);
  - the list renders under 50 DOM rows;
  - suspect detection runs in under 30 ms on that track.
- **Localisation.** Every string is in `en.json` and `ar.json`. The Arabic UI is RTL except the time
  axis, which stays left-to-right as today.
- **Themes.** Light and dark both work; canvas colours come from CSS tokens.
- **Errors.** Backend errors are shown with `resolveApiErrorMessage` and `callerShowsErrors`, one
  toast each. A 409 opens a dialog: "Someone else saved this surah. Reload (your changes are lost)
  or keep editing."
- **Leaving the page.** A `beforeunload` warning appears while there are unsaved edits, and the
  existing route guard stays.

## 9. Open questions (logged to `cms/QUESTIONS.md`, not blocking)

1. Should "approved" ever gate publication, for example by hiding unreviewed timings from the public
   API? Recommended: no, a review is a QA tracker only.
2. Should approving need a separate permission from editing? Recommended: no, reuse
   `portal_upload_timing`.
3. Is a 30 ms joint threshold right, or should an end and the next start _always_ move together (as
   in Munajjam), with Shift to split? Recommended: 30 ms, which keeps the reciter's real pauses.
4. Should a saved edit reset _approved_ to unreviewed (as specified), or keep it? Recommended:
   reset.
5. Is adding a timing to an untimed ayah in the editor wanted as a follow-up?
