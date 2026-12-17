import { Component, inject, input, signal } from '@angular/core';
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
 * A timed surah can show its text with what is recited highlighted ("Follow along", A14), one surah at a time.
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

  /** The surah whose text is shown, if any. */
  readonly followedSurah = signal<number | null>(null);
  /** Position of the followed surah's audio, in milliseconds. */
  readonly positionMs = signal(0);

  toggleFollow(track: PreviewTrack): void {
    const open = this.followedSurah() === track.surah_number;
    this.followedSurah.set(open ? null : track.surah_number);
    this.positionMs.set(0);
  }

  onTimeUpdate(track: PreviewTrack, audio: HTMLAudioElement): void {
    if (this.followedSurah() === track.surah_number) {
      this.positionMs.set(Math.round(audio.currentTime * 1000));
    }
  }

  /**
   * Plays `audio` from `ms`. The player loads nothing until played (`preload="none"`), and a
   * position set before the file's metadata is known is dropped, so wait for it first.
   */
  seekTo(audio: HTMLAudioElement, ms: number): void {
    this.positionMs.set(ms);
    const play = () => {
      audio.currentTime = ms / 1000;
      void audio.play().catch(() => undefined);
    };
    if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
      play();
      return;
    }
    audio.addEventListener('loadedmetadata', play, { once: true });
    audio.preload = 'metadata';
    audio.load();
  }

  surahName(track: PreviewTrack): string {
    return this.uiLang() === 'ar' ? track.surah_name : track.surah_name_en;
  }
}
