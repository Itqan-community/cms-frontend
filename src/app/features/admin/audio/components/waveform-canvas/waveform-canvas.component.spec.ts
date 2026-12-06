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

  it('seeks without scrubbing when the pointer is gone before it can be captured', () => {
    (host.setPointerCapture as jasmine.Spy).and.throwError(
      new DOMException('No active pointer with the given id is found.', 'NotFoundError')
    );

    expect(() => pointer('pointerdown', 100, { button: 0 })).not.toThrow();
    pointer('pointermove', 250);

    expect(seeks).toEqual([11_000]);
  });

  it('a double-click asks to edit the unit under the pointer', () => {
    const asked: number[] = [];
    component.editAt.subscribe((ms) => asked.push(ms));

    component.onDblClick(new MouseEvent('dblclick', { clientX: 250 }));

    expect(asked).toEqual([12_500]);
  });

  it('a right-click opens the menu for that time instead of the browser menu', () => {
    const asked: { ms: number; event: MouseEvent }[] = [];
    component.contextMenu.subscribe((request) => asked.push(request));
    const event = new MouseEvent('contextmenu', { clientX: 400, cancelable: true });

    component.onContextMenu(event);

    expect(asked[0].ms).toBe(14_000);
    expect(event.defaultPrevented).toBeTrue();
  });

  it('shift-drag emits unlink true', () => {
    const drags: { markerId: string; ms: number; unlink: boolean }[] = [];
    component.markerDragged.subscribe((e) => drags.push(e));
    fixture.componentRef.setInput('markers', [
      { id: 'ayah-2-start', kind: 'ayah-start', ayah: 2, ms: 15_000, originalMs: 15_000 },
    ]);
    fixture.detectChanges();

    pointer('pointerdown', 500, { button: 0 });
    pointer('pointermove', 520, { shiftKey: true });
    pointer('pointermove', 530);

    expect(drags.map((d) => d.unlink)).toEqual([true, false]);
    expect(drags[0]).toEqual(jasmine.objectContaining({ markerId: 'ayah-2-start', ms: 15_200 }));
  });

  it('three signal changes in one frame draw once', async () => {
    const internals = component as unknown as {
      renderer: { draw: (scene: unknown) => void } | null;
      pendingFrame: number | null;
    };
    expect(internals.renderer).toBeTruthy();
    await new Promise((resolve) => requestAnimationFrame(resolve)); // flush the first paint
    const draw = spyOn(internals.renderer!, 'draw');
    const frames: (number | null)[] = [];

    for (const change of [
      () => fixture.componentRef.setInput('playheadMs', 11_000),
      () => fixture.componentRef.setInput('playheadMs', 12_000),
      () => fixture.componentRef.setInput('selectedId', 'ayah-2-start'),
    ]) {
      change();
      fixture.detectChanges();
      frames.push(internals.pendingFrame);
    }

    // Nothing is painted synchronously, and all three changes share one scheduled frame.
    expect(draw).not.toHaveBeenCalled();
    expect(frames[0]).not.toBeNull();
    expect(new Set(frames).size).toBe(1);
  });
});
