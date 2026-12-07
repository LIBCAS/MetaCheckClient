import { ElementInfo, ElementInfoType, ProvenanceAction } from '../../services/metacheck-api.service';

const MODS_NS = 'http://www.loc.gov/mods/v3';
const PROVENANCE_NS = 'https://github.com/DCGM/MetaKat/ns/provenance/1.0';

export interface ModsMetadataRow extends ElementInfo {
  id: string;
  label: string;
  path: readonly number[] | null;
  attribute?: string;
  readOnly: boolean;
  repeat?: boolean;
  removed?: boolean;
}

export type AddableModsField = Exclude<ElementInfoType, 'uuid'>;
export type ModsSection = 'titles' | 'people' | 'publication' | 'description' | 'pages' | 'other';
export const MODS_FIELD_GROUPS: readonly { id: ModsSection; fields: readonly AddableModsField[] }[] = [
  { id: 'titles', fields: ['title', 'subTitle', 'partName', 'partNumber', 'seriesName', 'seriesNumber'] },
  { id: 'people', fields: ['author', 'editor', 'translator', 'illustrator', 'redaktor'] },
  { id: 'publication', fields: ['placeTerm', 'publisher', 'dateIssued', 'edition', 'startDate', 'endDate', 'manufacturePlaceTerm', 'manufacturePublisher'] },
  { id: 'description', fields: ['abstrakt', 'keywords', 'genre'] },
  { id: 'pages', fields: ['pageIndex', 'pageNumber', 'pageType', 'side', 'pageIndexStart', 'pageIndexEnd'] },
];
const PAGE_SINGLETONS: readonly ElementInfoType[] = ['pageIndex', 'pageNumber', 'pageType', 'side', 'pageIndexStart', 'pageIndexEnd'];
const PERSON_ROLES: Partial<Record<AddableModsField, string>> = { author: 'aut', editor: 'edt', translator: 'trl', illustrator: 'ill', redaktor: 'red' };
let addedRowId = 0;

export function isRepeatableModsField(field: ElementInfoType | undefined): field is AddableModsField {
  return field !== undefined && field !== 'uuid' && !PAGE_SINGLETONS.includes(field);
}

export function addModsField(rows: readonly ModsMetadataRow[], field: AddableModsField): ModsMetadataRow[] {
  if (!MODS_FIELD_GROUPS.some(group => group.fields.includes(field))) throw new Error('Unsupported MODS field');
  const active = rows.filter(row => row.field === field && !(row.edited && row.editedValue === null));
  if (active.length && !isRepeatableModsField(field)) return [...rows];
  return [...rows, { id: `added-${++addedRowId}`, field, label: field, path: null, repeat: active.length > 0,
    originalValue: null, editedValue: '', edited: false, readOnly: false, action: 'unknown', percentage: null }];
}

function children(element: Element, name?: string): Element[] {
  return Array.from(element.children).filter(child => child.namespaceURI === MODS_NS
    && (name === undefined || child.localName === name));
}

function parseMods(xml: string | null): XMLDocument {
  if (xml && /<!DOCTYPE/i.test(xml)) {
    throw new Error('MODS nesmí obsahovat deklaraci DOCTYPE.');
  }
  const document = new DOMParser().parseFromString(xml || `<mods xmlns="${MODS_NS}"/>`, 'application/xml');
  if (document.getElementsByTagName('parsererror').length || document.documentElement.localName !== 'mods'
      || document.documentElement.namespaceURI !== MODS_NS) {
    throw new Error('Neplatný dokument MODS XML.');
  }
  return document;
}

function selectedEvent(assertion: Element): Element | undefined {
  const events = Array.from(assertion.children).filter(child => child.namespaceURI === PROVENANCE_NS
    && child.localName === 'event');
  const selected = assertion.getAttribute('selectedEvent');
  if (selected?.trim()) {
    return events.find(event => event.getAttribute('id') === selected);
  }
  const priority: Readonly<Record<string, number>> = { annotate: 0, extract: 1, classify: 1, import: 2 };
  return events.reduce<Element | undefined>((best, event) =>
    !best || (priority[event.getAttribute('action') ?? ''] ?? 3)
      <= (priority[best.getAttribute('action') ?? ''] ?? 3) ? event : best, undefined);
}

