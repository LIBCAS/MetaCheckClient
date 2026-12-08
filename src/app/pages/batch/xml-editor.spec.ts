import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { XmlEditor } from './xml-editor';

describe('XML syntax highlighting', () => {
  it('highlights XML tokens while keeping markup inside metadata as literal text', () => {
    TestBed.configureTestingModule({
      imports: [XmlEditor],
      providers: [provideTranslateService({ lang: 'en', fallbackLang: 'en' })],
    });
    const fixture = TestBed.createComponent(XmlEditor);
    const xml = '<mods xmlns="http://www.loc.gov/mods/v3">\n<!-- comment -->\n<note><![CDATA[<img src=x onerror="alert(1)">]]></note>\n</mods>';
    fixture.componentRef.setInput('value', xml);
    fixture.componentRef.setInput('editable', true);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.hljs-name')?.textContent).toBe('mods');
    expect(element.querySelector('.hljs-attr')?.textContent).toBe('xmlns');
    expect(element.querySelector('.hljs-string')?.textContent).toBe('"http://www.loc.gov/mods/v3"');
    expect(element.querySelector('.hljs-comment')?.textContent).toBe('<!-- comment -->');
    expect(element.querySelector('code')?.textContent).toBe(xml + '\n');
    expect(element.querySelector('img')).toBeNull();
    const textarea = element.querySelector<HTMLTextAreaElement>('textarea')!;
    expect(textarea.value).toBe(xml);
    const edits: string[] = [];
    fixture.componentInstance.changed.subscribe(value => edits.push(value));
    const changed = xml.replace('comment', 'edited');
    textarea.value = changed;
    textarea.dispatchEvent(new Event('input'));
    expect(edits).toEqual([changed]);
    fixture.componentRef.setInput('value', changed);
    fixture.detectChanges();
    expect(element.querySelector('.hljs-comment')?.textContent).toBe('<!-- edited -->');
    expect(element.querySelector('textarea')).toBe(textarea);
  });
});
