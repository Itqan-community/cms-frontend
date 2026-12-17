import {
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  viewChildren,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NgIcon } from '@ng-icons/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { catchError, map, of, switchMap } from 'rxjs';
import type { RecitationPreview } from '../../models/assets.model';
import { AssetsService } from '../../services/assets.service';
import { RecitationFollowAlongComponent } from '../recitation-follow-along/recitation-follow-along.component';

type PreviewTrack = RecitationPreview['tracks'][number];

/**
 * "Listen" sample for a recitation: its first surahs with an audio player each.
 * Only one plays at a time (app-wide, see `playOneMediaAtATime`). Hidden while loading and when the recitation has none.
 * The text of a timed surah is always shown below, mushaf style, with what is recited highlighted
 * ("Follow along", A14): the first timed surah, or the one last played or picked.
 */
@Component({
  selector: 'app-asset-recitation-preview',
  standalone: true,
  imports: [NgIcon, RecitationFollowAlongComponent, TranslateModule],
  templateUrl: './asset-recitation-preview.component.html',
  styleUrl: './asset-recitation-preview.component.less',
})
export class AssetRecitationPreviewComponent {
  readonly assetId = input.required<number>();

  private readonly assetsService = inject(AssetsService);
  private readonly translate = inject(TranslateService);
  /** The interface language, as a signal so the surah names follow it. */
  private readonly uiLang = toSignal(this.translate.onLangChange.pipe(map((event) => event.lang)), {
    initialValue: this.translate.currentLang,
  });

  readonly preview = toSignal(
    toObservable(this.assetId).pipe(
      switchMap((id) =>
        this.assetsService.getRecitationPreview(id).pipe(catchError(() => of(null)))
      )
    ),
    { initialValue: null }
  );

  /** The surah whose text is shown: the first timed one, until another is played or picked. */
  readonly shownSurah = linkedSignal<PreviewTrack | null>(
    () => this.preview()?.tracks.find((track) => track.timing_levels.length) ?? null
  );
  /** Position of the shown surah's audio, in milliseconds. */
  readonly positionMs = signal(0);

  private readonly audios = viewChildren<ElementRef<HTMLAudioElement>>('audio');
  /** A seek waiting for its audio's metadata (see `seekTo`). */
  private pendingSeek: { audio: HTMLAudioElement; play: () => void } | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancelPendingSeek());
  }

  /** Shows `track`'s text, following its audio from where it is. */
  show(track: PreviewTrack, audio: HTMLAudioElement): void {
    // Another player started or was picked: a seek still waiting on an earlier one is dropped,
    // so it can't take playback back.
    this.cancelPendingSeek(audio);
    if (!track.timing_levels.length) return;
    if (this.shownSurah()?.surah_number !== track.surah_number) this.shownSurah.set(track);
    this.positionMs.set(Math.round(audio.currentTime * 1000));
  }

  onTimeUpdate(track: PreviewTrack, audio: HTMLAudioElement): void {
    if (this.shownSurah()?.surah_number === track.surah_number) {
      this.positionMs.set(Math.round(audio.currentTime * 1000));
    }
  }

  /** Plays the shown surah from `ms` (a word or ayah was clicked). */
  seekShown(ms: number): void {
    const tracks = this.preview()?.tracks ?? [];
    const index = tracks.findIndex((t) => t.surah_number === this.shownSurah()?.surah_number);
    const audio = this.audios()[index]?.nativeElement;
    if (audio) this.seekTo(audio, ms);
  }

  /**
   * Plays `audio` from `ms`. The player loads nothing until played (`preload="none"`), and a
   * position set before the file's metadata is known is dropped, so wait for it first.
   */
  seekTo(audio: HTMLAudioElement, ms: number): void {
    this.cancelPendingSeek();
    this.positionMs.set(ms);
    const play = () => {
      this.pendingSeek = null;
      audio.currentTime = ms / 1000;
      void audio.play().catch(() => undefined);
    };
    if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
      play();
      return;
    }
    this.pendingSeek = { audio, play };
    audio.addEventListener('loadedmetadata', play, { once: true });
    audio.preload = 'metadata';
    audio.load();
  }

  /** Drops the seek waiting for metadata, unless it is `audio`'s. */
  private cancelPendingSeek(audio?: HTMLAudioElement): void {
    const pending = this.pendingSeek;
    if (!pending || pending.audio === audio) return;
    pending.audio.removeEventListener('loadedmetadata', pending.play);
    this.pendingSeek = null;
  }

  surahName(track: PreviewTrack): string {
    return this.uiLang() === 'ar' ? track.surah_name : track.surah_name_en;
  }
}
