import {
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
  type ElementRef,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import {
  NzContextMenuService,
  NzDropDownModule,
  type NzDropdownMenuComponent,
} from 'ng-zorro-antd/dropdown';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzPopoverModule } from 'ng-zorro-antd/popover';
import { NzProgressModule } from 'ng-zorro-antd/progress';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom, map } from 'rxjs';
import { resolveApiErrorMessage } from '../../../../../shared/utils/api-error-resolver.util';
import { PORTAL_PERMISSIONS } from '../../../constants/portal-permission.constants';
import type { RecitationSurahTrackListItem } from '../../../recitations/models/recitation-tracks.models';
import { RecitationsService } from '../../../recitations/services/recitations.service';
import { AdminAuthService } from '../../../services/admin-auth.service';
import type {
  AyahListFilter,
  AyahReviewRow,
  EditorMarker,
  RepetitionRow,
  MarkerIssue,
  ReviewStatus,
  ReviewUpdate,
  TimingAyah,
  TimingLevel,
  TimingSentence,
  TimingWord,
  TrackIssue,
  TrackTimings,
} from '../../models/audio-timestamps.models';
import { IssuesService } from '../../../issues/services/issues.service';
import { SURAHS_METADATA } from '../../../models/quran-metadata';
import { pluralKey } from '../../../../../shared/utils/plural.util';
import {
  clampView,
  followPlayhead,
  viewAround,
  zoomView,
  type WaveformView,
} from '../../utils/waveform-geometry.util';
import {
  LARGE_TRACK_MS,
  loadPrecomputedWaveformPeaks,
  loadWaveformPeaks,
  PEAKS_RESOLUTION_PER_SECOND,
  type WaveformPeaks,
} from '../../utils/waveform-peaks.util';
import {
  WaveformCanvasComponent,
  type MarkerDragEvent,
} from '../waveform-canvas/waveform-canvas.component';
import {
  AudioTimestampsService,
  TimingsConflictError,
  TimingsInvalidError,
  type TimingIssue,
} from '../../services/audio-timestamps.service';
import { AudioPlayback, PLAYBACK_RATES, type PlaybackRate } from '../../utils/audio-playback';
import {
  drawnHandle,
  hiddenJointEnds,
  jointPartner,
  moveHandle,
  nearestHandle,
  type JoinRule,
} from '../../utils/timestamp-joints.util';
import {
  SENSITIVITY,
  detectSuspects,
  isSuspect,
  loudnessProfile,
  type Sensitivity,
} from '../../utils/timing-suspects.util';
import { UndoStack } from '../../utils/undo-stack';
import {
  changedWordRows,
  mergeSentences,
  sentenceMarkers,
  sentenceRows,
  sentencesChanged,
  sentencesFromMarkers,
  sortWords,
  splitSentence as splitSentenceAt,
  GAP_CLOSE_MS,
  closeGaps,
  unitAt,
  wordMarkers,
  wordsFromMarkers,
} from '../../utils/timing-levels.util';
import { TimingAyahListComponent } from '../timing-ayah-list/timing-ayah-list.component';
import { TimingAyahPanelComponent } from '../timing-ayah-panel/timing-ayah-panel.component';
import {
  TimingAyahReportsComponent,
  type TrackIssueStatusChange,
} from '../timing-ayah-reports/timing-ayah-reports.component';
import { TimingReviewDrawerComponent } from '../timing-review-drawer/timing-review-drawer.component';
import type { AyahRegion, RegionTint } from '../waveform-canvas/waveform-renderer';
import {
  formatDrift,
  formatNudgeStep,
  formatTimestamp,
  parseTimestamp,
} from '../../utils/timestamp-format.util';
import {
  NUDGE_STEPS_MS,
  buildMarkers,
  groupByAyah,
  hasUnsavedChanges,
  markerAfter,
  markerBefore,
  markerDrift,
  nearestMarker,
  validateMarkers,
} from '../../utils/timestamp-markers.util';

/** One request covers every surah in a recitation, so the track lookup never pages. */
const TRACK_LOOKUP_PAGE_SIZE = 114;

/** Arrow-key seek steps. Always earlier/later in time — never flipped for RTL. */
const SEEK_STEP_MS = 1_000;
const SEEK_STEP_LARGE_MS = 5_000;

/** Keys a focused control activates itself with — the global bindings must not take them. */
const ACTIVATION_KEYS = new Set([' ', 'Enter']);
/** Bindings that act once per press: holding them must not fire a burst of reviews or moves. */
const NO_REPEAT_KEYS = new Set([
  'a',
  'A',
  'f',
  'F',
  'm',
  'M',
  'n',
  'N',
  'p',
  'P',
  'l',
  'L',
  'b',
  'B',
  's',
  'S',
  'e',
  '?',
  'Enter',
]);

/** "Play around a boundary" plays this much before and after it. */
export const PREROLL_MS = 1_500;
export const POSTROLL_MS = 1_500;

/** The review endpoint takes at most this many ayahs per call. */
const REVIEW_BATCH = 300;

export const WAVEFORM_HEIGHTS = [160, 240, 360] as const;
/** Dragging the waveform's bottom edge stays within these heights. */
export const WAVEFORM_MIN_HEIGHT = 120;
export const WAVEFORM_MAX_HEIGHT = 500;

const LIST_FILTERS: readonly AyahListFilter[] = [
  'all',
  'suspects',
  'unreviewed',
  'flagged',
  'issues',
];
/** Report statuses that keep a report open (listed on its ayah). */
const OPEN_REPORT_STATUSES: ReadonlySet<TrackIssue['status']> = new Set([
  'pending',
  'under_review',
]);

/** Per-viewer conveniences, kept in this browser only. */
const PREF_KEYS = {
  sensitivity: 'fanar.timing.sensitivity',
  rate: 'fanar.timing.rate',
  follow: 'fanar.timing.follow',
  height: 'fanar.timing.height',
  confidence: 'fanar.timing.confidence',
} as const;

/** Confidence thresholds (percent) the reviewer can pick. */
export const CONFIDENCE_THRESHOLDS = [80, 85, 90, 95, 98] as const;
/** How strongly a low aligner confidence ranks among the hints. */
const LOW_CONFIDENCE_SEVERITY = 0.7;
type ConfidenceThreshold = (typeof CONFIDENCE_THRESHOLDS)[number];

/**
 * The state before one edit, at every level. Arrays are immutable and shared between snapshots
 * while unchanged, so a snapshot costs three references.
 */
interface EditSnapshot {
  level: TimingLevel;
  ayah: readonly EditorMarker[];
  word: readonly EditorMarker[];
  sentences: readonly TimingSentence[];
}

/**
 * Ayah timestamp editor.
 *
 * Edits the millisecond boundaries that say where each ayah begins and ends inside a
 * recitation track. The audio file itself is read-only here — it is played, never written.
 *
 * Reached from the tracks table on the recitation detail page, which supplies the recitation
 * slug the track lookup needs.
 */
