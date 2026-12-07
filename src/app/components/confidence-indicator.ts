import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { CONFIDENCE_LEVELS } from '../pages/batch/confidence';

@Component({
  selector: 'app-confidence-indicator',
  imports: [MatIconModule, MatTooltipModule, TranslatePipe],
  template: `
    <span class="indicator" [attr.role]="decorative() ? null : 'img'" [attr.aria-hidden]="decorative() ? true : null"
      [attr.aria-label]="decorative() ? null : (hint() || (labelKey() | translate))"
      [matTooltip]="hint() || (labelKey() | translate)" matTooltipClass="confidence-tooltip" [matTooltipDisabled]="decorative()">
      @if (information()) {
        <mat-icon class="app-confidence-icon" [class]="level()" aria-hidden="true">{{ level() === 'app-confidence-none' ? 'info_outline' : 'info' }}</mat-icon>
      } @else {
        <span class="confidence-dot app-confidence-icon" [class]="level()" [class.is-empty]="level() === 'app-confidence-none'" aria-hidden="true"></span>
      }
    </span>
  `,
  styles: `
    :host, .indicator { display: inline-flex; align-items: center; justify-content: center; vertical-align: middle; flex: 0 0 auto; }
    .indicator { width: 20px; height: 20px; }
    .confidence-dot { width: 16px; height: 16px; box-sizing: border-box; border-radius: 50%; border: 1px solid currentColor; background: currentColor; }
    .confidence-dot.is-empty { background: #fff; }
    mat-icon { width: 20px; height: 20px; font-size: 20px; line-height: 20px; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfidenceIndicator {
  readonly level = input('app-confidence-none');
  readonly hint = input('');
  readonly decorative = input(false);
  readonly information = input(false);
  protected readonly labelKey = computed(() => `batchDetail.confidenceDialog.levels.${
    CONFIDENCE_LEVELS.find(level => level.className === this.level())?.id ?? 'none'
  }.label`);
}
