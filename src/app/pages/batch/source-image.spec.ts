import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { SourceImage } from './source-image';

describe('SourceImage', () => {
  beforeEach(() => TestBed.configureTestingModule({
    imports: [SourceImage], providers: [provideTranslateService({ lang: 'en', fallbackLang: 'en' })],
  }));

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