@Component({
  selector: 'app-timestamp-editor',
  standalone: true,
  imports: [
    RouterLink,
    NgIcon,
    TranslateModule,
    NzAlertModule,
    NzButtonModule,
    NzModalModule,
    NzDropDownModule,
    NzInputModule,
    NzPopoverModule,
    NzProgressModule,
    NzSkeletonModule,
    NzToolTipModule,
    WaveformCanvasComponent,
    TimingAyahPanelComponent,
    TimingAyahListComponent,
    TimingReviewDrawerComponent,
    TimingAyahReportsComponent,
  ],
  templateUrl: './timestamp-editor.component.html',
  styleUrl: './timestamp-editor.component.less',
})
export class TimestampEditorComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly recitations = inject(RecitationsService);
  private readonly timestamps = inject(AudioTimestampsService);
  private readonly adminAuth = inject(AdminAuthService);
  private readonly message = inject(NzMessageService);
  private readonly modal = inject(NzModalService);
  private readonly translate = inject(TranslateService);
  private readonly reportsApi = inject(IssuesService);

  private readonly audioRef = viewChild<ElementRef<HTMLAudioElement>>('audio');

  readonly nudgeSteps = NUDGE_STEPS_MS;
  readonly rates = PLAYBACK_RATES;
  readonly heights = WAVEFORM_HEIGHTS;
  readonly sensitivityLevels: Sensitivity[] = ['low', 'medium', 'high'];

  /** Owns the media element and everything about where playback sits. */
  private readonly playback = new AudioPlayback();

  readonly track = signal<RecitationSurahTrackListItem | null>(null);
  readonly markers = signal<EditorMarker[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly playheadMs = this.playback.positionMs;
  readonly isPlaying = this.playback.isPlaying;

  readonly peaks = signal<WaveformPeaks | null>(null);
  readonly peaksLoading = signal(false);
  /** Non-fatal: markers stay editable on a flat timeline when the trace cannot be drawn. */
  readonly peaksError = signal<string | null>(null);
  /** Over `LARGE_TRACK_MS`, or of unknown length, the decode is skipped unless the user asks. */
  readonly peaksOptInRequired = signal(false);
  /** Set while the decode waits on the media element to learn how long the track is. */
  private peaksAwaitingDuration = false;
  readonly view = signal<WaveformView>({ startMs: 0, endMs: 1_000 });

  readonly loading = signal(true);
  readonly saving = signal(false);
  /** Fatal — the page cannot show anything useful. */
  readonly loadError = signal<string | null>(null);
  /** Non-fatal — audio plays, but boundaries could not be read. */
  readonly timestampsError = signal<string | null>(null);

  private readonly destroyRef = inject(DestroyRef);
  private peaksAbort: AbortController | null = null;
  private recitationSlug = '';
  private quality: string | null = null;

  /** Every ayah of the surah with its text and review state, as last loaded or saved. */
  readonly ayahs = signal<TimingAyah[]>([]);
  /** Sent back on save so a stale edit is refused instead of overwriting someone else's. */
  private revision = '';
  private readonly undoStack = new UndoStack<EditSnapshot>();

  /** Levels this track has timings for, coarsest first. */
  readonly levels = signal<TimingLevel[]>(['ayah']);
  /** The level the waveform edits. */
  readonly level = signal<TimingLevel>('ayah');
  /** Words as loaded or last saved, in recitation order; unit `i` is `words()[i - 1]`. */
  readonly words = signal<TimingWord[]>([]);
  private readonly wordMarkerList = signal<EditorMarker[]>([]);
  /** Sentences as loaded or last saved. */
  readonly loadedSentences = signal<TimingSentence[]>([]);
  /** Sentences as edited (split, merged, moved). */
  readonly sentences = signal<TimingSentence[]>([]);
  readonly canUndo = signal(false);
  readonly canRedo = signal(false);
  /** Set by the first move of a drag, so one drag is one undo step. */
  private dragRecorded = false;
  /**
   * Whether the handle being moved is a joint is decided when the gesture starts (pointer down,
   * or the first nudge of the selected handle). Re-reading it on every move would let a lone
   * edge brought within the joint distance suddenly drag its neighbour along.
   */
  private gesture: { id: string; partner: string | null } | null = null;
  /**
   * Ayahs approved while they had unsaved edits, with the times they were approved at. The save
   * resets an approved ayah whose times change, so these are approved again once it lands.
   */
  private readonly approvedUnsaved = new Map<string, string>();
  /**
   * The latest review asked for per ayah, until it settles. While it is pending the screen shows
   * its optimistic status; when it settles the ayah shows what the server confirmed.
   */
  private readonly reviewOwner = new Map<string, { ticket: number; status: ReviewStatus }>();
  private reviewTicket = 0;
  /**
   * Reviews, saves and reloads reach the server one at a time, in the order asked: each answer
   * is then newer than the one before, and none is sent against a baseline being replaced.
   */
  private serverQueue: Promise<unknown> = Promise.resolve();
  private serverQueueLength = 0;
  /** The stale revision a reload dialog is open for: one dialog per stale baseline. */
  private conflictDialogRevision: string | null = null;
  /** Each ayah's review state as the server last confirmed it: what a failed review returns to. */
  private readonly confirmedReview = new Map<
    string,
    Pick<TimingAyah, 'reviewStatus' | 'reviewedBy' | 'reviewedAt'>
  >();
  readonly dragBadge = signal<{ ms: number; unlinked: boolean } | null>(null);

  readonly selectedAyahKey = signal<string | null>(null);
  readonly reviewDrawerOpen = signal(false);
  readonly listFilter = signal<AyahListFilter>('all');
  readonly sensitivity = signal<Sensitivity>(
    readPref(PREF_KEYS.sensitivity, ['low', 'medium', 'high'], 'medium')
  );
  readonly follow = signal<boolean>(readPref(PREF_KEYS.follow, ['on', 'off'], 'on') === 'on');
  readonly waveformHeight = signal<number>(readHeightPref());
  /** Below this aligner confidence (percent) an ayah or word is hinted. */
  readonly confidenceThreshold = signal<ConfidenceThreshold>(
    Number(
      readPref(PREF_KEYS.confidence, CONFIDENCE_THRESHOLDS.map(String), '90')
    ) as ConfidenceThreshold
  );
  readonly rate = this.playback.rate;
  readonly looping = this.playback.looping;

  readonly canEdit = computed(() =>
    this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_UPLOAD_TIMING)
  );

  /**
   * Staff, or a member who may view the publisher's issue reports. Without it the editor loads and
   * shows no reports at all (the backend returns none either).
   */
  readonly canViewReports = computed(
    () =>
      this.adminAuth.isStaff() ||
      this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS)
  );

  /** Open issue reports on the surah, by ayah key (B39). */
  readonly reportsByAyah = signal<ReadonlyMap<string, readonly TrackIssue[]>>(new Map());
  /** Reports whose status change is in flight. */
  readonly reportBusy = signal<ReadonlySet<number>>(new Set());
  /** Staff, or a member who may update this publisher's recitations (the backend's rule too). */
  readonly canChangeReportStatus = computed(
    () =>
      this.adminAuth.isStaff() ||
      this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_UPDATE_RECITATION)
  );

  /**
   * `duration_ms` on the catalogue row is nullable, and a zero duration is not a harmless
   * default: every clamp collapses to 0, so one nudge would rewrite a marker to the start of
   * the track and a save would persist it. The decoded peaks and the media element both know
   * the real length, so they stand in when the row does not.
   */
  readonly durationMs = computed(
    () =>
      this.track()?.duration_ms ?? this.peaks()?.durationMs ?? this.playback.mediaDurationMs() ?? 0
  );

  /** Permission alone is not enough to move a marker — the track length must be known too. */
  /** Not while a save is in flight: its answer replaces every marker, so a move made now would vanish. */
  readonly canMoveMarkers = computed(
    () => this.canEdit() && this.durationMs() > 0 && !this.saving()
  );

  /** The markers of the level being edited; ayah markers stay in `markers`. */
  readonly activeMarkers = computed<EditorMarker[]>(() => {
    switch (this.level()) {
      case 'word':
        return this.wordMarkerList();
      case 'sentence':
        return sentenceMarkers(this.sentences(), this.loadedSentences());
      default:
        return this.markers();
    }
  });

  /**
   * Which neighbours may form a joint at the current level: words only within their ayah
   * (an ayah's last word and the next ayah's first are two handles, however close).
   */
  readonly joinRule = computed<JoinRule>(() => {
    if (this.level() !== 'word') return () => true;
    const words = this.words();
    return (endUnit) => words[endUnit - 1]?.ayahNumber === words[endUnit]?.ayahNumber;
  });

  /** Words with their edited times. */
  readonly liveWords = computed(() => wordsFromMarkers(this.words(), this.wordMarkerList()));

  readonly selectedMarker = computed(() => {
    const id = this.selectedId();
    return id ? (this.activeMarkers().find((m) => m.id === id) ?? null) : null;
  });

  readonly selectedDriftMs = computed(() => {
    const marker = this.selectedMarker();
    return marker ? markerDrift(marker) : 0;
  });

  readonly dirty = computed(
    () =>
      hasUnsavedChanges(this.markers()) ||
      hasUnsavedChanges(this.wordMarkerList()) ||
      sentencesChanged(this.sentences(), this.loadedSentences())
  );

  /** Boundary faults at the level being edited (the alert above the waveform). */
  readonly activeIssues = computed(() =>
    this.level() === 'ayah'
      ? this.issues()
      : validateMarkers(
          this.activeMarkers(),
          this.durationMs() > 0 ? this.durationMs() : Number.POSITIVE_INFINITY
        )
  );

  // An unknown duration has no upper bound to test against. Passing 0 would flag every marker
  // as out of range and bury the length and overlap faults that are still worth reporting.
  readonly issues = computed(() =>
    validateMarkers(
      this.markers(),
      this.durationMs() > 0 ? this.durationMs() : Number.POSITIVE_INFINITY
    )
  );

  /**
   * Each fault at the level being edited, spelled out for the list above the waveform: what is
   * wrong, where, and when. Words and sentences are named by their label.
   */
  readonly issueRows = computed(() => {
    const surah = this.track()?.surah_number ?? null;
    const level = this.level();
    const labels = new Map(
      this.activeMarkers().map((m) => [m.ayah, m.label ?? String(m.ayah)] as const)
    );
    return this.activeIssues().map((issue) => ({
      issue,
      ...describeIssue(issue, surah, level, (unit) => labels.get(unit) ?? String(unit)),
    }));
  });

  /** Jumps to the boundary an issue names and selects it, ready to drag or nudge. */
  goToIssue(issue: MarkerIssue): void {
    const marker = this.activeMarkers().find((m) => m.id === issue.markerId);
    if (marker) this.playFromMarker(marker);
  }

  /** Ayah rows for the list beside the transport, in recitation order. */
  readonly ayahRows = computed(() => groupByAyah(this.markers()));

  /** The canvas draws a joint as one handle: the closing edge of a joined pair is hidden. */
  readonly canvasMarkers = computed(() => {
    const markers = this.activeMarkers();
    const hidden = hiddenJointEnds(markers, this.joinRule());
    return markers.filter((m) => !hidden.has(m.id));
  });

  /** The ayahs with their edited (live) times, so hints follow the edits as they happen. */
  readonly liveAyahs = computed<TimingAyah[]>(() => {
    const byAyah = new Map(this.ayahRows().map((group) => [group.ayah, group]));
    return this.ayahs().map((ayah) => {
      const group = byAyah.get(ayah.number);
      return group?.start && group.end
        ? { ...ayah, startMs: group.start.ms, endMs: group.end.ms }
        : ayah;
    });
  });

  private readonly loudness = computed(() => {
    const peaks = this.peaks();
    return peaks ? loudnessProfile(peaks) : null;
  });

  readonly suspicions = computed(() =>
    detectSuspects(
      this.liveAyahs(),
      this.issues(),
      this.peaks(),
      this.durationMs() || null,
      this.loudness()
    )
  );

  /** Ayahs whose aligner confidence, or any of whose words', is under the threshold. */
  readonly lowConfidenceAyahs = computed(() => {
    const threshold = this.confidenceThreshold() / 100;
    const low = new Set<string>();
    for (const ayah of this.ayahs()) {
      if (ayah.confidence != null && ayah.confidence < threshold) low.add(ayah.ayahKey);
    }
    for (const word of this.words()) {
      if (word.confidence != null && word.confidence < threshold) low.add(word.ayahKey);
    }
    return low;
  });

  readonly reviewRows = computed<AyahReviewRow[]>(() => {
    const threshold = SENSITIVITY[this.sensitivity()];
    const suspicions = this.suspicions();
    const lowConfidence = this.lowConfidenceAyahs();
    const issues = this.reportsByAyah();
    return this.liveAyahs().map((ayah) => {
      const suspicion = suspicions.get(ayah.ayahKey);
      const low = lowConfidence.has(ayah.ayahKey) && ayah.startMs != null;
      const suspect = isSuspect(suspicion, threshold) || low;
      const reasons = isSuspect(suspicion, threshold)
        ? (suspicion?.findings ?? []).map((f) => ({ reason: f.reason, edge: f.edge }))
        : [];
      if (low) reasons.push({ reason: 'low-confidence', edge: null });
      return {
        ayah,
        severity: Math.max(suspicion?.severity ?? 0, low ? LOW_CONFIDENCE_SEVERITY : 0),
        reasons,
        suspect: suspect && ayah.reviewStatus !== 'approved',
        openIssues: issues.get(ayah.ayahKey)?.length ?? 0,
      };
    });
  });

  /** Ayahs with open issue reports, in recitation order: what the reports navigator walks. */
  readonly reportRows = computed(() =>
    this.reviewRows().filter((row) => (row.openIssues ?? 0) > 0)
  );

  readonly reportCount = computed(() =>
    this.reportRows().reduce((sum, row) => sum + (row.openIssues ?? 0), 0)
  );

  /** The panel ayah in words, by surah name, for the reports box. */
  readonly panelPlace = computed(() => {
    const number = this.panelRow()?.ayah.number;
    return number == null ? null : this.ayahPlace(number, this.isRtl());
  });

  /** The open reports on the ayah in the panel. */
  readonly panelReports = computed<readonly TrackIssue[]>(() => {
    const key = this.panelRow()?.ayah.ayahKey;
    return key ? (this.reportsByAyah().get(key) ?? []) : [];
  });

  /** Sentences that cover the panel ayah, as edited. */
  readonly panelSentences = computed(() => {
    const number = this.panelRow()?.ayah.number;
    return number == null
      ? []
      : this.sentences().filter((s) => s.startAyah <= number && number <= s.endAyah);
  });

  playSentence(sentence: TimingSentence): void {
    this.playback.playRange(sentence.startMs, sentence.endMs);
  }

  /** The panel ayah's words, with their live times. */
  readonly panelWords = computed(() => {
    const key = this.panelRow()?.ayah.ayahKey;
    return key ? this.liveWords().filter((w) => w.ayahKey === key) : [];
  });

  /**
   * Repeated stretches, in time order: runs of repeated words of one ayah, or (without word
   * timings) repeated sentences.
   */
  readonly repetitions = computed<RepetitionRow[]>(() => {
    const rows: RepetitionRow[] = [];
    const words = this.liveWords();
    if (words.length > 0) {
      for (const word of words) {
        if (!word.repetitionType) continue;
        const last = rows[rows.length - 1];
        if (
          last &&
          last.ayahKey === word.ayahKey &&
          last.type === word.repetitionType &&
          word.startMs - last.endMs < 1_000
        ) {
          last.text = `${last.text} ${word.text}`;
          last.endMs = word.endMs;
        } else {
          rows.push({
            ayahKey: word.ayahKey,
            text: word.text,
            type: word.repetitionType,
            startMs: word.startMs,
            endMs: word.endMs,
          });
        }
      }
    } else {
      for (const sentence of this.sentences()) {
        if (!sentence.repetitionType) continue;
        rows.push({
          ayahKey: this.keyOf(sentence.startAyah),
          text: sentence.text,
          type: sentence.repetitionType,
          startMs: sentence.startMs,
          endMs: sentence.endMs,
        });
      }
    }
    return rows.sort((a, b) => a.startMs - b.startMs);
  });

  /** Suspects still waiting for a look, in recitation order — what N / Shift+N walk through. */
  readonly suspectRows = computed(() => this.reviewRows().filter((row) => row.suspect));

  readonly timedCount = computed(() => this.ayahs().filter((a) => a.startMs != null).length);
  readonly reviewedCount = computed(
    () => this.ayahs().filter((a) => a.reviewStatus === 'approved').length
  );
  readonly reviewedPercent = computed(() =>
    this.timedCount() ? Math.round((this.reviewedCount() / this.timedCount()) * 100) : 0
  );
  readonly nonSuspectUnreviewed = computed(() =>
    this.reviewRows().filter((r) => r.ayah.reviewStatus === 'unreviewed' && !r.suspect)
  );
  /** Timed ayahs "approve all" would change: every one not approved yet, suspects and flags included. */
  readonly approveAllCount = computed(() => this.timedCount() - this.reviewedCount());

  /** The ayah under the playhead; a pause belongs to the ayah before it. */
  readonly playingAyahKey = computed(() => {
    const ms = this.playheadMs();
    let current: string | null = null;
    for (const ayah of this.liveAyahs()) {
      if (ayah.startMs == null) continue;
      if (ayah.startMs > ms) break;
      current = ayah.ayahKey;
    }
    return current;
  });

  /** The panel shows the selected ayah, or the one playing when nothing is selected. */
  readonly panelRow = computed(() => {
    const key = this.selectedAyahKey() ?? this.playingAyahKey();
    return this.reviewRows().find((row) => row.ayah.ayahKey === key) ?? null;
  });

  /** The ayah the reviewer picked (not merely the one playing). */
  readonly selectedRow = computed(() => {
    const key = this.selectedAyahKey();
    return key == null ? null : (this.reviewRows().find((row) => row.ayah.ayahKey === key) ?? null);
  });

  readonly regions = computed<AyahRegion[]>(() => {
    const level = this.level();
    if (level !== 'ayah') return this.unitRegions(level);
    const selected = this.selectedAyahKey();
    return this.reviewRows()
      .filter((row) => row.ayah.startMs != null && row.ayah.endMs != null)
      .map((row) => ({
        ayah: row.ayah.number,
        startMs: row.ayah.startMs!,
        endMs: row.ayah.endMs!,
        tint: regionTint(row),
        selected: row.ayah.ayahKey === selected,
        issues: row.openIssues ?? 0,
      }));
  });

  /** Sentence or word regions: repetitions purple, low-confidence words as hints. */
  private unitRegions(level: 'sentence' | 'word'): AyahRegion[] {
    const selectedUnit = this.selectedMarker()?.ayah ?? null;
    const threshold = this.confidenceThreshold() / 100;
    const units: {
      startMs: number;
      endMs: number;
      repetitionType: string;
      confidence: number | null;
    }[] = level === 'word' ? this.liveWords() : this.sentences();
    return units.map((unit, i) => ({
      ayah: i + 1,
      startMs: unit.startMs,
      endMs: unit.endMs,
      tint: unit.repetitionType
        ? 'repetition'
        : unit.confidence != null && unit.confidence < threshold
          ? 'suspect'
          : 'neutral',
      selected: selectedUnit === i + 1,
    }));
  }

  setConfidenceThreshold(threshold: number): void {
    if (!(CONFIDENCE_THRESHOLDS as readonly number[]).includes(threshold)) return;
    this.confidenceThreshold.set(threshold as ConfidenceThreshold);
    writePref(PREF_KEYS.confidence, String(threshold));
  }

  /** True when the upload carried any aligner confidence. */
  readonly hasConfidence = computed(
    () =>
      this.ayahs().some((a) => a.confidence != null) ||
      this.words().some((w) => w.confidence != null)
  );

  playWord(word: TimingWord): void {
    this.playback.playRange(word.startMs, word.endMs);
  }

  /** Next (1) or previous (-1) repetition from the playhead, wrapping around (R / Shift+R). */
  goToRepetition(direction: 1 | -1): void {
    const rows = this.repetitions();
    if (rows.length === 0) return;
    const at = this.playheadMs();
    const row =
      direction === 1
        ? (rows.find((r) => r.startMs > at + 1) ?? rows[0])
        : ([...rows].reverse().find((r) => r.startMs < at - 1) ?? rows[rows.length - 1]);
    this.openRepetition(row);
  }

  /** Seeks to a repetition and selects it (its unit at word or sentence level, else its ayah). */
  openRepetition(row: RepetitionRow): void {
    this.gesture = null;
    this.selectedAyahKey.set(row.ayahKey);
    const unit = unitAt(this.activeMarkers(), row.startMs + 1);
    this.selectedId.set(
      this.level() !== 'ayah' && unit != null
        ? `ayah-${unit}-start`
        : this.level() === 'ayah'
          ? `ayah-${Number(row.ayahKey.split(':')[1])}-start`
          : null
    );
    this.seekTo(row.startMs);
    this.view.update((view) => viewAround(view, this.durationMs(), row.startMs));
  }

  /** Edit / reset from the panel: the selected unit, or the panel's ayah at ayah level. */
  editPanelTimes(): void {
    this.openEditTimes(this.selectedUnit() ?? this.panelAyahUnit());
  }

  resetPanelTimes(): void {
    this.resetUnit(this.selectedUnit() ?? this.panelAyahUnit());
  }

  /** The panel ayah's own unit at ayah level, else its first sentence or word. */
  private panelAyahUnit(): number | null {
    const number = this.panelRow()?.ayah.number;
    return number == null ? null : this.firstUnitOfAyah(number);
  }

  /** The interface language as a signal, so a switch made while the editor is open applies. */
  private readonly uiLang = toSignal(this.translate.onLangChange.pipe(map((event) => event.lang)), {
    initialValue: this.translate.currentLang,
  });
  readonly isRtl = computed(() => this.uiLang() === 'ar');

  readonly backLink = computed(() =>
    this.recitationSlug ? ['/admin/recitations', this.recitationSlug] : ['/admin/recitations']
  );

  constructor() {
    // The element lives behind the loading branch, so it arrives after the first render.
    effect(() => this.playback.attach(this.audioRef()?.nativeElement ?? null));

    // Page scroll, as in a video editor: when playback or a seek takes the playhead off screen,
    // turn the page at the same zoom. Only the playhead is tracked, so a pan while paused stays.
    effect(() => {
      const ms = this.playheadMs();
      if (!this.follow()) return;
      untracked(() => this.view.update((view) => followPlayhead(view, this.durationMs(), ms)));
    });

    this.destroyRef.onDestroy(() => {
      this.playback.dispose();
      this.stopResize?.();
    });
  }

  ngOnInit(): void {
    const trackId = Number(this.route.snapshot.paramMap.get('trackId'));
    this.recitationSlug = this.route.snapshot.queryParamMap.get('recitation') ?? '';
    this.quality = this.route.snapshot.queryParamMap.get('quality');

    if (!Number.isFinite(trackId) || trackId <= 0 || !this.recitationSlug) {
      this.loadError.set(this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.ERRORS.MISSING_CONTEXT'));
      this.loading.set(false);
      return;
    }

    const show = this.route.snapshot.queryParamMap.get('show');
    if (
      show &&
      (LIST_FILTERS as readonly string[]).includes(show) &&
      (show !== 'issues' || this.canViewReports())
    ) {
      this.listFilter.set(show as AyahListFilter);
    }
    this.playback.setRate(
      Number(readPref(PREF_KEYS.rate, PLAYBACK_RATES.map(String), '1')) as PlaybackRate
    );

    void this.load(trackId);
  }

  private async load(trackId: number): Promise<void> {
    this.loading.set(true);

    try {
      // The track row carries the audio and waveform URLs; timings come from their own call.
      this.track.set(await this.fetchTrack(trackId));
    } catch (error) {
      this.loadError.set(this.errorMessage(error, 'ERRORS.TRACK_LOAD_FAILED'));
      return;
    } finally {
      this.loading.set(false);
    }

    this.view.set(clampView({ startMs: 0, endMs: this.durationMs() }, this.durationMs()));
    this.destroyRef.onDestroy(() => this.peaksAbort?.abort());

    void this.loadReports(trackId);
    await this.loadTimestamps();
    void this.loadPeaks();
  }

  /** Open reports are a side panel: failing to load them costs the markers, not the editor. */
  private async loadReports(trackId: number): Promise<void> {
    if (!this.canViewReports()) return;
    try {
      this.reportsByAyah.set(await firstValueFrom(this.timestamps.listIssues(trackId)));
    } catch (error) {
      this.message.error(this.errorMessage(error, 'REPORTS.LOAD_ERROR'));
    }
  }

  /**
   * Loads drawable peaks: the ones the backend precomputed when the track has them, otherwise
   * a decode of the audio in the tab. Failure is non-fatal by design — a missing cross-origin
   * header or an over-long track costs the trace, not the editing session.
   */
  private async loadPeaks(force = false): Promise<void> {
    const track = this.track();
    const url = track?.audio_url;
    if (!url) return;

    // Precomputed on the server: nothing is decoded here, so no length cap and no opt-in.
    const peaksUrl = track.waveform_peaks_url;
    if (peaksUrl) {
      const resolution = track.waveform_peaks_per_second ?? PEAKS_RESOLUTION_PER_SECOND;
      await this.fetchPeaks((signal) =>
        loadPrecomputedWaveformPeaks(peaksUrl, resolution, { signal })
      );
      return;
    }

    if (!force) {
      // With no length on the row the cap has nothing to test. The element's metadata usually
      // lands within a moment, so the decision waits for it instead of decoding blind.
      if (this.durationMs() <= 0) {
        if (this.playback.mediaSettled()) {
          this.requirePeaksOptIn('ADMIN.AUDIO.TIMESTAMPS.ERRORS.TRACK_LENGTH_UNKNOWN');
        } else {
          this.peaksAwaitingDuration = true;
        }
        return;
      }

      if (this.durationMs() > LARGE_TRACK_MS) {
        this.requirePeaksOptIn('ADMIN.AUDIO.TIMESTAMPS.ERRORS.TRACK_TOO_LONG');
        return;
      }
    }

    await this.fetchPeaks((signal) => loadWaveformPeaks(url, { signal }));
  }

  private async fetchPeaks(load: (signal: AbortSignal) => Promise<WaveformPeaks>): Promise<void> {
    this.peaksAwaitingDuration = false;
    this.peaksOptInRequired.set(false);
    this.peaksError.set(null);
    this.peaksAbort = new AbortController();
    this.peaksLoading.set(true);

    try {
      this.peaks.set(await load(this.peaksAbort.signal));
      this.peaksError.set(null);
      this.adoptDiscoveredDuration();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;

      this.peaks.set(null);
      this.peaksError.set(this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.ERRORS.WAVEFORM_FAILED'));
    } finally {
      this.peaksLoading.set(false);
    }
  }

  /** Opt-in past the length cap: the decode can take a while and a lot of memory on a long surah. */
  loadWaveformAnyway(): void {
    void this.loadPeaks(true);
  }

  private requirePeaksOptIn(messageKey: string): void {
    this.peaksOptInRequired.set(true);
    this.peaksError.set(this.translate.instant(messageKey));
  }

  /** Picks the deferred decode back up once the media element has said what it knows. */
  private resumeDeferredPeaks(): void {
    if (!this.peaksAwaitingDuration) return;

    this.peaksAwaitingDuration = false;
    void this.loadPeaks();
  }

  /**
   * The initial view was clamped against whatever duration was known when the track loaded.
   * With none on the row that was a 200 ms window over the entire track, so it is opened up
   * once a real duration arrives from the decode or from the element's metadata.
   */
  private adoptDiscoveredDuration(): void {
    if (this.track()?.duration_ms != null) return;

    this.resetZoom();
  }

  /** One request covers a whole recitation, so finding the track never needs to page. */
  private async fetchTrack(trackId: number): Promise<RecitationSurahTrackListItem> {
    const page = await firstValueFrom(
      this.recitations.recitationTracksList({
        recitation_slug: this.recitationSlug,
        asset_id: 0,
        page: 1,
        page_size: TRACK_LOOKUP_PAGE_SIZE,
        quality: this.quality ?? undefined,
      })
    );

    const found = page.results.find((row) => row.id === trackId);
    if (!found) throw new TrackNotFoundError();

    return found;
  }

  /**
   * Boundary data is loaded separately and failure is not fatal: an admin can still play the
   * track and see its metadata.
   */
  private loadTimestamps(reload = false): Promise<void> {
    return this.serialize(() => this.fetchTimestamps(reload));
  }

  private async fetchTimestamps(reload: boolean): Promise<void> {
    const track = this.track();
    if (!track) return;

    try {
      const loaded = await firstValueFrom(this.timestamps.loadTrackTimings(track.id));
      this.adoptTimings(loaded);
      this.undoStack.clear();
      this.syncUndoFlags();
      this.timestampsError.set(null);
    } catch (error) {
      // A reload that fails keeps the draft and its baseline: nothing replaced them.
      if (reload) {
        this.message.error(this.errorMessage(error, 'ERRORS.TIMESTAMPS_LOAD_FAILED'));
        return;
      }
      this.ayahs.set([]);
      this.markers.set([]);
      this.words.set([]);
      this.wordMarkerList.set([]);
      this.loadedSentences.set([]);
      this.sentences.set([]);
      this.timestampsError.set(this.errorMessage(error, 'ERRORS.TIMESTAMPS_LOAD_FAILED'));
    }
  }

  /** Takes a server answer as the new baseline: markers are rebuilt with fresh original values. */
  private adoptTimings(timings: TrackTimings): void {
    this.gesture = null;
    this.approvedUnsaved.clear();
    this.confirmedReview.clear();
    for (const a of timings.ayahs) {
      this.confirmedReview.set(a.ayahKey, {
        reviewStatus: a.reviewStatus,
        reviewedBy: a.reviewedBy,
        reviewedAt: a.reviewedAt,
      });
    }
    // Reviews asked for meanwhile are queued behind this answer: they keep showing until sent.
    this.ayahs.set(
      timings.ayahs.map((a) => {
        const pending = this.reviewOwner.get(a.ayahKey);
        return pending && a.startMs != null ? { ...a, reviewStatus: pending.status } : a;
      })
    );
    this.revision = timings.revision;
    this.markers.set(buildMarkers(toTrackTimestamps(this.track()?.id ?? 0, timings.ayahs)));
    const words = sortWords(timings.words ?? []);
    this.words.set(words);
    this.wordMarkerList.set(wordMarkers(words));
    const sentences = [...(timings.sentences ?? [])]
      .sort((a, b) => a.index - b.index)
      .map((sentence) => ({ ...sentence, origin: sentence.index }));
    this.loadedSentences.set(sentences);
    this.sentences.set(sentences);
    const levels = (['ayah', 'sentence', 'word'] as const).filter(
      (level) => level === 'ayah' || (level === 'word' ? words.length > 0 : sentences.length > 0)
    );
    this.levels.set(levels);
    if (!levels.includes(this.level())) this.level.set('ayah');
  }

  /** Switches the level the waveform edits; the selection does not carry over. */
  setLevel(level: TimingLevel): void {
    if (!this.levels().includes(level) || level === this.level()) return;
    this.gesture = null;
    this.level.set(level);
    this.selectedId.set(null);
  }

  /** Writes markers back to the level being edited. */
  private setActiveMarkers(next: EditorMarker[]): void {
    switch (this.level()) {
      case 'word':
        this.wordMarkerList.set(next);
        return;
      case 'sentence':
        this.sentences.set(sentencesFromMarkers(this.sentences(), next));
        return;
      default:
        this.markers.set(next);
    }
  }

  /** The ayah key a unit of the current level belongs to (its first ayah for a sentence). */
  ayahKeyOfUnit(unit: number): string | null {
    switch (this.level()) {
      case 'word':
        return this.words()[unit - 1]?.ayahKey ?? null;
      case 'sentence': {
        const sentence = this.sentences()[unit - 1];
        return sentence ? this.keyOf(sentence.startAyah) : null;
      }
      default:
        return this.keyOf(unit);
    }
  }

  // --- transport ---

  togglePlay(): void {
    this.playback.toggle();
  }

  onPlay(): void {
    this.playback.onPlay();
  }

  onPause(): void {
    this.playback.onPause();
  }

  onTimeUpdate(): void {
    this.playback.onTimeUpdate();
  }

  onLoadedMetadata(): void {
    this.playback.onLoadedMetadata();
    this.adoptDiscoveredDuration();
    this.resumeDeferredPeaks();
  }

  /** A source that never loads leaves no length to cap on, so the decode becomes an opt-in. */
  onMediaError(): void {
    this.playback.onMediaError();
    this.resumeDeferredPeaks();
  }

  seekTo(ms: number): void {
    this.playback.seekTo(ms, this.durationMs());
  }

  seekBy(deltaMs: number): void {
    this.playback.seekBy(deltaMs, this.durationMs());
  }

  setRate(rate: PlaybackRate): void {
    this.playback.setRate(rate);
    writePref(PREF_KEYS.rate, String(rate));
  }

  toggleFollow(): void {
    this.follow.update((on) => !on);
    writePref(PREF_KEYS.follow, this.follow() ? 'on' : 'off');
  }

  setWaveformHeight(height: number): void {
    this.waveformHeight.set(clampHeight(height));
    writePref(PREF_KEYS.height, String(this.waveformHeight()));
  }

  /** Drag on the waveform's bottom edge: the height follows the pointer until it is let go. */
  onResizeStart(event: PointerEvent): void {
    event.preventDefault?.();
    const startY = event.clientY;
    const startHeight = this.waveformHeight();
    this.stopResize?.();
    const move = (e: PointerEvent) =>
      this.waveformHeight.set(clampHeight(startHeight + e.clientY - startY));
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      this.stopResize = null;
      writePref(PREF_KEYS.height, String(this.waveformHeight()));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    this.stopResize = end;
  }

  /** Arrow keys on the resize handle: 20 px a press. */
  onResizeKey(event: KeyboardEvent): void {
    const step = event.key === 'ArrowUp' ? -20 : event.key === 'ArrowDown' ? 20 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    this.setWaveformHeight(this.waveformHeight() + step);
  }

  /** Ends a resize drag still in progress (the page went away mid-drag). */
  private stopResize: (() => void) | null = null;

  /** Brings the playhead to the middle of the view at the same zoom (C). */
  centerOnPlayhead(): void {
    this.view.update((view) => viewAround(view, this.durationMs(), this.playheadMs()));
  }

  /** Plays the selected (or playing) ayah from its start to its end. */
  playAyah(row: AyahReviewRow | null = this.panelRow(), loop = false): void {
    const { startMs, endMs } = row?.ayah ?? {};
    if (startMs == null || endMs == null) return;
    this.playback.playRange(startMs, endMs, { loop });
  }

  toggleLoop(): void {
    if (this.looping()) {
      this.playback.pause();
      return;
    }
    this.playAyah(this.panelRow(), true);
  }

  /** Plays around one edge of the panel's ayah, or around the selected handle. */
  playEdge(edge?: 'start' | 'end'): void {
    const ms =
      edge != null
        ? edge === 'start'
          ? this.panelRow()?.ayah.startMs
          : this.panelRow()?.ayah.endMs
        : this.selectedMarker()?.ms;
    if (ms == null) return;
    this.playback.playRange(
      Math.max(0, ms - PREROLL_MS),
      Math.min(this.durationMs(), ms + POSTROLL_MS)
    );
  }

  // --- markers ---

  /** Selects a handle; a joint's hidden closing edge selects the start drawn in its place. */
  selectMarker(markerId: string): void {
    this.gesture = null;
    markerId = drawnHandle(this.activeMarkers(), markerId, this.joinRule());
    this.selectedId.set(markerId);
    const unit = this.activeMarkers().find((m) => m.id === markerId)?.ayah;
    const key = unit != null ? this.ayahKeyOfUnit(unit) : null;
    if (key) this.selectedAyahKey.set(key);
  }

  /** A list row or a review card: select the ayah, its opening handle, and bring it into view. */
  selectAyah(row: AyahReviewRow, seek = true): void {
    this.gesture = null;
    this.selectedAyahKey.set(row.ayah.ayahKey);
    if (row.ayah.startMs == null) {
      // An untimed ayah has no handle; keys must not move the previous one.
      this.selectedId.set(null);
      return;
    }
    const unit = this.firstUnitOfAyah(row.ayah.number);
    this.selectedId.set(unit != null ? `ayah-${unit}-start` : null);
    if (seek) this.seekTo(row.ayah.startMs);
    this.view.update((view) => viewAround(view, this.durationMs(), row.ayah.startMs!));
  }

  /** The first unit of the current level inside ayah `number`. */
  private firstUnitOfAyah(number: number): number | null {
    switch (this.level()) {
      case 'word': {
        const i = this.words().findIndex((w) => w.ayahNumber === number);
        return i < 0 ? null : i + 1;
      }
      case 'sentence': {
        const i = this.sentences().findIndex((s) => s.startAyah <= number && number <= s.endAyah);
        return i < 0 ? null : i + 1;
      }
      default:
        return number;
    }
  }

  /** Selects a marker and moves the playhead to it, so the boundary can be heard immediately. */
  playFromMarker(marker: EditorMarker): void {
    this.selectMarker(marker.id);
    this.seekTo(marker.ms);
    this.view.update((view) => viewAround(view, this.durationMs(), marker.ms));
  }

  nudge(deltaMs: number): void {
    const id = this.selectedId();
    const current = this.selectedMarker();
    if (!id || !current || !this.canMoveMarkers()) return;

    const partner = this.gesturePartner(id);
    this.edit((markers) =>
      moveHandle(markers, id, current.ms + deltaMs, this.durationMs(), { unlink: false, partner })
    );
  }

  /** Moves the selected handle to wherever playback currently sits. */
  snapToPlayhead(): void {
    const id = this.selectedId();
    if (!id || !this.canMoveMarkers()) return;

    this.gesture = null;
    this.edit((markers) =>
      moveHandle(markers, id, this.playheadMs(), this.durationMs(), {
        unlink: false,
        partner: jointPartner(markers, id, this.joinRule()),
      })
    );
  }

  /** The handle nearest the playhead jumps to it — a tap-along fix that keeps the audio playing. */
  moveNearestToPlayhead(): void {
    if (!this.canMoveMarkers()) return;
    const id = nearestHandle(this.activeMarkers(), this.playheadMs(), this.joinRule());
    if (!id) return;
    this.selectMarker(id);
    this.gesture = null;
    this.edit((markers) =>
      moveHandle(markers, id, this.playheadMs(), this.durationMs(), {
        unlink: false,
        partner: jointPartner(markers, id, this.joinRule()),
      })
    );
  }

  /** The canvas proposes a position; the marker rules decide what is actually legal. */
  onMarkerDragged({ markerId, ms, unlink }: MarkerDragEvent): void {
    if (!this.canMoveMarkers()) return;

    if (!this.dragRecorded) {
      this.recordUndo();
      this.dragRecorded = true;
      this.gesture = null;
    }
    const partner = this.gesturePartner(markerId);
    this.setActiveMarkers(
      moveHandle(this.activeMarkers(), markerId, ms, this.durationMs(), { unlink, partner })
    );
    const moved = this.activeMarkers().find((m) => m.id === markerId);
    this.dragBadge.set(moved ? { ms: moved.ms, unlinked: unlink } : null);
  }

  onMarkerReleased(): void {
    this.dragRecorded = false;
    this.gesture = null;
    this.dragBadge.set(null);
  }

  // --- exact times, reset, gaps, context menu ---

  /** The "exact times" dialog: the unit being edited and the text in its two fields. */
  readonly editingTimes = signal<{
    unit: number;
    start: string;
    end: string;
    error: string | null;
  } | null>(null);

  /** Start and end of a unit at the current level, or null. */
  unitTimes(unit: number): { startMs: number; endMs: number } | null {
    const markers = this.activeMarkers();
    const start = markers.find((m) => m.id === `ayah-${unit}-start`);
    const end = markers.find((m) => m.id === `ayah-${unit}-end`);
    return start && end ? { startMs: start.ms, endMs: end.ms } : null;
  }

  /** Double-click on the waveform: edit the unit there. */
  onEditAt(ms: number): void {
    const unit = unitAt(this.activeMarkers(), ms);
    if (unit == null) return;
    this.selectMarker(`ayah-${unit}-start`);
    this.openEditTimes(unit);
  }

  openEditTimes(unit = this.selectedUnit()): void {
    if (unit == null || !this.canMoveMarkers()) return;
    const times = this.unitTimes(unit);
    if (!times) return;
    this.editingTimes.set({
      unit,
      start: formatTimestamp(times.startMs),
      end: formatTimestamp(times.endMs),
      error: null,
    });
  }

  typeEditTime(field: 'start' | 'end', value: string): void {
    this.editingTimes.update((editing) => (editing ? { ...editing, [field]: value } : editing));
  }

  /** OK in the dialog (or Enter in a field). */
  confirmEditTimes(): void {
    const editing = this.editingTimes();
    if (editing) this.applyEditTimes(editing.start, editing.end);
  }

  cancelEditTimes(): void {
    this.editingTimes.set(null);
  }

  /** Applies typed times as one undo step; false (with the reason shown) when refused. */
  applyEditTimes(startText: string, endText: string): boolean {
    const editing = this.editingTimes();
    if (!editing) return false;
    const startMs = parseTimestamp(startText);
    const endMs = parseTimestamp(endText);
    const fail = (key: string) => {
      this.editingTimes.set({
        ...editing,
        start: startText,
        end: endText,
        error: this.translate.instant(`ADMIN.AUDIO.TIMESTAMPS.EDIT_TIMES.${key}`),
      });
      return false;
    };
    if (startMs == null || endMs == null) return fail('NOT_A_TIME');
    if (startMs >= endMs) return fail('END_BEFORE_START');
    if (this.durationMs() > 0 && endMs > this.durationMs()) return fail('AFTER_TRACK');

    this.gesture = null;
    this.edit((markers) =>
      setUnitTimes(markers, editing.unit, startMs, endMs, this.durationMs(), this.joinRule())
    );
    this.editingTimes.set(null);
    const applied = this.unitTimes(editing.unit);
    if (applied && (applied.startMs !== startMs || applied.endMs !== endMs)) {
      this.message.info(
        this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.EDIT_TIMES.ADJUSTED', {
          start: formatTimestamp(applied.startMs),
          end: formatTimestamp(applied.endMs),
        })
      );
    }
    return true;
  }

  /** Puts one unit back to its loaded times (one undo step). */
  resetUnit(unit = this.selectedUnit()): void {
    if (unit == null || !this.canMoveMarkers()) return;
    if (this.level() === 'sentence') {
      const origin = this.sentences()[unit - 1]?.origin;
      const original =
        origin != null ? this.loadedSentences().find((x) => x.index === origin) : null;
      if (!original) {
        this.message.info(
          this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.LEVELS.RESET_AFTER_SPLIT')
        );
        return;
      }
      this.edit((markers) =>
        setUnitTimes(
          markers,
          unit,
          original.startMs,
          original.endMs,
          this.durationMs(),
          this.joinRule()
        )
      );
      return;
    }
    this.gesture = null;
    this.edit((markers) =>
      markers.map((m) =>
        m.ayah === unit && m.ms !== m.originalMs ? { ...m, ms: m.originalMs } : m
      )
    );
  }

  /** Closes every gap under 250 ms at the current level, after saying how many. */
  closeTinyGaps(): void {
    if (!this.canMoveMarkers()) return;
    const words = this.words();
    const mayMeet =
      this.level() === 'word'
        ? (unit: number) => words[unit - 1]?.ayahNumber === words[unit]?.ayahNumber
        : () => true;
    const result = closeGaps(this.activeMarkers(), GAP_CLOSE_MS, mayMeet);
    if (result.count === 0) {
      this.message.info(this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.GAPS.NONE'));
      return;
    }
    this.modal.confirm({
      nzTitle: this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.GAPS.TITLE', { count: result.count }),
      nzContent: this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.GAPS.CONTENT'),
      nzOkText: this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.GAPS.OK'),
      nzDirection: this.isRtl() ? 'rtl' : 'ltr',
      nzOnOk: () => {
        this.gesture = null;
        this.edit(() => result.markers);
      },
    });
  }

  /** Where the waveform was right-clicked, and the unit there (null in a pause). */
  readonly menuMs = signal(0);
  readonly menuUnit = signal<number | null>(null);
  private readonly unitMenu = viewChild<NzDropdownMenuComponent>('unitMenu');
  private readonly contextMenuService = inject(NzContextMenuService);

  onContextMenu({ ms, event }: { ms: number; event: MouseEvent }): void {
    this.menuMs.set(ms);
    const unit = unitAt(this.activeMarkers(), ms);
    this.menuUnit.set(unit);
    if (unit != null) this.selectMarker(`ayah-${unit}-start`);
    const menu = this.unitMenu();
    if (menu) this.contextMenuService.create(event, menu);
  }

  playUnit(unit: number | null, loop = false): void {
    const times = unit != null ? this.unitTimes(unit) : null;
    if (times) this.playback.playRange(times.startMs, times.endMs, { loop });
  }

  playFrom(ms: number): void {
    this.seekTo(ms);
    if (!this.isPlaying()) this.togglePlay();
  }

  /** Zooms so the unit fills most of the view. */
  zoomToUnit(unit: number | null): void {
    const times = unit != null ? this.unitTimes(unit) : null;
    if (!times) return;
    const pad = Math.max(300, (times.endMs - times.startMs) * 0.2);
    this.view.set(
      clampView({ startMs: times.startMs - pad, endMs: times.endMs + pad }, this.durationMs())
    );
  }

  /** The ayah number whose (live) times hold `ms`, or null in a pause. */
  private ayahAt(ms: number): number | null {
    const ayah = this.liveAyahs().find(
      (a) => a.startMs != null && a.endMs != null && ms >= a.startMs && ms <= a.endMs
    );
    return ayah?.number ?? null;
  }

  /** The unit (1-based) of the selected handle at the current level. */
  readonly selectedUnit = computed(() => this.selectedMarker()?.ayah ?? null);

  /** Splits the selected sentence (or the one under the playhead) at the playhead (S). */
  splitSentence(atMs = this.playheadMs()): void {
    if (this.level() !== 'sentence' || !this.canMoveMarkers()) return;
    // The sentence under the cut, not whatever was selected earlier.
    const unit = unitAt(this.activeMarkers(), atMs);
    const next =
      unit == null
        ? null
        : splitSentenceAt(this.sentences(), unit, atMs, this.liveWords(), (ms) => this.ayahAt(ms));
    if (unit == null || !next) {
      this.message.info(this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.LEVELS.SPLIT_OUTSIDE'));
      return;
    }
    this.editSentences(next);
    this.selectedId.set(`ayah-${unit + 1}-start`);
  }

  /** Merges the selected sentence with the next one (Shift+S). */
  mergeSentence(unit = this.selectedUnit()): void {
    if (this.level() !== 'sentence' || !this.canMoveMarkers() || unit == null) return;
    const next = mergeSentences(this.sentences(), unit);
    if (!next) {
      this.message.info(this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.LEVELS.MERGE_LAST'));
      return;
    }
    this.editSentences(next);
    this.selectedId.set(`ayah-${unit}-start`);
  }

  /** The joint partner of `id` as it was when the current gesture on it began. */
  private gesturePartner(id: string): string | null {
    if (this.gesture?.id !== id) {
      this.gesture = { id, partner: jointPartner(this.activeMarkers(), id, this.joinRule()) };
    }
    return this.gesture.partner;
  }

  // --- undo ---

  undo(): void {
    if (this.saving()) return;
    const previous = this.undoStack.undo(this.snapshot());
    if (previous) this.restore(previous);
  }

  redo(): void {
    if (this.saving()) return;
    const next = this.undoStack.redo(this.snapshot());
    if (next) this.restore(next);
  }

  /** One undoable edit: the state before it is recorded, then the change applied. */
  private edit(change: (markers: EditorMarker[]) => EditorMarker[]): void {
    const before = this.activeMarkers();
    const after = change(before);
    if (after.length === before.length && after.every((m, i) => m.ms === before[i]?.ms)) return;
    this.recordUndo();
    this.setActiveMarkers(after);
  }

  /** A change to the sentence list itself (split, merge) as one undo step. */
  private editSentences(next: TimingSentence[]): void {
    this.recordUndo();
    this.gesture = null;
    this.sentences.set(next);
  }

  private snapshot(): EditSnapshot {
    return {
      level: this.level(),
      ayah: this.markers(),
      word: this.wordMarkerList(),
      sentences: this.sentences(),
    };
  }

  private recordUndo(): void {
    this.undoStack.push(this.snapshot());
    this.syncUndoFlags();
  }

  /**
   * Puts a snapshot back. Ayah and word markers take back their times only, so what counts as
   * "changed" stays measured from the latest save; sentences come back whole (a split or merge
   * changed the list itself).
   */
  private restore(snapshot: EditSnapshot): void {
    this.gesture = null;
    this.markers.update((markers) => withTimesOf(markers, snapshot.ayah));
    this.wordMarkerList.update((markers) => withTimesOf(markers, snapshot.word));
    this.sentences.set([...snapshot.sentences]);
    if (snapshot.level !== this.level() && this.levels().includes(snapshot.level)) {
      this.level.set(snapshot.level);
      this.selectedId.set(null);
    }
    this.syncUndoFlags();
  }

  private syncUndoFlags(): void {
    this.canUndo.set(this.undoStack.canUndo);
    this.canRedo.set(this.undoStack.canRedo);
  }

  onViewChanged(view: WaveformView): void {
    this.view.set(clampView(view, this.durationMs()));
  }

  zoomBy(factor: number): void {
    this.view.update((view) => zoomView(view, this.durationMs(), factor, this.playheadMs()));
  }

  resetZoom(): void {
    this.view.set(clampView({ startMs: 0, endMs: this.durationMs() }, this.durationMs()));
  }

  goToPreviousMarker(): void {
    const marker = markerBefore(this.activeMarkers(), this.playheadMs());
    if (marker) this.playFromMarker(marker);
  }

  goToNextMarker(): void {
    const marker = markerAfter(this.activeMarkers(), this.playheadMs());
    if (marker) this.playFromMarker(marker);
  }

  selectNearestMarker(): void {
    const marker = nearestMarker(this.activeMarkers(), this.playheadMs());
    if (marker) this.selectMarker(marker.id);
  }

  // --- saving ---

  async save(): Promise<void> {
    const track = this.track();
    if (!track || !this.canEdit() || this.saving() || !this.dirty()) return;

    this.saving.set(true);
    try {
      // Waits for reviews asked for before it: their outcome decides which approvals to replay.
      // The replay goes out in the save's own turn, so a review asked for meanwhile comes after
      // it and has the last word.
      await this.serialize(async () => {
        const reapprove = await this.sendSave(track.id);
        if (reapprove.length > 0) await this.replayApproval(track.id, reapprove);
      });
    } finally {
      this.saving.set(false);
    }
  }

  /** Saves the draft; answers the ayahs whose approval the save reset and should be replayed. */
  private async sendSave(trackId: number): Promise<string[]> {
    try {
      const saved = await firstValueFrom(
        this.timestamps.saveTrackTimings(trackId, this.revision, this.changedRows(), {
          words: changedWordRows(this.words(), this.wordMarkerList()),
          sentences: sentencesChanged(this.sentences(), this.loadedSentences())
            ? sentenceRows(this.sentences())
            : null,
        })
      );
      // The answer is the stored state; it becomes the baseline. Undo history is kept, so an
      // edit can still be taken back (which makes the page dirty again).
      const selected = this.selectedId();
      const reapprove = saved.ayahs
        .filter(
          (a) =>
            a.reviewStatus !== 'approved' &&
            this.approvedUnsaved.get(a.ayahKey) === timesKey(a.startMs, a.endMs)
        )
        .map((a) => a.ayahKey);
      this.adoptTimings(saved);
      this.selectedId.set(selected);
      this.message.success(this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.MESSAGES.SAVE_OK'));
      return reapprove;
    } catch (error) {
      if (error instanceof TimingsConflictError) {
        this.confirmReloadAfterConflict();
      } else if (error instanceof TimingsInvalidError) {
        this.showRefusedAyahs(error);
      } else {
        this.message.error(this.errorMessage(error, 'MESSAGES.SAVE_ERROR'));
      }
      return [];
    }
  }

  /** Runs `task` after every server call queued before it (see `serverQueue`). */
  private serialize<T>(task: () => Promise<T>): Promise<T> {
    // An idle queue starts the call at once, so a lone request goes out synchronously.
    const run = this.serverQueueLength === 0 ? task() : this.serverQueue.then(task, task);
    this.serverQueueLength++;
    this.serverQueue = run.catch(() => undefined).finally(() => this.serverQueueLength--);
    return run;
  }

  /** Unsaved times of the edited ayahs, by key. */
  private unsavedTimes(): Map<string, string> {
    return new Map(this.changedRows().map((r) => [r.ayahKey, timesKey(r.startMs, r.endMs)]));
  }

  /** Every timed ayah's times as the waveform shows them now, by key. */
  private displayedTimes(): Map<string, string> {
    return new Map(
      groupByAyah(this.markers())
        .filter((g) => g.start && g.end)
        .map((g) => [this.keyOf(g.ayah), timesKey(g.start!.ms, g.end!.ms)])
    );
  }

  /** Only ayahs whose start or end moved are sent. */
  private changedRows() {
    return groupByAyah(this.markers())
      .filter(
        (g) =>
          g.start && g.end && (g.start.ms !== g.start.originalMs || g.end.ms !== g.end.originalMs)
      )
      .map((g) => ({ ayahKey: this.keyOf(g.ayah), startMs: g.start!.ms, endMs: g.end!.ms }));
  }

  /** Names each refused ayah and why, and selects the first so it can be fixed. */
  private showRefusedAyahs(error: TimingsInvalidError): void {
    const issues = [...error.issues].sort(
      (a, b) => Number(a.ayahKey.split(':')[1]) - Number(b.ayahKey.split(':')[1])
    );
    const list = issues
      .map((issue) => {
        const unit =
          issue.level === 'word' && issue.order != null
            ? `${issue.ayahKey} · ${issue.order}`
            : issue.level === 'sentence' && issue.index != null
              ? `#${issue.index}`
              : issue.ayahKey;
        const why = this.translate.instant(
          `ADMIN.AUDIO.TIMESTAMPS.INVALID.${issue.code.toUpperCase()}`
        );
        return `${unit} (${why})`;
      })
      .join(this.isRtl() ? '، ' : ', ');
    this.message.error(
      `${this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.MESSAGES.SAVE_INVALID')} ${list}`
    );
    const first = issues[0];
    const unit = first ? this.unitOfIssue(first) : null;
    if (unit) {
      this.setLevel(unit.level);
      this.selectMarker(`ayah-${unit.unit}-start`);
      const times = this.unitTimes(unit.unit);
      if (times) this.view.update((view) => viewAround(view, this.durationMs(), times.startMs));
      return;
    }
    const row = this.reviewRows().find((r) => r.ayah.ayahKey === first?.ayahKey);
    if (row) this.selectAyah(row);
  }

  /** The word or sentence a refused issue names, as a unit of its level. */
  private unitOfIssue(issue: TimingIssue): { level: TimingLevel; unit: number } | null {
    if (issue.level === 'word' && issue.order != null) {
      const i = this.words().findIndex(
        (w) => w.ayahKey === issue.ayahKey && w.order === issue.order
      );
      return i < 0 ? null : { level: 'word', unit: i + 1 };
    }
    if (issue.level === 'sentence' && issue.index != null) {
      return issue.index <= this.sentences().length
        ? { level: 'sentence', unit: issue.index }
        : null;
    }
    return null;
  }

  private confirmReloadAfterConflict(): void {
    if (this.conflictDialogRevision === this.revision) return;
    this.conflictDialogRevision = this.revision;
    const ref = this.modal.confirm({
      nzTitle: this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.CONFLICT.TITLE'),
      nzContent: this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.CONFLICT.CONTENT'),
      nzOkText: this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.CONFLICT.RELOAD'),
      nzOkDanger: true,
      nzCancelText: this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.CONFLICT.KEEP'),
      nzDirection: this.isRtl() ? 'rtl' : 'ltr',
      nzOnOk: () => this.loadTimestamps(true),
    });
    const closed = () => (this.conflictDialogRevision = null);
    if (ref?.afterClose) ref.afterClose.subscribe(closed);
    else closed();
  }

  discardChanges(): void {
    if (!this.dirty() || this.saving()) return;
    this.recordUndo();
    this.gesture = null;
    this.markers.update((markers) => markers.map((m) => ({ ...m, ms: m.originalMs })));
    this.wordMarkerList.update((markers) => markers.map((m) => ({ ...m, ms: m.originalMs })));
    this.sentences.set(this.loadedSentences());
  }

  // --- review ---

  setSensitivity(level: Sensitivity): void {
    this.sensitivity.set(level);
    writePref(PREF_KEYS.sensitivity, level);
  }

  setListFilter(filter: AyahListFilter): void {
    this.listFilter.set(filter);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { show: filter === 'all' ? null : filter },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  approve(row: AyahReviewRow | null = this.panelRow()): Promise<boolean> {
    return this.review(row ? [row.ayah.ayahKey] : [], 'approved');
  }

  /** Flags the ayah, or clears the flag when it is already flagged. */
  toggleFlag(row: AyahReviewRow | null = this.panelRow()): void {
    if (!row) return;
    void this.review(
      [row.ayah.ayahKey],
      row.ayah.reviewStatus === 'flagged' ? 'unreviewed' : 'flagged'
    );
  }

  /** Approve, then go to the next suspect still waiting (or the next unreviewed ayah). */
  async approveAndNext(): Promise<void> {
    const row = this.panelRow();
    if (!row) return;
    const number = row.ayah.number;
    if (!(await this.approve(row))) return;
    const next =
      this.firstAfter(this.suspectRows(), number) ??
      this.firstAfter(
        this.reviewRows().filter((r) => r.ayah.reviewStatus === 'unreviewed'),
        number
      );
    if (next) this.selectAyah(next);
  }

  /** Only once the waveform is in: before that no ayah has had its sound check. */
  approveNonSuspects(): void {
    if (!this.peaks()) return;
    const keys = this.nonSuspectUnreviewed().map((r) => r.ayah.ayahKey);
    if (keys.length === 0) return;
    this.modal.confirm({
      nzTitle: this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.REVIEW.APPROVE_NON_SUSPECTS_TITLE', {
        count: keys.length,
      }),
      nzContent: this.translate.instant(
        'ADMIN.AUDIO.TIMESTAMPS.REVIEW.APPROVE_NON_SUSPECTS_CONTENT'
      ),
      nzOkText: this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.REVIEW.APPROVE'),
      nzDirection: this.isRtl() ? 'rtl' : 'ltr',
      nzOnOk: async () => {
        for (let i = 0; i < keys.length; i += REVIEW_BATCH) {
          if (!(await this.review(keys.slice(i, i + REVIEW_BATCH), 'approved'))) break;
        }
      },
    });
  }

  /**
   * Approves every timed ayah of the track not approved yet, suspects and flagged ones included
   * (B38). Unlike approving the non-suspects, it needs no sound check: the reviewer decides.
   */
  approveAll(): void {
    const rows = this.reviewRows().filter(
      (r) => r.ayah.startMs != null && r.ayah.reviewStatus !== 'approved'
    );
    if (rows.length === 0 || !this.canEdit()) return;
    const keys = rows.map((r) => r.ayah.ayahKey);
    const flagged = rows.filter((r) => r.ayah.reviewStatus === 'flagged').length;
    const suspects = rows.filter((r) => r.suspect).length;
    this.modal.confirm({
      nzTitle: this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.REVIEW.APPROVE_ALL_TITLE', {
        ayahs: this.ayahCount(keys.length),
        surah: this.surahName(),
      }),
      nzContent: this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.REVIEW.APPROVE_ALL_CONTENT', {
        flagged,
        suspects,
      }),
      nzOkText: this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.REVIEW.APPROVE_ALL'),
      nzDirection: this.isRtl() ? 'rtl' : 'ltr',
      nzOnOk: async () => {
        for (let i = 0; i < keys.length; i += REVIEW_BATCH) {
          if (!(await this.review(keys.slice(i, i + REVIEW_BATCH), 'approved'))) break;
        }
      },
    });
  }

  /** The track's surah by name in the interface language; its number if unknown. */
  surahName(arabic = this.isRtl()): string {
    const number = this.track()?.surah_number ?? 0;
    const surah = SURAHS_METADATA[number - 1];
    if (surah?.id !== number) return String(number);
    return arabic ? surah.name_ar : surah.name_en;
  }

  /** "1 ayah" / "25 ayahs"; "آية واحدة" / "آيتين" / "٣ آيات" / "١١ آية" in Arabic. */
  ayahCount(count: number): string {
    const key = pluralKey('ADMIN.AUDIO.TIMESTAMPS.PLURAL.AYAHS', count, this.isRtl() ? 'ar' : 'en');
    return this.translate.instant(key, { count });
  }

  /** The reports capsule: how many open reports, on how many ayahs. */
  readonly reportCapsule = computed(() =>
    this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.REPORTS.CAPSULE', {
      count: this.reportCount(),
      ayahs: this.ayahCount(this.reportRows().length),
    })
  );

  /** "Al-Mulk, ayah 3" / "الملك، الآية ٣": how users read an ayah, not "67:3". */
  ayahPlace(ayah: number, arabic = this.isRtl()): string {
    return this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.REPORTS.PLACE', {
      surah: this.surahName(arabic),
      ayah: new Intl.NumberFormat(arabic ? 'ar-u-nu-arab' : 'en').format(ayah),
    });
  }

  /** Next (or previous) ayah with open reports from the selected one, wrapping around. */
  goToReport(direction: 1 | -1): void {
    const rows = this.reportRows();
    if (rows.length === 0) return;
    const from = this.panelRow()?.ayah.number ?? 0;
    const next =
      direction === 1
        ? (this.firstAfter(rows, from) ?? rows[0])
        : ([...rows].reverse().find((r) => r.ayah.number < from) ?? rows[rows.length - 1]);
    this.selectAyah(next);
  }

  /** Changes a report's status from the panel; a closed report leaves its ayah's list. */
  async setReportStatus({ issue, status }: TrackIssueStatusChange): Promise<void> {
    if (this.reportBusy().has(issue.id)) return;
    this.reportBusy.update((busy) => new Set(busy).add(issue.id));
    try {
      const saved = await firstValueFrom(this.reportsApi.patch(issue.id, { status }));
      const now = saved.status as TrackIssue['status'];
      const ayahKey = [...this.reportsByAyah()].find(([, list]) =>
        list.some((i) => i.id === issue.id)
      )?.[0];
      this.reportsByAyah.update((byAyah) => {
        const next = new Map(byAyah);
        for (const [key, list] of byAyah) {
          if (!list.some((i) => i.id === issue.id)) continue;
          const kept = OPEN_REPORT_STATUSES.has(now)
            ? list.map((i) => (i.id === issue.id ? { ...i, status: now } : i))
            : list.filter((i) => i.id !== issue.id);
          if (kept.length) next.set(key, kept);
          else next.delete(key);
        }
        return next;
      });
      this.message.success(
        this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.REPORTS.STATUS_SAVED', {
          status: this.translate.instant(`ADMIN.ISSUES.STATUS.${now.toUpperCase()}`),
          place: ayahKey ? this.ayahPlace(Number(ayahKey.split(':')[1])) : this.surahName(),
        })
      );
    } catch (error) {
      this.message.error(this.errorMessage(error, 'REPORTS.STATUS_ERROR'));
    } finally {
      this.reportBusy.update((busy) => {
        const next = new Set(busy);
        next.delete(issue.id);
        return next;
      });
    }
  }

  /** Next (or previous) suspect from the selected / playing ayah, wrapping around. */
  goToSuspect(direction: 1 | -1): void {
    const suspects = this.suspectRows();
    if (suspects.length === 0) return;
    const from = this.panelRow()?.ayah.number ?? 0;
    const next =
      direction === 1
        ? (this.firstAfter(suspects, from) ?? suspects[0])
        : ([...suspects].reverse().find((r) => r.ayah.number < from) ??
          suspects[suspects.length - 1]);
    this.selectAyah(next);
  }

  /** Optimistic: the list updates at once and rolls back if the server refuses. */
  private review(keys: string[], status: ReviewStatus): Promise<boolean> {
    // Only timed ayahs have a review state; the server refuses the rest.
    const timed = new Set(
      this.ayahs()
        .filter((a) => a.startMs != null)
        .map((a) => a.ayahKey)
    );
    keys = keys.filter((key) => timed.has(key));
    const track = this.track();
    if (!track || keys.length === 0 || !this.canEdit()) return Promise.resolve(false);

    const wanted = new Set(keys);
    // The times being approved are the ones on screen now, not after edits made meanwhile.
    const approvedTimes = this.unsavedTimes();
    const ticket = ++this.reviewTicket;
    for (const key of keys) this.reviewOwner.set(key, { ticket, status });
    this.ayahs.update((ayahs) =>
      ayahs.map((a) =>
        wanted.has(a.ayahKey) && a.startMs != null ? { ...a, reviewStatus: status } : a
      )
    );
    // An approval is of the times on screen now; one queued behind a reload that replaces them
    // is not sent.
    const seenTimes = status === 'approved' ? this.displayedTimes() : null;
    return this.serialize(() => {
      const stale = seenTimes
        ? keys.filter((k) => this.displayedTimes().get(k) !== seenTimes.get(k))
        : [];
      if (stale.length > 0) {
        this.settleUnsent(stale, ticket);
        this.message.warning(
          this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.MESSAGES.REVIEW_TIMES_CHANGED')
        );
        const sendable = keys.filter((k) => !stale.includes(k));
        if (sendable.length === 0) return Promise.resolve(false);
        return this.sendReview(track.id, sendable, status, ticket, approvedTimes);
      }
      return this.sendReview(track.id, keys, status, ticket, approvedTimes);
    });
  }

  /** Ayahs a review will not be sent for return to what the server last confirmed. */
  private settleUnsent(keys: string[], ticket: number): void {
    const back = new Set(keys.filter((key) => this.reviewOwner.get(key)?.ticket === ticket));
    for (const key of back) this.reviewOwner.delete(key);
    this.ayahs.update((ayahs) =>
      ayahs.map((a) =>
        back.has(a.ayahKey) ? { ...a, ...(this.confirmedReview.get(a.ayahKey) ?? {}) } : a
      )
    );
  }

  /**
   * Re-approves ayahs a save reset. An ayah with a review still queued keeps showing that one:
   * the replay only updates what the server confirmed, which is what that review falls back to.
   */
  private replayApproval(trackId: number, keys: string[]): Promise<boolean> {
    const ticket = ++this.reviewTicket;
    const claimed = new Set(keys.filter((key) => !this.reviewOwner.has(key)));
    for (const key of claimed) this.reviewOwner.set(key, { ticket, status: 'approved' });
    this.ayahs.update((ayahs) =>
      ayahs.map((a) => (claimed.has(a.ayahKey) ? { ...a, reviewStatus: 'approved' } : a))
    );
    return this.sendReview(trackId, keys, 'approved', ticket, new Map());
  }

  private async sendReview(
    trackId: number,
    keys: string[],
    status: ReviewStatus,
    ticket: number,
    approvedTimes: Map<string, string>
  ): Promise<boolean> {
    const owned = (key: string) => this.reviewOwner.get(key)?.ticket === ticket;
    try {
      const result = await firstValueFrom(
        this.timestamps.setReview(trackId, keys, status, this.revision)
      );
      const shown = new Map<string, ReviewUpdate>();
      for (const update of result.ayahs) {
        const key = update.ayahKey;
        // Answers arrive in the order the server applied them, so each is the latest confirmed.
        this.confirmedReview.set(key, {
          reviewStatus: update.reviewStatus,
          reviewedBy: update.reviewedBy,
          reviewedAt: update.reviewedAt,
        });
        // An approval of unsaved times is replayed by the save that resets it; any other
        // outcome ends that.
        const times = approvedTimes.get(key);
        if (update.reviewStatus === 'approved' && times) this.approvedUnsaved.set(key, times);
        else this.approvedUnsaved.delete(key);
        // Shown unless a newer review of the ayah is still queued (its answer comes later).
        if (owned(key) || !this.reviewOwner.has(key)) shown.set(key, update);
        if (owned(key)) this.reviewOwner.delete(key);
      }
      this.ayahs.update((ayahs) => ayahs.map((a) => ({ ...a, ...(shown.get(a.ayahKey) ?? {}) })));
      return true;
    } catch (error) {
      // Owned ayahs return to what the server last confirmed (not to an unconfirmed optimistic
      // state another queued review left on screen).
      const back = keys.filter(owned);
      for (const key of back) this.reviewOwner.delete(key);
      const restore = new Set(back);
      this.ayahs.update((ayahs) =>
        ayahs.map((a) =>
          restore.has(a.ayahKey) ? { ...a, ...(this.confirmedReview.get(a.ayahKey) ?? {}) } : a
        )
      );
      if (error instanceof TimingsConflictError) this.confirmReloadAfterConflict();
      else this.message.error(this.errorMessage(error, 'MESSAGES.REVIEW_ERROR'));
      return false;
    }
  }

  private firstAfter(rows: readonly AyahReviewRow[], number: number): AyahReviewRow | null {
    return rows.find((r) => r.ayah.number > number) ?? null;
  }

  private keyOf(ayahNumber: number): string {
    return `${this.track()?.surah_number ?? 0}:${ayahNumber}`;
  }

  canDeactivate(): Promise<boolean> | boolean {
    if (!this.dirty()) return true;

    return new Promise<boolean>((resolve) => {
      this.modal.confirm({
        nzTitle: this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.LEAVE.TITLE'),
        nzContent: this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.LEAVE.CONTENT'),
        nzOkText: this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.LEAVE.OK'),
        nzOkDanger: true,
        nzCancelText: this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.LEAVE.CANCEL'),
        nzDirection: this.isRtl() ? 'rtl' : 'ltr',
        nzOnOk: () => resolve(true),
        nzOnCancel: () => resolve(false),
      });
    });
  }

  goBack(): void {
    void this.router.navigate(this.backLink());
  }

  /** Closing or reloading the tab with unsaved edits asks first (the route guard covers in-app). */
  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty()) event.preventDefault();
  }

  // --- keyboard ---

  /**
   * Arrow keys map to earlier/later in time, never to visual direction: the admin panel runs
   * RTL in Arabic, and flipping them with the layout would invert their meaning mid-session.
   */
  private readonly keyBindings: Record<string, (event: KeyboardEvent) => void> = {
    ' ': () => this.togglePlay(),
    ArrowLeft: (e) => this.seekBy(e.shiftKey ? -SEEK_STEP_LARGE_MS : -SEEK_STEP_MS),
    ArrowRight: (e) => this.seekBy(e.shiftKey ? SEEK_STEP_LARGE_MS : SEEK_STEP_MS),
    ArrowUp: () => this.stepAyah(-1),
    ArrowDown: () => this.stepAyah(1),
    '[': () => this.goToPreviousMarker(),
    ']': () => this.goToNextMarker(),
    ',': () => this.nudge(-10),
    '.': () => this.nudge(10),
    '<': () => this.nudge(-100),
    '>': () => this.nudge(100),
    Enter: () => this.snapToPlayhead(),
    m: () => this.moveNearestToPlayhead(),
    p: () => this.playAyah(),
    l: () => this.toggleLoop(),
    b: () => this.playEdge(),
    n: () => this.goToSuspect(1),
    N: () => this.goToSuspect(-1),
    // Review keys need a picked ayah: following the playing one, a press just as an ayah ends
    // would review the next.
    a: () => this.withSelectedRow((row) => void this.approve(row)),
    A: () => this.withSelectedRow(() => void this.approveAndNext()),
    f: () => this.withSelectedRow((row) => this.toggleFlag(row)),
    s: () => this.splitSentence(),
    S: () => this.mergeSentence(),
    c: () => this.centerOnPlayhead(),
    r: () => this.goToRepetition(1),
    R: () => this.goToRepetition(-1),
    e: () => this.openEditTimes(),
    '?': () => this.shortcutsOpen.update((open) => !open),
    Escape: () => {
      if (this.looping()) this.playback.pause();
      this.selectedId.set(null);
      this.selectedAyahKey.set(null);
    },
  };

  readonly shortcutsOpen = signal(false);

  /** Rows of the "?" popover — the same bindings as `keyBindings`. */
  readonly shortcutRows: { keys: string; label: string }[] = [
    { keys: 'Space', label: 'PLAY_PAUSE' },
    { keys: '← / →', label: 'SEEK' },
    { keys: '↑ / ↓', label: 'AYAH' },
    { keys: '[ / ]', label: 'HANDLE' },
    { keys: ', . / < >', label: 'NUDGE' },
    { keys: 'Enter', label: 'SNAP' },
    { keys: 'M', label: 'MOVE_NEAREST' },
    { keys: 'P', label: 'PLAY_AYAH' },
    { keys: 'L', label: 'LOOP' },
    { keys: 'B', label: 'PLAY_BOUNDARY' },
    { keys: 'N / ⇧N', label: 'SUSPECT' },
    { keys: 'A / ⇧A', label: 'APPROVE' },
    { keys: 'F', label: 'FLAG' },
    { keys: 'S / ⇧S', label: 'SPLIT_MERGE' },
    { keys: 'E', label: 'EDIT_TIMES' },
    { keys: 'C', label: 'CENTER' },
    { keys: 'R / ⇧R', label: 'REPETITION' },
    { keys: '⌘Z / ⌘⇧Z', label: 'UNDO' },
    { keys: '⌘S', label: 'SAVE' },
    { keys: 'Esc', label: 'ESCAPE' },
  ];

  private withSelectedRow(action: (row: AyahReviewRow) => void): void {
    const row = this.selectedRow();
    if (row) action(row);
    else this.message.info(this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.REVIEW.SELECT_FIRST'));
  }

  /** ↑ / ↓: the previous / next ayah, selected and sought to. */
  private stepAyah(direction: 1 | -1): void {
    const rows = this.reviewRows().filter((r) => r.ayah.startMs != null);
    const current = this.panelRow()?.ayah.number ?? 0;
    const next =
      direction === 1
        ? rows.find((r) => r.ayah.number > current)
        : [...rows].reverse().find((r) => r.ayah.number < current);
    if (next) this.selectAyah(next);
  }

  /**
   * A button clicked with the mouse lets go of focus, so Space plays and pauses again instead of
   * pressing that button a second time (a list row would seek back to its ayah start). Keyboard
   * presses (`detail` 0) keep focus, so tabbing through the controls still works.
   */
  @HostListener('click', ['$event'])
  onClick(event: MouseEvent): void {
    if (event.detail === 0 || !(event.target instanceof HTMLElement)) return;
    const control = event.target.closest('button, [role="button"]');
    if (control instanceof HTMLElement && control === document.activeElement) control.blur();
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (this.loadError() || isTypingTarget(event.target)) return;
    // An open dialog owns the keyboard: ⌘S behind the conflict dialog would stack another.
    if (document.querySelector('.ant-modal-wrap')) return;
    // The review drawer closes itself on Esc; the selection behind it stays.
    if (event.key === 'Escape' && this.reviewDrawerOpen()) return;

    if (isSaveShortcut(event)) {
      event.preventDefault();
      void this.save();
      return;
    }

    const undo = undoShortcut(event);
    if (undo) {
      event.preventDefault();
      if (undo === 'undo') this.undo();
      else this.redo();
      return;
    }

    if (event.metaKey || event.ctrlKey || event.altKey) return;

    // Space and Enter belong to whatever holds focus. Claiming them globally would stop every
    // button on the page — nudge, zoom, save, each ayah bound — from responding to a keyboard,
    // since `preventDefault` here cancels the activation the browser would have performed.
    if (ACTIVATION_KEYS.has(event.key) && isActivationTarget(event.target)) return;

    // Shift+N / Shift+A mean "previous" / "and next"; the binding comes from the physical key and
    // Shift, so an Arabic layout or Caps Lock gives the same shortcuts.
    const binding = bindingKey(event);
    const handler = this.keyBindings[binding] ?? this.keyBindings[binding.toLowerCase()];
    if (!handler) return;

    // Escape keeps its default so it can still dismiss an open modal or dropdown.
    if (event.key !== 'Escape') event.preventDefault();
    if (event.repeat && NO_REPEAT_KEYS.has(binding)) return;
    handler(event);
  }

  // --- formatting ---

  // Template-facing aliases for the formatting utilities.
  readonly formatMs = formatTimestamp;
  readonly formatDrift = formatDrift;
  readonly formatNudge = formatNudgeStep;

  /** Track-not-found is ours; everything else goes through the shared API error resolver. */
  private errorMessage(error: unknown, fallbackKey: string): string {
    if (error instanceof TrackNotFoundError) {
      return this.translate.instant('ADMIN.AUDIO.TIMESTAMPS.ERRORS.TRACK_NOT_FOUND');
    }

    return resolveApiErrorMessage(
      error,
      { fallbackKey: `ADMIN.AUDIO.TIMESTAMPS.${fallbackKey}` },
      this.translate
    );
  }
}