function provenance(document: XMLDocument, element: Element, property: string): Pick<ElementInfo, 'action' | 'percentage'> {
  let container: Element | null = element;
  while (container && !container.hasAttribute('ID')) {
    container = container.parentElement;
  }
  if (!container) {
    return { action: 'unknown', percentage: null };
  }
  const index = element === container ? 1
    : Array.from(container.getElementsByTagNameNS(MODS_NS, element.localName)).indexOf(element) + 1;
  const assertions = children(document.documentElement, 'extension')
    .filter(extension => extension.getAttribute('type') === 'metakatProvenance')
    .flatMap(extension => Array.from(extension.getElementsByTagNameNS(PROVENANCE_NS, 'assertion')));
  const assertion = assertions.find(item => item.getAttribute('target') === `#${container.getAttribute('ID')}`
    && item.getAttribute('property') === property && Number(item.getAttribute('index') || 1) === index);
  const event = assertion ? selectedEvent(assertion) : undefined;
  const rawAction = event?.getAttribute('action');
  const action: ProvenanceAction = rawAction === 'annotate' || rawAction === 'extract'
    || rawAction === 'classify' || rawAction === 'import' ? rawAction : 'unknown';
  const raw = Array.from(event?.children ?? []).find(child => child.namespaceURI === PROVENANCE_NS
    && child.localName === 'confidence')?.textContent?.trim();
  const confidence = raw ? Number(raw) : NaN;
  return { action, percentage: (action === 'extract' || action === 'classify')
    && Number.isFinite(confidence) && confidence >= 0 && confidence <= 1 ? String(confidence) : null };
}

function fieldName(element: Element, model: string): ElementInfoType | undefined {
  const name = element.localName;
  if (name === 'namePart' && element.parentElement?.localName === 'name') {
    const role = element.parentElement.getElementsByTagNameNS(MODS_NS, 'roleTerm')[0]?.textContent?.trim();
    return (Object.entries(PERSON_ROLES).find(([, code]) => code === role)?.[0] as AddableModsField | undefined) ?? 'author';
  }
  if (name === 'start' || name === 'end') {
    if (element.parentElement?.localName === 'extent' && element.parentElement.getAttribute('unit') === 'pages') {
      return name === 'start' ? 'pageIndexStart' : 'pageIndexEnd';
    }
  }
  if (name === 'dateIssued' && element.getAttribute('point')) {
    return element.getAttribute('point') === 'start' ? 'startDate' : 'endDate';
  }
  const related = element.parentElement?.parentElement;
  if (element.parentElement?.localName === 'titleInfo' && related?.localName === 'relatedItem'
      && related.getAttribute('type') === 'series') {
    if (name === 'title') return 'seriesName';
    if (name === 'partNumber') return 'seriesNumber';
  }
  let origin: Element | null = element.parentElement;
  while (origin && origin.localName !== 'originInfo') origin = origin.parentElement;
  if (origin?.getAttribute('eventType') === 'manufacture') {
    if (name === 'placeTerm') return 'manufacturePlaceTerm';
    if (name === 'publisher') return 'manufacturePublisher';
  }
  if (name === 'identifier' && element.getAttribute('type') === 'uuid') {
    return 'uuid';
  }
  if (name === 'number' && element.parentElement?.localName === 'detail') {
    const type = element.parentElement.getAttribute('type');
    if (type === 'pageIndex') return 'pageIndex';
    if (type === 'pageNumber' || type === 'page number') return 'pageNumber';
  }
  if (model === 'page' && name === 'note' && element.parentElement?.localName === 'mods') return 'side';
  const fields: Readonly<Record<string, ElementInfoType>> = {
    title: 'title', subTitle: 'subTitle', partName: 'partName', partNumber: 'partNumber', genre: 'genre',
    abstract: 'abstrakt', edition: 'edition', dateIssued: 'dateIssued', publisher: 'publisher',
    placeTerm: 'placeTerm', topic: 'keywords',
  };
  return fields[name];
}

