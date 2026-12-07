import { AfterRenderRef, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, TemplateRef, afterNextRender, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SourceEvidence } from '../../services/metacheck-api.service';

@Component({
  selector: 'app-source-image',
  imports: [TranslatePipe, MatButtonModule, MatIconModule, MatTooltipModule, NgTemplateOutlet],
  templateUrl: './source-image.html',
  styleUrl: './source-image.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SourceImage {
  readonly src = input.required<string>();
  readonly alt = input.required<string>();
  readonly evidence = input<SourceEvidence | null>(null);
  readonly scrollContainer = input<HTMLElement | null>(null);
  readonly externalControls = input(false);
  readonly controls = viewChild<TemplateRef<unknown>>('controls');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly viewport = viewChild<ElementRef<HTMLDivElement>>('viewport');
  private readonly image = viewChild<ElementRef<HTMLImageElement>>('image');
  protected readonly zoom = signal(1);
  protected readonly zoomPercent = computed(() => Math.round(this.zoom() * 100));
  protected readonly panning = signal(false);
  protected readonly loaded = signal(false);
  private pointer: { id: number; x: number; y: number; left: number; top: number } | null = null;
  private pendingRender?: AfterRenderRef;

  constructor() {
    effect(() => {
      this.src();
      this.zoom.set(1);
      this.loaded.set(false);
      this.endPan();
      this.schedule(() => {
        const viewport = this.viewport()?.nativeElement;
        if (viewport) { viewport.scrollLeft = 0; viewport.scrollTop = 0; }
      });
    });
    effect(() => {
      this.evidence();
      if (untracked(this.loaded)) this.schedule(() => this.centerEvidence());
    });
    this.destroyRef.onDestroy(() => { this.pendingRender?.destroy(); this.endPan(); });
  }
  protected readonly box = computed(() => {
    const source = this.evidence();
    if (!source || source.x === null || source.y === null || source.width === null || source.height === null) return null;
    const { x, y, width, height } = source;
    if (![x, y, width, height].every(Number.isFinite) || x < 0 || y < 0 || width <= 0 || height <= 0
        || x + width > 1.000001 || y + height > 1.000001) return null;
    return { x: x * 100, y: y * 100, width: width * 100, height: height * 100 };
  });
  protected imageLoaded(): void {
    this.loaded.set(true);
    this.centerEvidence();
  }

  private centerEvidence(): void {
    const viewport = this.scrollContainer() ?? this.viewport()?.nativeElement;
    const region = this.host.nativeElement.querySelector<HTMLElement>('.source-region');
    if (!viewport || !region || !this.box()) return;
    const bounds = viewport.getBoundingClientRect();
    const target = region.getBoundingClientRect();
    const centered = viewport.scrollTop + target.top - bounds.top - viewport.clientTop
      + target.height / 2 - viewport.clientHeight / 2;
    // Scroll only the image viewport: scrollIntoView also moves ancestors, including the app shell.
    viewport.scrollTop = Math.max(0, Math.min(centered, viewport.scrollHeight - viewport.clientHeight));
    if (viewport.clientWidth > 0) {
      viewport.scrollLeft = Math.max(0, viewport.scrollLeft + target.left - bounds.left - viewport.clientLeft
        + target.width / 2 - viewport.clientWidth / 2);
    }
  }

  protected zoomBy(factor: number): void { this.setZoom(this.zoom() * factor); }
  protected fitWidth(): void { this.setZoom(1); }
  protected fitPage(): void {
    const viewport = this.viewport()?.nativeElement;
    const image = this.image()?.nativeElement;
    if (!viewport?.clientWidth || !image?.naturalWidth || !image.naturalHeight) return;
    this.setZoom(Math.min(1, viewport.clientHeight * image.naturalWidth / (viewport.clientWidth * image.naturalHeight)));
  }

  private setZoom(value: number, anchor?: { x: number; y: number }): void {
    const viewport = this.viewport()?.nativeElement;
    if (!viewport) return;
    const next = Math.max(.1, Math.min(8, value));
    const previous = this.zoom();
    if (Math.abs(next - previous) < .00001) return;
    const x = anchor?.x ?? viewport.clientWidth / 2;
    const y = anchor?.y ?? viewport.clientHeight / 2;
    const left = (viewport.scrollLeft + x) * next / previous - x;
    const top = (viewport.scrollTop + y) * next / previous - y;
    this.zoom.set(next);
    this.schedule(() => {
      if (this.box()) {
        this.centerEvidence();
      } else {
        viewport.scrollLeft = Math.max(0, left);
        viewport.scrollTop = Math.max(0, top);
      }
    });
  }

  protected wheel(event: WheelEvent): void {
    if (!event.ctrlKey || !this.loaded()) return;
    event.preventDefault();
    const bounds = this.viewport()!.nativeElement.getBoundingClientRect();
    this.setZoom(this.zoom() * Math.exp(-Math.max(-100, Math.min(100, event.deltaY)) * .005),
      { x: event.clientX - bounds.left, y: event.clientY - bounds.top });
  }

  protected keydown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || !this.loaded()) return;
    const viewport = this.viewport()!.nativeElement;
    switch (event.key) {
      case '+': case '=': this.zoomBy(1.25); break;
      case '-': this.zoomBy(.8); break;
      case '0': this.fitWidth(); break;
      case 'ArrowLeft': viewport.scrollLeft -= 60; break;
      case 'ArrowRight': viewport.scrollLeft += 60; break;
      case 'ArrowUp': viewport.scrollTop -= 60; break;
      case 'ArrowDown': viewport.scrollTop += 60; break;
      default: return;
    }
    event.preventDefault();
  }

  protected startPan(event: PointerEvent): void {
    if (!this.loaded() || event.button !== 0 || !event.isPrimary) return;
    const viewport = this.viewport()!.nativeElement;
    this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop };
    viewport.setPointerCapture(event.pointerId);
    viewport.focus({ preventScroll: true });
    this.panning.set(true);
    event.preventDefault();
  }

  protected pan(event: PointerEvent): void {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    const viewport = this.viewport()!.nativeElement;
    viewport.scrollLeft = pointer.left + pointer.x - event.clientX;
    viewport.scrollTop = pointer.top + pointer.y - event.clientY;
  }

  protected endPan(event?: PointerEvent): void {
    if (event && this.pointer?.id !== event.pointerId) return;
    const viewport = this.viewport()?.nativeElement;
    if (this.pointer && viewport?.hasPointerCapture(this.pointer.id)) viewport.releasePointerCapture(this.pointer.id);
    this.pointer = null;
    this.panning.set(false);
  }

  private schedule(callback: () => void): void {
    this.pendingRender?.destroy();
    this.pendingRender = afterNextRender(callback, { injector: this.injector });
  }
}