/** The recitation loaded, but it has no track with this id. */
class TrackNotFoundError extends Error {}

function isSaveShortcut(event: KeyboardEvent): boolean {
  return (event.metaKey || event.ctrlKey) && bindingKey(event).toLowerCase() === 's';
}

/** Punctuation bindings by physical key: [unshifted, shifted] as on a US layout. */
const PUNCTUATION_BY_CODE: Record<string, readonly [string, string]> = {
  Comma: [',', '<'],
  Period: ['.', '>'],
  BracketLeft: ['[', '{'],
  BracketRight: [']', '}'],
  Slash: ['/', '?'],
};

/**
 * The key a press stands for in `keyBindings`. Letters and punctuation come from the physical
 * key (`event.code`), so an Arabic layout (where A types ش) and Caps Lock keep the shortcuts;
 * everything else (Space, arrows, Enter, Escape) and events without a code use `event.key`.
 */
function bindingKey(event: KeyboardEvent): string {
  const letter = /^Key([A-Z])$/.exec(event.code ?? '');
  if (letter) return event.shiftKey ? letter[1] : letter[1].toLowerCase();
  const punctuation = PUNCTUATION_BY_CODE[event.code ?? ''];
  if (punctuation) return punctuation[event.shiftKey ? 1 : 0];
  return event.key;
}

