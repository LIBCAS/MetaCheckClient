import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SourceEvidence } from '../../services/metacheck-api.service';

@Component({
  selector: 'app-source-image',
  imports: [TranslatePipe],
  templateUrl: './source-image.html',
  styleUrl: './source-image.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SourceImage {
  readonly src = input.required<string>();
  readonly alt = input.required<string>();
  readonly evidence = input<SourceEvidence | null>(null);
  readonly scrollContainer = input<HTMLElement | null>(null);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly box = computed(() => {
    const source = this.evidence();
    if (!source || source.x === null || source.y === null || source.width === null || source.height === null) return null;
    const { x, y, width, height } = source;
    if (![x, y, width, height].every(Number.isFinite) || x < 0 || y < 0 || width <= 0 || height <= 0
        || x + width > 1.000001 || y + height > 1.000001) return null;
    return { x: x * 100, y: y * 100, width: width * 100, height: height * 100 };
  });
  protected imageLoaded(): void {
    const viewport = this.scrollContainer();
    const region = this.host.nativeElement.querySelector<HTMLElement>('.source-region');
    if (!viewport || !region || !this.box()) return;
    const bounds = viewport.getBoundingClientRect();
    const target = region.getBoundingClientRect();
    const centered = viewport.scrollTop + target.top - bounds.top - viewport.clientTop
      + target.height / 2 - viewport.clientHeight / 2;
    // Scroll only the image viewport: scrollIntoView also moves ancestors, including the app shell.
    viewport.scrollTop = Math.max(0, Math.min(centered, viewport.scrollHeight - viewport.clientHeight));
  }
}
