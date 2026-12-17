import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { environment } from '../../../../../environments/environment';
import type { RecitationPreview } from '../../models/assets.model';
import { AssetRecitationPreviewComponent } from './asset-recitation-preview.component';

const PREVIEW: RecitationPreview = {
  tracks: [
    {
      surah_number: 1,
      surah_name: 'الفاتحة',
      surah_name_en: 'Al-Fatihah',
      audio_url: 'https://storage.example.com/media/001.mp3',
      duration_ms: 1000,
      timing_levels: ['ayah', 'word'],
    },
    {
      surah_number: 2,
      surah_name: 'البقرة',
      surah_name_en: 'Al-Baqarah',
      audio_url: 'https://storage.example.com/media/002.mp3',
      duration_ms: 2000,
      timing_levels: [],
    },
  ],
};

describe('AssetRecitationPreviewComponent', () => {
  let httpMock: HttpTestingController;
  const url = `${environment.API_BASE_URL}/assets/9/recitation-preview/`;

  function render() {
    const fixture = TestBed.createComponent(AssetRecitationPreviewComponent);
    fixture.componentRef.setInput('assetId', 9);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AssetRecitationPreviewComponent, TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('shows a player per sample track', () => {
    // Arrange
    const fixture = render();

    // Act
    httpMock.expectOne(url).flush(PREVIEW);
    fixture.detectChanges();

    // Assert
    const element = fixture.nativeElement as HTMLElement;
    const audios = element.querySelectorAll('audio');
    expect(audios.length).toBe(2);
    expect(audios[0].getAttribute('src')).toBe(PREVIEW.tracks[0].audio_url);
    expect(audios[0].getAttribute('preload')).toBe('none');
    expect(element.textContent).toContain('Al-Fatihah');
  });

  it('hides itself when the recitation has no tracks to preview', () => {
    // Arrange
    const fixture = render();

    // Act
    httpMock
      .expectOne(url)
      .flush(
        { error_name: 'recitation_preview_unavailable' },
        { status: 404, statusText: 'Not Found' }
      );
    fixture.detectChanges();

    // Assert
    expect((fixture.nativeElement as HTMLElement).querySelector('section')).toBeNull();
  });

  it('offers "Follow along" only on timed surahs and opens the text of the one clicked', () => {
    // Arrange
    const fixture = render();
    httpMock.expectOne(url).flush(PREVIEW);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const buttons = element.querySelectorAll<HTMLButtonElement>('.recitation-preview__follow');

    // Act
    buttons[0].click();
    fixture.detectChanges();

    // Assert
    expect(buttons.length).toBe(1);
    expect(buttons[0].getAttribute('aria-expanded')).toBe('true');
    httpMock
      .expectOne(
        (req) =>
          req.url === `${environment.API_BASE_URL}/assets/9/recitation-preview/surahs/1/timings/`
      )
      .flush({ surah_number: 1, level: 'word', levels: ['ayah', 'word'], entries: [], ayahs: [] });
    expect(element.querySelector('app-recitation-follow-along')).not.toBeNull();
  });

  it('waits for the audio to load before jumping when it has not been played yet', () => {
    // Arrange: nothing loaded (preload="none")
    const fixture = render();
    httpMock.expectOne(url).flush(PREVIEW);
    fixture.detectChanges();
    const audio = (fixture.nativeElement as HTMLElement).querySelector('audio')!;
    spyOn(audio, 'load');
    spyOn(audio, 'play').and.returnValue(Promise.resolve());

    // Act
    fixture.componentInstance.seekTo(audio, 2500);
    const playedBeforeLoad = (audio.play as jasmine.Spy).calls.count();
    audio.dispatchEvent(new Event('loadedmetadata'));

    // Assert
    expect(audio.load).toHaveBeenCalled();
    expect(playedBeforeLoad).toBe(0);
    expect(audio.play).toHaveBeenCalled();
    expect(fixture.componentInstance.positionMs()).toBe(2500);
  });

  it('jumps at once when the audio is already loaded', () => {
    // Arrange
    const fixture = render();
    httpMock.expectOne(url).flush(PREVIEW);
    fixture.detectChanges();
    const audio = (fixture.nativeElement as HTMLElement).querySelector('audio')!;
    Object.defineProperty(audio, 'readyState', { get: () => HTMLMediaElement.HAVE_METADATA });
    spyOn(audio, 'load');
    spyOn(audio, 'play').and.returnValue(Promise.resolve());

    // Act
    fixture.componentInstance.seekTo(audio, 2500);

    // Assert
    expect(audio.load).not.toHaveBeenCalled();
    expect(audio.play).toHaveBeenCalled();
  });
});