/** Controls the browser activates on Space or Enter without any help from us. */
function isActivationTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;

  return !!target.closest(
    'button, summary, a[href], [role="button"], [role="link"], [role="menuitem"], .ant-dropdown-menu-item'
  );
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;

  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  );
}

function undoShortcut(event: KeyboardEvent): 'undo' | 'redo' | null {
  if (!(event.metaKey || event.ctrlKey)) return null;
  const key = bindingKey(event).toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  if (key === 'y' && event.ctrlKey) return 'redo';
  return null;
}

function timesKey(startMs: number | null, endMs: number | null): string {
  return `${startMs}:${endMs}`;
}

/** `markers` with the times `from` holds for the same ids (unchanged when it is the same list). */
function withTimesOf(markers: EditorMarker[], from: readonly EditorMarker[]): EditorMarker[] {
  if (markers === from) return markers;
  const times = new Map(from.map((m) => [m.id, m.ms]));
  return markers.map((m) => {
    const ms = times.get(m.id);
    return ms == null || ms === m.ms ? m : { ...m, ms };
  });
}

function toTrackTimestamps(trackId: number, ayahs: readonly TimingAyah[]) {
  return {
    track_id: trackId,
    surah_number: 0,
    surah: null,
    ayahs: ayahs
      .filter((a) => a.startMs != null && a.endMs != null)
      .map((a) => ({ ayah: a.number, start_ms: a.startMs!, end_ms: a.endMs! })),
  };
}

