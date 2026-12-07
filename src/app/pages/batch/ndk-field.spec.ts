import { TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { NdkField } from './ndk-field';
import { NdkDocument } from './ndk-document';
import { NdkDefinition } from './ndk-definition';

const TITLE: NdkDefinition = {
  id: 'title', kind: 'text', path: [{ name: 'titleInfo' }, { name: 'title' }], labelKey: 'title', max: 1,
};
const XML = `<mods xmlns="http://www.loc.gov/mods/v3" xmlns:p="https://github.com/DCGM/MetaKat/ns/provenance/1.0">
  <titleInfo ID="TITLE"><title>Extracted title</title></titleInfo>
  <extension type="metakatProvenance"><p:provenance><p:assertion target="#TITLE" property="title" selectedEvent="E1">
    <p:event id="E0" action="import"><p:observedValue>Imported title</p:observedValue></p:event>
    <p:event id="E1" action="extract"><p:observedValue>Extracted title</p:observedValue><p:confidence>0.8</p:confidence></p:event>
  </p:assertion></p:provenance></extension>
</mods>`;

describe('NDK field provenance presentation', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [NdkField], providers: [provideTranslateService({ lang: 'en', fallbackLang: 'en' })],
    });
    TestBed.inject(TranslateService).setTranslation('en', {
      title: 'Title', common: { empty: 'Empty' },
      batchDetail: {
        ndk: { help: 'Field information' },
        field: { originalValue: 'Saved value', confidence: 'Confidence' },
        provenance: { pending: 'Unsaved change', extract: 'Extracted', import: 'Imported' },
      },
    });
  });

  it('combines confidence and provenance in one colored information button and retains the saved value after editing', () => {
    const fixture = TestBed.createComponent(NdkField);
    const session = new NdkDocument(XML);
    fixture.componentRef.setInput('definition', TITLE);
    fixture.componentRef.setInput('document', session);
    fixture.componentRef.setInput('editable', true);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.field-adornments button')).toHaveLength(1);
    expect(element.querySelector('.field-info.app-confidence-icon.app-confidence-medium')).not.toBeNull();
    expect(element.querySelector('.field-info')?.getAttribute('aria-label')).toContain('Confidence: 80 %');
    expect(element.textContent).not.toContain('80 %');
    const hint = () => fixture.debugElement.query(By.css('.field-info')).injector.get(MatTooltip).message;
    expect(hint().split('\n\n')[0]).toBe('Confidence: 80 %');
    expect(hint()).toContain('Imported: Imported title');
    expect(element.textContent).not.toContain('Imported title');

    const binding = session.instances(TITLE)[0];
    fixture.componentRef.setInput('document', session.apply({ kind: 'value', id: binding.id, value: 'Manual correction' }));
    fixture.detectChanges();
    expect(element.querySelector('.field-info.app-confidence-icon.app-confidence-zero')).not.toBeNull();
    expect(hint()).not.toContain('Confidence:');
    expect(hint()).toContain('Unsaved change');
    expect(hint()).toContain('Saved value: Extracted title');
    expect((element.querySelector('input') as HTMLInputElement).value).toBe('Manual correction');
  });

  it('shows only evidence for the selected AI event and hides it after a manual edit', () => {
    const fixture = TestBed.createComponent(NdkField);
    const session = new NdkDocument(XML);
    fixture.componentRef.setInput('definition', TITLE);
    fixture.componentRef.setInput('document', session);
    fixture.componentRef.setInput('editable', true);
    const evidence = { eventId: 'E1', pageId: 'page', x: .1, y: .2, width: .3, height: .4 };
    fixture.componentRef.setInput('evidence', [
      evidence, { ...evidence, eventId: 'E0', pageId: 'wrong-page' },
    ]);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.field-source')).toHaveLength(1);
    const selected: unknown[] = [];
    fixture.componentInstance.sourceSelected.subscribe(source => selected.push(source));
    element.querySelector<HTMLButtonElement>('.field-source')!.click();
    expect(selected).toEqual([evidence]);
    const binding = session.instances(TITLE)[0];
    fixture.componentRef.setInput('document', session.apply({ kind: 'value', id: binding.id, value: 'Correction' }));
    fixture.detectChanges();
    expect(element.querySelector('.field-source')).toBeNull();
    fixture.componentRef.setInput('document', new NdkDocument(XML.replace('selectedEvent="E1"', 'selectedEvent="E0"')));
    fixture.detectChanges();
    expect(element.querySelector('.field-source')).toBeNull();
  });

  it('connects each group toggle to its content and passes nesting to child groups', () => {
    const fixture = TestBed.createComponent(NdkField);
    fixture.componentRef.setInput('document', new NdkDocument(null));
    fixture.componentRef.setInput('definition', {
      id: 'outer', labelKey: 'title', kind: 'group', path: [], fixed: true,
      children: [{ id: 'inner', labelKey: 'title', kind: 'group', path: [], fixed: true, children: [] }],
    } satisfies NdkDefinition);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.ndk-root-group')).toHaveLength(1);
    const toggle = element.querySelector<HTMLButtonElement>('.group-toggle')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const content = element.querySelector<HTMLElement>('.ndk-group-content')!;
    expect(toggle.getAttribute('aria-controls')).toBe(content.id);
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(content.hidden).toBe(true);
    toggle.click();
    fixture.detectChanges();
    expect(content.hidden).toBe(false);
  });
});