export function readModsMetadata(xml: string | null, model: string): ModsMetadataRow[] {
  const document = parseMods(xml);
  const rows: ModsMetadataRow[] = [];
  const add = (element: Element, path: readonly number[], attribute?: string, field = fieldName(element, model)) => {
    const value = attribute ? element.getAttribute(attribute) : element.textContent;
    rows.push({ id: `${path.join('.')}${attribute ? `@${attribute}` : ''}`, path, attribute,
      field, label: attribute || element.localName, originalValue: value, editedValue: value,
      edited: false, readOnly: field === 'uuid', ...provenance(document, element, attribute || element.localName) });
  };
  const visit = (element: Element, path: readonly number[]) => {
    if (element.namespaceURI !== MODS_NS || element.localName === 'extension') return;
    if (element.localName === 'roleTerm') return;
    if (model === 'page' && element.hasAttribute('type')
        && (element.localName === 'genre' || element.localName === 'part')
        && element.parentElement === document.documentElement) {
      add(element, path, 'type', 'pageType');
    }
    if (element.children.length === 0 && element !== document.documentElement) add(element, path);
    Array.from(element.children).forEach((child, index) => visit(child, [...path, index]));
  };
  visit(document.documentElement, []);
  const defaults: readonly ElementInfoType[] = model === 'page'
    ? ['pageIndex', 'pageNumber', 'pageType', 'side', 'genre'] : ['title'];
  for (const field of defaults) {
    if (!rows.some(row => row.field === field)) {
      rows.push({ id: `new-${field}`, field, label: field, path: null, edited: false,
        originalValue: null, editedValue: null, readOnly: false, action: 'unknown', percentage: null });
    }
  }
  return rows;
}

function child(parent: Element, name: string): Element {
  const existing = children(parent, name)[0];
  if (existing) return existing;
  const created = parent.ownerDocument.createElementNS(MODS_NS, `mods:${name}`);
  parent.appendChild(created);
  return created;
}

