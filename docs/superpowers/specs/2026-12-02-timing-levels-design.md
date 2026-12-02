# Word and sentence timings, and the reviewer gaps from Munajjam (B32 part 2)

Date: 2026-12-02. Extends `2026-12-02-recitation-timing-review-design.md` (part 1). Same branches
(`feat/b32-timing-review`) and worktrees. Closes the open half of B15 (level = word / sentence).

## Source data

Munajjam alignment files (one JSON per surah; sample: 114 files by محمد الوادعي). The upload already
accepts them but keeps only `ayahs[].start/end`.

```jsonc
{
  "surah_id": 2, "surah_name": "البقرة", "audio_file": "…mp3", "riwaya": "hafsh", "method": "hybrid",
  "reciter": "…",                       // sometimes
  "ayahs": [{
    "ayah_number": 74, "start": 1422.807, "end": 1465.077, "text": "…", "similarity": 0.98,
    "words": [{ "word": "مِنْهُ", "start": 1450.02, "end": 1450.1, "ayah_number": 74,
                "confidence": 1.0, "is_repetition": true, "repetition_type": "waqf_ibtida" }]
  }],
  "breath_groups": [{
    "group_index": 135, "start_time": 1449.755, "end_time": 1458.035, "duration": 8.28,
    "text": "…", "ayah_numbers": [74], "similarity": 0.98,           // similarity sometimes
    "is_repetition": true, "repetition_type": "waqf_ibtida",          // sometimes
    "overlap_text": "…", "words": [ … ]
  }]
}
```

Facts from the sample: times are seconds (3 decimals). Breath groups ("sentences") never span ayahs
here, but the model allows it. Repetition types seen: `waqf_ibtida`, `verse_retake`. A few rows are
imperfect (5 words with end < start, 1 overlapping word pair, 1 word outside its ayah): they are
stored and surface as hints, never block an upload.

## Backend

### Models (app `content`)

- `RecitationAyahTiming.confidence` — `FloatField(null)`, 0..1, from the ayah `similarity`.
- `RecitationWordTiming` (`track` FK CASCADE, `ayah_key` str 20, `order` PositiveSmallInt — 1-based
  index in the recited sequence of that ayah, repetitions included; `position` PositiveSmallInt null
  — 1-based word position in the ayah's text, null when unknown; `text` str 100; `start_ms`,
  `end_ms` PositiveInt; `confidence` Float null; `repetition_type` CharField 20 blank — `""`,
  `waqf_ibtida`, `verse_retake` or another string from the file). Unique `(track, ayah_key, order)`;
  index `(track, ayah_key)`. `position`: non-repetition words are numbered 1, 2, 3… in order; a
  repeated word takes the position of the nearest earlier non-repeated word in the same ayah with
  the same text (else null).
- `RecitationSentenceTiming` (`track` FK CASCADE, `index` PositiveSmallInt — 1-based order in the
  track; `start_ayah`, `end_ayah` PositiveSmallInt; `text` TextField; `start_ms`, `end_ms`;
  `confidence` Float null; `repetition_type` CharField 20 blank). Unique `(track, index)`.
- No simple-history on the two new tables (77k word rows per full recitation; history would double
  every upload). Ruling, logged in QUESTIONS.md.
