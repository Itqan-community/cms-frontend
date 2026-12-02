import { ComponentFixture, TestBed } from '@angular/core/testing';

import type { WaveformView } from '../../utils/waveform-geometry.util';
import { WaveformCanvasComponent } from './waveform-canvas.component';

const WIDTH = 1_000;
const DURATION_MS = 60_000;
const VIEW: WaveformView = { startMs: 10_000, endMs: 20_000 }; // 100 px per second

describe('WaveformCanvasComponent', () => {
  let fixture: ComponentFixture<WaveformCanvasComponent>;
  let component: WaveformCanvasComponent;
  let host: HTMLElement;
  let views: WaveformView[];
  let seeks: number[];

  beforeEach(() => {
    fixture = TestBed.createComponent(WaveformCanvasComponent);
    component = fixture.componentInstance;
    host = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('view', VIEW);
    fixture.componentRef.setInput('durationMs', DURATION_MS);
    fixture.detectChanges();

    spyOn(host, 'getBoundingClientRect').and.returnValue(new DOMRect(0, 0, WIDTH, 140));
    spyOn(host, 'setPointerCapture');
    spyOn(host, 'hasPointerCapture').and.returnValue(true);
    spyOn(host, 'releasePointerCapture');

    views = [];
    seeks = [];
    component.viewChanged.subscribe((view) => views.push(view));
    component.seek.subscribe((ms) => seeks.push(ms));
  });

  function wheel(init: WheelEventInit): WheelEvent {
    const event = new WheelEvent('wheel', { cancelable: true, clientX: 500, ...init });
    component.onWheel(event);
    return event;
  }

  function pointer(type: string, clientX: number, init: PointerEventInit = {}): PointerEvent {
    const event = new PointerEvent(type, { cancelable: true, clientX, pointerId: 1, ...init });
    if (type === 'pointerdown') component.onPointerDown(event);
    if (type === 'pointermove') component.onPointerMove(event);
    if (type === 'pointerup') component.onPointerUp(event);
    return event;
  }

  it('scrolls along the timeline with Shift + wheel', () => {
    const event = wheel({ deltaY: 100, shiftKey: true });

    expect(event.defaultPrevented).toBeTrue();
    expect(views).toEqual([{ startMs: 11_000, endMs: 21_000 }]);
  });

  it('scrolls along the timeline with a sideways trackpad swipe', () => {
    wheel({ deltaX: -200, deltaY: 10 });

    expect(views).toEqual([{ startMs: 8_000, endMs: 18_000 }]);
  });

  it('leaves a plain vertical wheel to the page', () => {
    const event = wheel({ deltaY: 100 });

    expect(event.defaultPrevented).toBeFalse();
    expect(views).toEqual([]);
  });

  it('zooms around the pointer with Ctrl/Cmd or Alt/Option + wheel', () => {
    wheel({ deltaY: -100, ctrlKey: true });
    wheel({ deltaY: -100, altKey: true });

    expect(views.length).toBe(2);
    expect(views[0].endMs - views[0].startMs).toBeLessThan(10_000);
    expect(views[1].endMs - views[1].startMs).toBeLessThan(10_000);
  });

  it('pans with Alt/Option + drag, the audio following the pointer', () => {
    pointer('pointerdown', 500, { button: 0, altKey: true });
    expect(component.panning()).toBeTrue();

    pointer('pointermove', 300);
    pointer('pointerup', 300);

    expect(views).toEqual([{ startMs: 12_000, endMs: 22_000 }]);
    expect(seeks).toEqual([]);
    expect(component.panning()).toBeFalse();
  });

  it('pans with the middle button without starting browser autoscroll', () => {
    const down = pointer('pointerdown', 500, { button: 1 });
    pointer('pointermove', 700);

    expect(down.defaultPrevented).toBeTrue();
    expect(views).toEqual([{ startMs: 8_000, endMs: 18_000 }]);
  });

  it('scrubs the playhead while the pointer is held on empty waveform', () => {
    pointer('pointerdown', 100, { button: 0 });
    pointer('pointermove', 250);
    pointer('pointerup', 250);
    pointer('pointermove', 400); // released: no more seeking

    expect(seeks).toEqual([11_000, 12_500]);
  });
});
