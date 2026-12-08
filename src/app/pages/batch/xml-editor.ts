import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import hljs from 'highlight.js/lib/core';
import xml from 'highlight.js/lib/languages/xml';

const highlighter = hljs.newInstance();
highlighter.registerLanguage('xml', xml);

@Component({
  selector: 'app-xml-editor',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="xml-editor mods-xml-editor">
      <div class="line-numbers" aria-hidden="true"><pre [style.transform]="'translateY(-' + scrollTop() + 'px)'">{{ lineNumbers() }}</pre></div>
      <div class="code-area">
        <pre class="highlight" aria-hidden="true" [style.transform]="'translate(-' + scrollLeft() + 'px, -' + scrollTop() + 'px)'"><code class="hljs language-xml" [innerHTML]="highlightedXml()"></code></pre>
        <textarea [value]="value()" [readOnly]="!editable()" [attr.aria-label]="'batchDetail.ndk.xmlEditor' | translate"
          [attr.aria-invalid]="invalid()" [attr.aria-describedby]="invalid() ? 'mods-xml-error' : null"
          spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off"
          (input)="onInput($event)" (scroll)="onScroll($event)"></textarea>
      </div>
    </div>
  `,
  styles: `
    :host { display: flex; min-width: 0; min-height: 0; }
    .xml-editor { display: flex; flex: 1; min-width: 0; min-height: 0; border: 1px solid #767676; background: #fafafa; }
    .line-numbers { flex: 0 0 auto; padding: 12px 10px; overflow: hidden; background: #f5f5f5; color: #616161; border-right: 1px solid #d3d2d2; text-align: right; }
    pre, code, textarea { font: 14px/1.6 Consolas, 'Courier New', monospace; tab-size: 2; letter-spacing: normal; }
    pre { margin: 0; }
    .code-area { position: relative; flex: 1; min-width: 0; overflow: hidden; }
    .highlight { position: absolute; top: 0; left: 0; min-width: 100%; padding: 12px; pointer-events: none; white-space: pre; }
    .highlight code.hljs { display: inline; padding: 0; overflow: visible; }
    textarea { position: relative; display: block; box-sizing: border-box; width: 100%; height: 100%; margin: 0; padding: 12px; border: 0; resize: none; color: transparent; -webkit-text-fill-color: transparent; caret-color: #383a42; background: transparent; white-space: pre; }
    textarea::selection { background: rgb(51 112 212 / 25%); }
    textarea:focus-visible { outline: 2px solid var(--mat-sys-primary, #005cbb); outline-offset: -2px; }
    @media (forced-colors: active) {
      .highlight { display: none; }
      textarea { color: CanvasText; -webkit-text-fill-color: CanvasText; caret-color: CanvasText; }
    }
  `,
})
export class XmlEditor {
  readonly value = input.required<string>();
  readonly editable = input(false);
  readonly invalid = input(false);
  readonly changed = output<string>();
  protected readonly scrollTop = signal(0);
  protected readonly scrollLeft = signal(0);
  protected readonly highlightedXml = computed(() =>
    highlighter.highlight(this.value(), { language: 'xml', ignoreIllegals: true }).value + '\n',
  );
  protected readonly lineNumbers = computed(() =>
    Array.from({ length: this.value().split('\n').length }, (_, index) => index + 1).join('\n'),
  );

  protected onInput(event: Event): void {
    if (this.editable() && event.target instanceof HTMLTextAreaElement) {
      this.changed.emit(event.target.value);
    }
  }

  protected onScroll(event: Event): void {
    if (event.target instanceof HTMLTextAreaElement) {
      this.scrollTop.set(event.target.scrollTop);
      this.scrollLeft.set(event.target.scrollLeft);
    }
  }
}