- Migrations for the default DB (and audit, if the models touch it — they don't, no history).

### Upload (`asset_recitation_ayah_timestamps_upload_service.py`)

Per file, after the ayah rows (unchanged behaviour): if the file has any `ayahs[].words`, the
track's word rows are **replaced** by the file's; if it has `breath_groups`, the sentence rows are
replaced. A file with neither level leaves existing word/sentence rows alone **unless** an ayah's
times changed, in which case that track's word and sentence rows are deleted (they no longer match).
Ayah `similarity` → `confidence`. Seconds → ms with the existing `_sec_to_ms`. Bulk create in
batches of 2000. Stats gain `words_total`, `sentences_total`.

### Level (`timing_level.py`)

`word` if the asset has any word timing, else `sentence` if any sentence timing, else `ayah` if any
ayah timing, else null. Same `Exists` approach (three correlated subqueries, still no query per
row). Update the description text ("Only `ayah` is produced today" goes).

### Portal API (`api/portal/recitation_timings.py`)

`GET recitation-tracks/{id}/timings/` adds:

```jsonc
{
  …part 1 fields…,
  "levels": ["ayah", "sentence", "word"],          // levels the track has, finest last
  "ayahs": [{ …part 1…, "confidence": 0.98 | null }],
  "words": [{ "ayah_key": "2:74", "order": 26, "position": 24, "text": "مِنْهُ",
              "start_ms": 1450020, "end_ms": 1450100, "confidence": 1.0,
              "repetition_type": "waqf_ibtida" }],                // "" when not a repetition
  "sentences": [{ "index": 135, "start_ayah": 74, "end_ayah": 74, "text": "…",
                  "start_ms": 1449755, "end_ms": 1458035, "confidence": null,
                  "repetition_type": "waqf_ibtida" }]
}
```

Words sorted by (ayah number, order); sentences by index. `revision` covers all three levels (ayahs
as before, then `w:{ayah_key}:{order}:{start}:{end};` then
`s:{index}:{start_ayah}:{end_ayah}:{start}:{end}:{text};` — sentence text is part of it, since a
save sends the whole sentence list and could otherwise restore old text without a 409). Query budget
stays constant (two more queries).

`PUT` body adds optional:

- `words: [{ ayah_key, order, start_ms, end_ms }]` (≤ 2000) — changed words; must exist.
- `sentences: [{ start_ayah, end_ayah, start_ms, end_ms, text }] | null` (≤ 2000) — when present,
  the **full** sentence list replacing the track's (split / merge renumber them); indexes are
  assigned 1..n in time order; `confidence` and `repetition_type` are kept for a sentence whose
  (start_ms, end_ms) is unchanged, else cleared.

Validation adds codes, reported as `{ayah_key, code, level, order?|index?}` items in the same 400:
`word_not_found`, `word_start_not_before_end`, `word_end_after_track`, `word_overlap` (with the
previous or next word of the same ayah, after merging), `word_outside_ayah` (a changed word outside
its ayah's [start, end] by more than 500 ms), `sentence_start_not_before_end`,
`sentence_end_after_track`, `sentence_overlap`, `sentence_ayahs_invalid` (start_ayah > end_ayah or
outside the surah). Existing ayah validation unchanged. Only the ayah changes re-slice; any change
rebuilds nothing public (words/sentences are not published yet).

`changed` lists ayah keys whose ayah, word or sentence timing changed.

### Not in scope

Publishing words/sentences on the public API or the recitations JSON (question logged).

## Frontend editor additions

Level switch **Ayah | Sentence | Word** (only levels the track has). The waveform's handles,
regions, list and panel follow the level:

- **Ayah**: as part 1.
- **Sentence**: one region per sentence; handles draggable with joints (≤ 30 ms) between consecutive
  sentences; split the selected sentence at the playhead (`S`), merge with the next (`Shift+S`);
  list shows sentences (index, ayah range, text, times).
- **Word**: one region per word (repetitions purple); handles draggable with joints between
  consecutive words of the same ayah; list shows the selected ayah's words.

Review status stays per ayah; A/F act on the ayah containing the selection.

Reviewer gaps (all levels unless noted):

1. Exact times: double-click a region, or Edit in the panel / context menu → dialog with start/end
   as `mm:ss.mmm` (or seconds); validated (start < end, inside the track); one undo step.
2. Context menu on the waveform: play this unit, play from here, zoom to this unit, edit times,
   reset this unit, split / merge (sentence level).
3. Time ruler across the top of the waveform: ticks every 0.1/0.2/0.5/1/2/5/10/30/60 s chosen for ≥
   60 px spacing, labels `m:ss` (`m:ss.s` under 1 s ticks).
4. Search in the list: ayah number (`74`, `2:74`) or text (diacritics-insensitive).
5. Close tiny gaps: one action closes every gap < 250 ms at the current level by meeting at the
   midpoint (word level: within an ayah); one undo step; confirm with the count.
6. Centre on playhead: button + `C` key.
7. Waveform height: drag the bottom edge (120–500 px), remembered; presets stay.
8. Reset this unit to its loaded times (panel + context menu), one undo step.
9. Word chips in the panel (click plays the word); while playing, the current word is highlighted
   (karaoke) in the panel's ayah text.
10. Sentence level with split/merge (above).
11. Repetitions: purple regions at word and sentence level; a "Repetitions" tab in the review drawer
    listing them (ayah, text, type) with next/previous (`R` / `Shift+R`).
12. Confidence: ayah and word confidence shown in the panel / word chips; a threshold (80, 85, 90,
    95, 98 %; default 90, remembered) adds the hint `low-confidence` to ayahs whose confidence or
    any word's confidence is below it.

## Testing

Backend: model/upload tests with a fixture trimmed from the real files (Al-Fatiha + a repetition
ayah), level tests, GET/PUT validation per code, constant query counts. Frontend: unit tests per
util and component behaviour; full suite, tsc, build, lint, i18n, prettier. Demo: track 430 gets
word timings converted from QDC's public Alafasy word segments and sentences cut at pauses ≥ 300 ms,
plus one planted repetition, so the browser review has all three levels on audio that matches.
