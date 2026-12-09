import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { EditorMarker } from '../../models/audio-timestamps.models';
import { ThemeService } from '../../../../../core/services/theme.service';
import {
  markerAtX,
  panByPixels,
  xToMs,
  zoomView,
  type WaveformView,
} from '../../utils/waveform-geometry.util';
import type { WaveformPeaks } from '../../utils/waveform-peaks.util';
import {
  WaveformRenderer,
  type AyahRegion,
  type WaveformScene,
  type WaveformTheme,
} from './waveform-renderer';

/**
 * Presentational waveform. Draws peaks, boundary markers and the playhead, and reports what
 * the pointer is doing — nothing else.
 *
 * It deliberately knows no rules: a drag emits the millisecond the pointer is over, and the
 * parent decides whether that move is legal. Clamping a marker against its neighbours is a
 * decision about ayah boundaries, which is not this component's business.
 */

/** A drag in progress, reported to the parent on every move. */
export interface MarkerDragEvent {
  markerId: string;
  ms: number;
  /** Shift held: move only this edge, splitting a joint. */
  unlink: boolean;
}

/** CSS custom properties the theme is read from, so light and dark come for free. */
const THEME_PROPERTIES: Record<keyof WaveformTheme, string> = {
  background: '--admin-surface-100',
  baseline: '--admin-border-300',
  trace: '--color-primary-400',
  marker: '--color-primary-800',
  markerSelected: '--color-action-edit',
  surahBound: '--color-secondary-500',
  label: '--admin-surface-white',
  selectedLabel: '--admin-text-900',
  labelBackground: '--admin-surface-white',
  playhead: '--color-action-delete',
  pauseBand: '--color-secondary-400',
  approved: '--timing-approved',
  suspect: '--timing-suspect',
  flagged: '--timing-flagged',
  played: '--timing-played',
  repetition: '--timing-repetition',
  issue: '--color-warning-600',
};

const ZOOM_IN_FACTOR = 0.85;
const ZOOM_OUT_FACTOR = 1 / ZOOM_IN_FACTOR;
/** Pixels per wheel "line" for mice that report lines rather than pixels (Firefox). */
const WHEEL_LINE_PX = 16;
const MIDDLE_BUTTON = 1;

/**
 * What a pressed pointer is doing: dragging a marker, scrubbing the playhead, or panning the
 * view (Alt/Option + drag or the middle button, like a video editor's hand tool).
 */
type Gesture =
  | { kind: 'marker'; markerId: string }
  | { kind: 'scrub' }
  | { kind: 'pan'; startX: number; startView: WaveformView };

