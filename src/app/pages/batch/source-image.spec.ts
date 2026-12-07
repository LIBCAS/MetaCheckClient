import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { SourceImage } from './source-image';

describe('SourceImage', () => {
  beforeEach(() => TestBed.configureTestingModule({
    imports: [SourceImage], providers: [provideTranslateService({ lang: 'en', fallbackLang: 'en' })],
  }));

  function viewer() {
    const fixture = TestBed.createComponent(SourceImage);
    fixture.componentRef.setInput('src', '/image');
    fixture.componentRef.setInput('alt', 'Source page');
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const viewport = host.querySelector<HTMLElement>('.image-viewport')!;
    const image = host.querySelector('img')!;
    Object.defineProperties(viewport, {
      clientWidth: { value: 400 }, clientHeight: { value: 300 },
      getBoundingClientRect: { value: () => new DOMRect(0, 0, 400, 300) },
    });
    Object.defineProperties(image, { naturalWidth: { value: 1000 }, naturalHeight: { value: 2000 } });
    image.dispatchEvent(new Event('load'));
    fixture.detectChanges();
    return { fixture, host, viewport, image };
  }

  it('zooms around the viewport center and resets when another image is selected', async () => {
    const { fixture, host, viewport } = viewer();
    viewport.scrollLeft = 100;
    viewport.scrollTop = 200;
    host.querySelector<HTMLButtonElement>('.zoom-in')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.querySelector<HTMLElement>('.source-image')!.style.width).toBe('125%');
    expect(viewport.scrollLeft).toBe(175);
    expect(viewport.scrollTop).toBe(287.5);
    fixture.componentRef.setInput('src', '/another-image');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.querySelector<HTMLElement>('.source-image')!.style.width).toBe('100%');
    expect(viewport.scrollLeft).toBe(0);
    expect(viewport.scrollTop).toBe(0);
    expect(host.querySelector<HTMLButtonElement>('.zoom-in')!.disabled).toBe(true);
  });

  it('fits the entire page and allows keyboard zoom and scrolling', async () => {
    const { fixture, host, viewport } = viewer();
    host.querySelector<HTMLButtonElement>('.fit-page')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.querySelector<HTMLElement>('.source-image')!.style.width).toBe('37.5%');
    viewport.dispatchEvent(new KeyboardEvent('keydown', { key: '0', bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.querySelector<HTMLElement>('.source-image')!.style.width).toBe('100%');
    viewport.scrollTop = 100;
    viewport.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(viewport.scrollTop).toBe(160);
  });

  it('centers the selected evidence region after zooming, including after manually panning away', async () => {
    const { fixture, host, viewport } = viewer();
    // Start with an enlarged page so the chosen region can be centered horizontally.
    for (let step = 0; step < 2; step++) {
      host.querySelector<HTMLButtonElement>('.zoom-in')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
    }
    const initialZoom = 1.25 ** 2;
    Object.defineProperty(viewport, 'scrollHeight', { value: 4000 });
    fixture.componentRef.setInput('evidence', { eventId: 'event', pageId: 'page', x: .6, y: .7, width: .1, height: .05 });
    fixture.detectChanges();
    const region = host.querySelector<HTMLElement>('.source-region')!;
    Object.defineProperty(region, 'getBoundingClientRect', { value: () => {
      const zoom = parseFloat(host.querySelector<HTMLElement>('.source-image')!.style.width) / 100;
      return new DOMRect(240 * zoom - viewport.scrollLeft, 560 * zoom - viewport.scrollTop, 40 * zoom, 40 * zoom);
    } });
    viewport.scrollLeft = 120;
    viewport.scrollTop = 50;
    host.querySelector<HTMLButtonElement>('.zoom-in')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(viewport.scrollLeft).toBeCloseTo(260 * initialZoom * 1.25 - 200);
    expect(viewport.scrollTop).toBeCloseTo(580 * initialZoom * 1.25 - 150);
    expect(region.style.left).toBe('60%');
    expect(region.style.top).toBe('70%');
    viewport.scrollLeft = 5;
    viewport.scrollTop = 15;
    host.querySelector<HTMLButtonElement>('.zoom-out')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(viewport.scrollLeft).toBeCloseTo(260 * initialZoom - 200);
    expect(viewport.scrollTop).toBeCloseTo(580 * initialZoom - 150);
  });

  it('uses Ctrl + wheel for anchored zoom and leaves ordinary scrolling unchanged', async () => {
    const { fixture, host, viewport } = viewer();
    const ordinary = new WheelEvent('wheel', { deltaY: -100, cancelable: true });
    viewport.dispatchEvent(ordinary);
    fixture.detectChanges();
    expect(ordinary.defaultPrevented).toBe(false);
    expect(host.querySelector<HTMLElement>('.source-image')!.style.width).toBe('100%');
    viewport.scrollLeft = 100;
    const zoom = new WheelEvent('wheel', { ctrlKey: true, deltaY: -100, clientX: 80, clientY: 40, cancelable: true });
    viewport.dispatchEvent(zoom);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(zoom.defaultPrevented).toBe(true);
    expect(viewport.scrollLeft).toBeCloseTo(180 * Math.exp(.5) - 80);
  });

  it('pans with a captured pointer and stops after cancellation', () => {
    const { fixture, viewport } = viewer();
    let captured: number | null = null;
    Object.defineProperties(viewport, {
      setPointerCapture: { value: (id: number) => captured = id },
      hasPointerCapture: { value: (id: number) => captured === id },
      releasePointerCapture: { value: () => captured = null },
    });
    const pointer = (type: string, x: number, y: number) => {
      const event = new MouseEvent(type, { button: 0, clientX: x, clientY: y, cancelable: true });
      Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true } });
      viewport.dispatchEvent(event);
    };
    viewport.scrollLeft = 200;
    viewport.scrollTop = 300;
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 60, 70);
    fixture.detectChanges();
    expect(viewport.scrollLeft).toBe(240);
    expect(viewport.scrollTop).toBe(330);
    expect(viewport.classList.contains('is-panning')).toBe(true);
    pointer('pointercancel', 60, 70);
    pointer('pointermove', 20, 20);
    fixture.detectChanges();
    expect(captured).toBeNull();
    expect(viewport.scrollTop).toBe(330);
    expect(viewport.classList.contains('is-panning')).toBe(false);
  });

  it('centers evidence inside the image viewport without moving ancestors', () => {
    const fixture = TestBed.createComponent(SourceImage);
    const shell = document.createElement('div');
    const viewport = document.createElement('div');
    shell.append(viewport);
    viewport.append(fixture.nativeElement);
    shell.scrollTop = 75;
    viewport.scrollTop = 100;
    Object.defineProperties(viewport, {
      clientHeight: { value: 400 },
      clientTop: { value: 2 },
      scrollHeight: { value: 1800 },
      getBoundingClientRect: { value: () => new DOMRect(0, 50, 500, 400) },
    });
    fixture.componentRef.setInput('src', '/image');
    fixture.componentRef.setInput('alt', 'Source page');
    fixture.componentRef.setInput('scrollContainer', viewport);
    const evidence = { eventId: 'event', pageId: 'page', x: .1, y: .5, width: .3, height: .02 };
    fixture.componentRef.setInput('evidence', evidence);
    fixture.detectChanges();
    const region = viewport.querySelector<HTMLElement>('.source-region')!;
    let targetTop = 950;
    Object.defineProperties(region, {
      getBoundingClientRect: { value: () => new DOMRect(50, targetTop, 150, 40) },
      scrollIntoView: { value: () => { throw new Error('Must not scroll the app shell'); } },
    });
    const image = viewport.querySelector('img')!;
    image.dispatchEvent(new Event('load'));
    expect(viewport.scrollTop).toBe(818);
    expect(shell.scrollTop).toBe(75);
    targetTop = 3000;
    image.dispatchEvent(new Event('load'));
    expect(viewport.scrollTop).toBe(1400);
    expect(shell.scrollTop).toBe(75);
    fixture.componentRef.setInput('evidence', { ...evidence, x: null, y: null, width: null, height: null });
    fixture.detectChanges();
    viewport.scrollTop = 100;
    image.dispatchEvent(new Event('load'));
    expect(viewport.scrollTop).toBe(100);
    expect(shell.scrollTop).toBe(75);
  });

  it('positions a region relative to the rendered image and clears it for page-only sources', () => {
    const fixture = TestBed.createComponent(SourceImage);
    fixture.componentRef.setInput('src', '/image');
    fixture.componentRef.setInput('alt', 'Source page');
    const evidence = { eventId: 'event', pageId: 'page', x: .1, y: .2, width: .3, height: .4 };
    fixture.componentRef.setInput('evidence', evidence);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const box = host.querySelector<HTMLElement>('.source-region')!;
    expect(box.style.left).toBe('10%');
    expect(box.style.top).toBe('20%');
    expect(box.style.width).toBe('30%');
    expect(box.style.height).toBe('40%');
    fixture.componentRef.setInput('evidence', { ...evidence, x: null, y: null, width: null, height: null });
    fixture.detectChanges();
    expect(host.querySelector('.source-region')).toBeNull();
    expect(host.querySelector('img')?.getAttribute('alt')).toBe('Source page');
    fixture.componentRef.setInput('evidence', { ...evidence, x: .9 });
    fixture.detectChanges();
    expect(host.querySelector('.source-region')).toBeNull();
  });
});