function createField(document: XMLDocument, field: ElementInfoType | undefined, repeat = false): { element: Element; attribute?: string } {
  const root = document.documentElement;
  if (field === 'pageIndex' || field === 'pageNumber') {
    const part = child(root, 'part');
    let detail = children(part, 'detail').find(element => element.getAttribute('type') === field);
    if (!detail) {
      detail = document.createElementNS(MODS_NS, 'mods:detail');
      detail.setAttribute('type', field);
      part.appendChild(detail);
    }
    return { element: child(detail, 'number') };
  }
  if (field === 'pageType') {
    const genre = child(root, 'genre');
    if (!genre.textContent) genre.textContent = 'page';
    return { element: genre, attribute: 'type' };
  }
  if (field === 'genre' && repeat) {
    const genre = document.createElementNS(MODS_NS, 'mods:genre');
    root.appendChild(genre);
    return { element: genre };
  }
  if (field === 'genre' || field === 'side') return { element: child(root, field === 'side' ? 'note' : 'genre') };
  if (!field || field === 'uuid') throw new Error('Unsupported MODS field');
  const append = (parent: Element, name: string) => {
    const created = document.createElementNS(MODS_NS, `mods:${name}`);
    parent.appendChild(created);
    return created;
  };
  const leaf = (parent: Element, name: string) => repeat ? append(parent, name) : child(parent, name);
  if (['title', 'subTitle', 'partName', 'partNumber'].includes(field)) {
    const titleInfo = field === 'title' && repeat ? append(root, 'titleInfo') : child(root, 'titleInfo');
    return { element: leaf(titleInfo, field) };
  }
  const role = PERSON_ROLES[field];
  if (role) {
    const name = append(root, 'name');
    name.setAttribute('type', 'personal');
    const value = append(name, 'namePart');
    const term = append(append(name, 'role'), 'roleTerm');
    term.setAttribute('type', 'code');
    term.setAttribute('authority', 'marcrelator');
    term.textContent = role;
    return { element: value };
  }
  if (field === 'abstrakt') return { element: leaf(root, 'abstract') };
  if (field === 'keywords') return { element: leaf(child(root, 'subject'), 'topic') };
  if (field === 'seriesName' || field === 'seriesNumber') {
    let series = children(root, 'relatedItem').find(item => item.getAttribute('type') === 'series');
    if (!series || (repeat && field === 'seriesName')) {
      series = append(root, 'relatedItem');
      series.setAttribute('type', 'series');
    }
    return { element: leaf(child(series, 'titleInfo'), field === 'seriesName' ? 'title' : 'partNumber') };
  }
  if (field === 'pageIndexStart' || field === 'pageIndexEnd') {
    const part = child(root, 'part');
    let extent = children(part, 'extent').find(item => item.getAttribute('unit') === 'pages');
    if (!extent) {
      extent = append(part, 'extent');
      extent.setAttribute('unit', 'pages');
    }
    const name = field === 'pageIndexStart' ? 'start' : 'end';
    const value = child(extent, name);
    if (name === 'start') extent.insertBefore(value, extent.firstChild);
    return { element: value };
  }
  const manufacture = field === 'manufacturePlaceTerm' || field === 'manufacturePublisher';
  let origin = children(root, 'originInfo').find(item => manufacture
    ? item.getAttribute('eventType') === 'manufacture' : item.getAttribute('eventType') !== 'manufacture');
  if (!origin) {
    origin = append(root, 'originInfo');
    if (manufacture) origin.setAttribute('eventType', 'manufacture');
  }
  if (field === 'placeTerm' || field === 'manufacturePlaceTerm') {
    const place = repeat ? append(origin, 'place') : child(origin, 'place');
    const value = child(place, 'placeTerm');
    value.setAttribute('type', 'text');
    return { element: value };
  }
  if (field === 'startDate' || field === 'endDate') {
    const point = field === 'startDate' ? 'start' : 'end';
    let value = children(origin, 'dateIssued').find(item => item.getAttribute('point') === point);
    if (!value || repeat) value = append(origin, 'dateIssued');
    value.setAttribute('point', point);
    return { element: value };
  }
  if (['publisher', 'manufacturePublisher', 'edition', 'dateIssued'].includes(field)) {
    if (field === 'dateIssued') {
      const current = children(origin, 'dateIssued').find(item => !item.hasAttribute('point'));
      return { element: !repeat && current ? current : append(origin, 'dateIssued') };
    }
    return { element: leaf(origin, field === 'manufacturePublisher' ? 'publisher' : field) };
  }
  throw new Error(`Unsupported MODS field: ${field}`);
}

export function writeModsMetadata(xml: string | null, rows: readonly ModsMetadataRow[]): string {
  const document = parseMods(xml);
  // Resolve paths before removals or insertions can shift sibling indices.
  const edits = rows.filter(row => row.edited && !row.readOnly).map(row => {
    let element: Element | undefined = document.documentElement;
    if (row.path) {
      for (const index of row.path) element = element?.children.item(index) ?? undefined;
    } else {
      element = undefined;
    }
    return { row, element };
  });
  for (const { row, element: existing } of edits) {
    if (!existing && row.editedValue === null) continue;
    const target = existing ? { element: existing, attribute: row.attribute } : createField(document, row.field, row.repeat);
    if (row.editedValue === null) {
      if (target.attribute) target.element.removeAttribute(target.attribute);
      else {
        const parent = target.element.parentElement;
        target.element.remove();
        // Remove wrappers that require content, without touching unrelated metadata.
        let emptyParent = parent;
        while (emptyParent && !emptyParent.children.length
            && ['detail', 'place', 'originInfo', 'subject'].includes(emptyParent.localName)) {
          const ancestor = emptyParent.parentElement;
          emptyParent.remove();
          emptyParent = ancestor;
        }
        if (parent?.localName === 'name' && Array.from(parent.children).every(item => item.localName === 'role')) {
          parent.remove();
        }
      }
    } else if (target.attribute) target.element.setAttribute(target.attribute, row.editedValue ?? '');
    else target.element.textContent = row.editedValue ?? '';
  }
  return new XMLSerializer().serializeToString(document);
}