@Component({
  selector: 'app-waveform-canvas',
  standalone: true,
  template: `<canvas
    #canvas
    class="waveform-canvas__surface"
    role="img"
    [attr.aria-label]="ariaLabel()"
  ></canvas>`,
  styleUrl: './waveform-canvas.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'waveform-canvas',
    '(pointerdown)': 'onPointerDown($event)',
    '(pointermove)': 'onPointerMove($event)',
    '(pointerup)': 'onPointerUp($event)',
    '(pointercancel)': 'onPointerUp($event)',
    '(wheel)': 'onWheel($event)',
    '(dblclick)': 'onDblClick($event)',
    '(contextmenu)': 'onContextMenu($event)',
    '[class.waveform-canvas--panning]': 'panning()',
  },
})
export class WaveformCanvasComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly appTheme = inject(ThemeService);

  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  readonly peaks = input<WaveformPeaks | null>(null);
  readonly markers = input<readonly EditorMarker[]>([]);
  readonly selectedId = input<string | null>(null);
  readonly playheadMs = input(0);
  readonly durationMs = input(0);
  readonly view = input.required<WaveformView>();
  readonly editable = input(true);
  readonly ariaLabel = input('Waveform');
  readonly regions = input<readonly AyahRegion[]>([]);
  readonly dragBadge = input<{ ms: number; unlinked: boolean } | null>(null);
  readonly ruler = input(false);

  /** The pointer asked to move playback to this timestamp. */
  readonly seek = output<number>();
  readonly markerGrabbed = output<string>();
  readonly markerDragged = output<MarkerDragEvent>();
  readonly markerReleased = output<void>();
  readonly viewChanged = output<WaveformView>();
  /** Double-click: edit the times of whatever unit sits at this timestamp. */
  readonly editAt = output<number>();
  /** Right-click: the editor opens its menu for this timestamp. */
  readonly contextMenu = output<{ ms: number; event: MouseEvent }>();

  /** True while a hand-tool pan is in progress (grabbing cursor). */
  readonly panning = signal(false);

  private renderer: WaveformRenderer | null = null;
  private gesture: Gesture | null = null;
  private pendingFrame: number | null = null;

  constructor() {
    afterNextRender(() => this.initialise());

    // Signal inputs are read here, so any change to them repaints without manual plumbing.
    // Several inputs change together during a drag or playback; one paint per frame is enough.
    effect(() => {
      this.scene();
      untracked(() => this.scheduleDraw());
    });
    this.destroyRef.onDestroy(() => {
      if (this.pendingFrame != null) cancelAnimationFrame(this.pendingFrame);
    });

    // The palette comes from CSS tokens, so re-read it when the light/dark theme switches.
    effect(() => {
      this.appTheme.theme();
      if (!this.renderer) return;
      this.renderer.setTheme(this.readTheme());
      untracked(() => this.redraw());
    });
  }

  private initialise(): void {
    const canvas = this.canvasRef().nativeElement;
    const context = canvas.getContext('2d');
    if (!context) return;

    this.renderer = new WaveformRenderer(context, this.readTheme());
    this.observeSize();
  }

  /**
   * Redraws on element resize rather than on window resize: the editor's panel can change
   * width without the window doing so.
   */
  private observeSize(): void {
    const element = this.host.nativeElement;
    const observer = new ResizeObserver(() => this.applySize());

    observer.observe(element);
    this.destroyRef.onDestroy(() => observer.disconnect());

    this.applySize();
  }

  private applySize(): void {
    const { width, height } = this.host.nativeElement.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;

    this.renderer?.setTheme(this.readTheme());
    this.renderer?.resize(width, height, window.devicePixelRatio || 1);
    this.redraw();
  }

  private scene(): WaveformScene {
    return {
      peaks: this.peaks(),
      markers: this.markers(),
      selectedId: this.selectedId(),
      playheadMs: this.playheadMs(),
      view: this.view(),
      regions: this.regions(),
      dragBadge: this.dragBadge(),
      ruler: this.ruler(),
    };
  }

  private scheduleDraw(): void {
    if (!this.renderer || this.pendingFrame != null) return;
    this.pendingFrame = requestAnimationFrame(() => {
      this.pendingFrame = null;
      this.redraw();
    });
  }

  private redraw(): void {
    this.renderer?.draw(this.scene());
  }

  /** Resolves theme tokens from CSS, so the canvas follows the app's light/dark palette. */
  private readTheme(): WaveformTheme {
    const styles = getComputedStyle(this.host.nativeElement);
    const entries = Object.entries(THEME_PROPERTIES).map(([key, property]) => [
      key,
      styles.getPropertyValue(property).trim() || '#888',
    ]);

    return Object.fromEntries(entries) as WaveformTheme;
  }

  // --- pointer ---

  onPointerDown(event: PointerEvent): void {
    const x = this.offsetX(event);

    if (event.button === MIDDLE_BUTTON || (event.button === 0 && event.altKey)) {
      event.preventDefault(); // no browser autoscroll on the middle button
      if (this.startGesture(event, { kind: 'pan', startX: x, startView: this.view() })) {
        this.panning.set(true);
      }
      return;
    }
    if (event.button !== 0) return;

    const marker = this.editable()
      ? markerAtX(this.markers(), x, this.view(), this.widthPx())
      : null;
    if (marker) {
      if (this.startGesture(event, { kind: 'marker', markerId: marker.id })) {
        this.markerGrabbed.emit(marker.id);
      }
      return;
    }

    // Empty waveform: seek, then keep following the pointer while it is held (scrubbing).
    this.startGesture(event, { kind: 'scrub' });
    this.seek.emit(this.msAt(x));
  }

  onPointerMove(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture) return;

    event.preventDefault();
    const x = this.offsetX(event);

    switch (gesture.kind) {
      case 'marker':
        this.markerDragged.emit({
          markerId: gesture.markerId,
          ms: this.msAt(x),
          unlink: event.shiftKey,
        });
        break;
      case 'scrub':
        this.seek.emit(this.msAt(x));
        break;
      case 'pan':
        // Grab-and-drag: the audio follows the pointer, so dragging right shows earlier audio.
        this.viewChanged.emit(
          panByPixels(gesture.startView, this.durationMs(), gesture.startX - x, this.widthPx())
        );
        break;
    }
  }

  onPointerUp(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture) return;

    this.gesture = null;
    this.panning.set(false);
    if (this.host.nativeElement.hasPointerCapture(event.pointerId)) {
      this.host.nativeElement.releasePointerCapture(event.pointerId);
    }
    if (gesture.kind === 'marker') this.markerReleased.emit();
  }

  /**
   * Ctrl/Cmd or Alt/Option + wheel zooms around the pointer, so the audio under the cursor stays
   * put. Shift + wheel, or a sideways trackpad swipe, scrolls along the timeline. A plain
   * vertical wheel is left to the page.
   */
  onWheel(event: WheelEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      event.preventDefault();
      const factor = event.deltaY < 0 ? ZOOM_IN_FACTOR : ZOOM_OUT_FACTOR;
      const anchorMs = this.msAt(this.offsetX(event));

      this.viewChanged.emit(zoomView(this.view(), this.durationMs(), factor, anchorMs));
      return;
    }

    const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    if (!event.shiftKey && !sideways) return;

    // Shift + wheel arrives as deltaY in some browsers and as deltaX in others.
    const delta = sideways ? event.deltaX : event.deltaY;
    if (delta === 0) return;

    event.preventDefault();
    this.viewChanged.emit(
      panByPixels(this.view(), this.durationMs(), this.wheelPixels(event, delta), this.widthPx())
    );
  }

  /**
   * Holds `gesture` until the pointer is released. False when the pointer is no longer
   * active (released or cancelled before this handler ran), so there is nothing to follow:
   * setPointerCapture throws NotFoundError then.
   */
  private startGesture(event: PointerEvent, gesture: Gesture): boolean {
    try {
      this.host.nativeElement.setPointerCapture(event.pointerId);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return false;
      throw error;
    }
    this.gesture = gesture;
    return true;
  }

  private wheelPixels(event: WheelEvent, delta: number): number {
    if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return delta * WHEEL_LINE_PX;
    if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return delta * this.widthPx();
    return delta;
  }

  onDblClick(event: MouseEvent): void {
    this.editAt.emit(this.msAt(this.offsetX(event)));
  }

  onContextMenu(event: MouseEvent): void {
    event.preventDefault();
    this.contextMenu.emit({ ms: this.msAt(this.offsetX(event)), event });
  }

  private msAt(x: number): number {
    return Math.round(xToMs(x, this.view(), this.widthPx()));
  }

  private offsetX(event: MouseEvent): number {
    return event.clientX - this.host.nativeElement.getBoundingClientRect().left;
  }

  private widthPx(): number {
    return this.host.nativeElement.getBoundingClientRect().width;
  }
}