function regionTint(row: AyahReviewRow): RegionTint {
  if (row.ayah.reviewStatus === 'flagged') return 'flagged';
  if (row.ayah.reviewStatus === 'approved') return 'approved';
  return row.suspect ? 'suspect' : 'neutral';
}

/**
 * Sets a unit's start and end (markers `ayah-{unit}-start/end`), moving whichever edge first
 * keeps the two apart, each through the usual rules (joints follow, neighbours fence).
 */
function setUnitTimes(
  markers: EditorMarker[],
  unit: number,
  startMs: number,
  endMs: number,
  durationMs: number,
  mayJoin: JoinRule
): EditorMarker[] {
  const startId = `ayah-${unit}-start`;
  const endId = `ayah-${unit}-end`;
  const currentEnd = markers.find((m) => m.id === endId)?.ms ?? endMs;
  const moveStart = (list: EditorMarker[]) =>
    moveHandle(list, startId, startMs, durationMs, {
      unlink: false,
      partner: jointPartner(list, startId, mayJoin),
    });
  const moveEnd = (list: EditorMarker[]) =>
    moveHandle(list, endId, endMs, durationMs, {
      unlink: false,
      partner: jointPartner(list, endId, mayJoin),
    });
  return startMs >= currentEnd ? moveStart(moveEnd(markers)) : moveEnd(moveStart(markers));
}

function clampHeight(height: number): number {
  return Math.round(Math.min(WAVEFORM_MAX_HEIGHT, Math.max(WAVEFORM_MIN_HEIGHT, height)));
}

/** The remembered waveform height, 240 px when none or not a number. */
function readHeightPref(): number {
  try {
    const value = Number(localStorage.getItem(PREF_KEYS.height));
    return Number.isFinite(value) && value > 0 ? clampHeight(value) : 240;
  } catch {
    return 240;
  }
}

/** A stored preference, or the fallback when storage is unavailable or holds something else. */
function readPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value != null && (allowed as readonly string[]).includes(value)
      ? (value as T)
      : fallback;
  } catch {
    return fallback;
  }
}

function writePref(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode or blocked storage: the preference simply is not remembered.
  }
}

/** Translation keys and params that say what an issue is and which boundary it is on. */
function describeIssue(
  issue: MarkerIssue,
  surah: number | null,
  level: TimingLevel,
  labelOf: (unit: number) => string
): {
  whereKey: string;
  whereParams: Record<string, unknown>;
  whatKey: string;
  whatParams: Record<string, unknown>;
} {
  const prefix = 'ADMIN.AUDIO.TIMESTAMPS.ISSUE.';
  const surahLabel = surah ?? '?';
  const whereKey =
    issue.ayah == null
      ? issue.markerId === 'surah-start'
        ? 'WHERE_SURAH_START'
        : 'WHERE_SURAH_END'
      : level === 'word'
        ? 'WHERE_WORD'
        : level === 'sentence'
          ? 'WHERE_SENTENCE'
          : 'WHERE_AYAH';
  const whatKeys: Record<MarkerIssue['reason'], string> = {
    'out-of-range': issue.ms < 0 ? 'BEFORE_START' : 'PAST_END',
    'end-before-start': 'END_BEFORE_START',
    'zero-length': 'ZERO_LENGTH',
    overlap: level === 'ayah' ? 'OVERLAP' : 'OVERLAP_UNIT',
  };

  return {
    whereKey: prefix + whereKey,
    whereParams:
      level === 'ayah' || issue.ayah == null
        ? { surah: surahLabel, ayah: issue.ayah }
        : { surah: surahLabel, ayah: issue.ayah, label: labelOf(issue.ayah) },
    whatKey: prefix + whatKeys[issue.reason],
    whatParams: {
      at: formatTimestamp(issue.ms),
      other: formatTimestamp(issue.otherMs),
      surah: surahLabel,
      previous: level === 'ayah' ? issue.previousAyah : labelOf(issue.previousAyah ?? 0),
    },
  };
}
