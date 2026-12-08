import { NdkDefinition, NdkStep } from './ndk-definition';

export const MODS_NAMESPACE = 'http://www.loc.gov/mods/v3';
const XMLNS = 'http://www.w3.org/2000/xmlns/';
const XLINK = 'http://www.w3.org/1999/xlink';
const PROVENANCE = 'https://github.com/DCGM/MetaKat/ns/provenance/1.0';

export interface NdkBinding {
  id: string;
  parentId: string;
  definition: NdkDefinition;
  targetId?: string;
}
export type NdkOperation = { kind: 'value'; id: string; value: string }
  | { kind: 'add'; parentId: string; definition: NdkDefinition }
  | { kind: 'remove' | 'restore' | 'reset'; id: string };

function parse(xml: string | null): XMLDocument {
  if (xml && /<!DOCTYPE/i.test(xml)) throw new Error('MODS nesmí obsahovat DOCTYPE.');
  const document = new DOMParser().parseFromString(xml || `<mods xmlns="${MODS_NAMESPACE}"/>`, 'application/xml');
  if (document.getElementsByTagName('parsererror').length || document.documentElement.namespaceURI !== MODS_NAMESPACE
      || document.documentElement.localName !== 'mods') throw new Error('Neplatný dokument MODS XML.');
  return document;
}
function elements(parent: Element, step: NdkStep): Element[] {
  return Array.from(parent.children).filter(element => element.namespaceURI === MODS_NAMESPACE
    && element.localName === step.name && Object.entries(step.attributes ?? {}).every(([name, value]) =>
      element.getAttribute(name) === value || (value === 'pageNumber' && element.getAttribute(name) === 'page number')));
}
function find(parent: Element, path: readonly NdkStep[]): Element[] {
  return path.reduce<Element[]>((parents, step) => parents.flatMap(parent => elements(parent, step)), [parent]);
}
function text(element: Element): string {
  const value = Array.from(element.childNodes).filter(node => node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE)
    .map(node => node.nodeValue ?? '').join('');
  return value.trim() ? value : '';
}
function attribute(element: Element, name: string): string | null {
  return name.startsWith('xlink:') ? element.getAttributeNS(XLINK, name.slice(6)) : element.getAttribute(name);
}
function setAttribute(element: Element, name: string, value: string): void {
  if (name.startsWith('xlink:')) {
    if (value) element.setAttributeNS(XLINK, name, value);
    else element.removeAttributeNS(XLINK, name.slice(6));
  } else if (value) element.setAttribute(name, value);
  else element.removeAttribute(name);
}
function setText(element: Element, value: string): void {
  for (const node of Array.from(element.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE) element.removeChild(node);
  }
  if (value) element.insertBefore(element.ownerDocument.createTextNode(value), element.firstChild);
}

/** An immutable editing snapshot. Only the addressed MODS node is changed. */
export class NdkDocument {
  private readonly ids = new Map<Element, string>();
  private readonly nodes = new Map<string, Element>();
  private readonly bindings = new Map<string, NdkBinding>();
  private readonly removed = new Set<string>();
  private readonly added = new Set<string>();
  private nextId = 0;
  private readonly original: XMLDocument;
  private readonly originalNodes = new Map<string, Element>();
  readonly document: XMLDocument;

  constructor(xml: string | null) {
    this.document = parse(xml);
    this.original = this.document.cloneNode(true) as XMLDocument;
    const visit = (element: Element, original: Element) => {
      const id = element === this.document.documentElement ? 'root' : `n${++this.nextId}`;
      this.ids.set(element, id); this.nodes.set(id, element); this.originalNodes.set(id, original);
      Array.from(element.children).forEach((child, index) => visit(child, original.children[index]));
    };
    visit(this.document.documentElement, this.original.documentElement);
  }

  private copy(): NdkDocument {
    const result = new NdkDocument(new XMLSerializer().serializeToString(this.document));
    // Keep element identities across edits, including nested and repeated occurrences.
    result.ids.clear(); result.nodes.clear(); result.originalNodes.clear();
    const visit = (source: Element, target: Element) => {
      const id = this.ids.get(source)!;
      result.ids.set(target, id); result.nodes.set(id, target);
      Array.from(source.children).forEach((child, index) => visit(child, target.children[index]));
    };
    visit(this.document.documentElement, result.document.documentElement);
    Object.defineProperty(result, 'original', { value: this.original });
    for (const [id, node] of this.originalNodes) result.originalNodes.set(id, node);
    for (const [id, binding] of this.bindings) result.bindings.set(id, { ...binding });
    for (const id of this.removed) result.removed.add(id);
    for (const id of this.added) result.added.add(id);
    result.nextId = this.nextId;
    return result;
  }

  instances(definition: NdkDefinition, parentId = 'root'): NdkBinding[] {
    const context = this.context(parentId);
    let matches = context ? find(context, definition.path) : [];
    if (definition.id === 'page/pageType' && context) {
      const part = elements(context, { name: 'part' }).find(element => element.hasAttribute('type'));
      if (part) matches = [part];
    }
    const create = (target?: Element): NdkBinding => {
      const targetId = target ? this.ids.get(target)! : undefined;
      const prior = Array.from(this.bindings.values()).find(binding => binding.parentId === parentId
        && binding.definition.id === definition.id && binding.targetId === targetId);
      if (prior) { prior.definition = definition; return prior; }
      const id = `${parentId}|${definition.id}|${targetId ?? 'new'}`;
      const existing = this.bindings.get(id);
      if (existing) { existing.definition = definition; return existing; }
      const binding = { id, parentId, definition, targetId };
      this.bindings.set(id, binding);
      return binding;
    };
    return matches.length ? matches.map(target => create(target)) : [create()];
  }

  value(binding: NdkBinding): string {
    const target = binding.targetId ? this.nodes.get(binding.targetId) : undefined;
    if (!target) return binding.definition.defaultValue ?? '';
    return binding.definition.kind === 'attribute'
      ? attribute(target, binding.definition.attribute!) ?? binding.definition.defaultValue ?? '' : text(target);
  }

  originalValue(binding: NdkBinding): string {
    const node = binding.targetId ? this.originalNodes.get(binding.targetId) : undefined;
    return node ? binding.definition.kind === 'attribute' ? attribute(node, binding.definition.attribute!) ?? '' : text(node) : '';
  }

  isRemoved(binding: NdkBinding): boolean {
    return this.removed.has(binding.id);
  }

  exists(binding: NdkBinding): boolean { return binding.targetId !== undefined; }

  changed(binding: NdkBinding): boolean {
    const node = binding.targetId ? this.nodes.get(binding.targetId) : undefined;
    const value = node ? binding.definition.kind === 'attribute' ? attribute(node, binding.definition.attribute!) ?? '' : text(node) : '';
    return this.isRemoved(binding) || value !== this.originalValue(binding);
  }

  locked(binding: NdkBinding): boolean {
    const node = binding.targetId ? this.nodes.get(binding.targetId) : undefined;
    const original = binding.targetId ? this.originalNodes.get(binding.targetId) : undefined;
    return !!node && node.localName === 'identifier' && original?.getAttribute('type') === 'uuid';
  }

  private provenanceEvents(binding: NdkBinding): { events: Element[]; selected?: string | null } {
    const target = binding.targetId ? this.nodes.get(binding.targetId) : undefined;
    if (!target) return { events: [] };
    let container: Element | null = target;
    while (container && !container.hasAttribute('ID')) container = container.parentElement;
    if (!container) return { events: [] };
    const index = container === target ? 1
      : Array.from(container.getElementsByTagNameNS(MODS_NAMESPACE, target.localName)).indexOf(target) + 1;
    const property = binding.definition.kind === 'attribute' ? binding.definition.attribute : target.localName;
    const assertions = elements(this.document.documentElement, { name: 'extension', attributes: { type: 'metakatProvenance' } })
      .flatMap(extension => Array.from(extension.getElementsByTagNameNS(PROVENANCE, 'assertion')));
    const assertion = assertions.find(node => node.getAttribute('target') === `#${container!.getAttribute('ID')}`
      && node.getAttribute('property') === property && Number(node.getAttribute('index') || 1) === index);
    const events = assertion ? Array.from(assertion.children).filter(node => node.namespaceURI === PROVENANCE && node.localName === 'event') : [];
    const selected = assertion?.getAttribute('selectedEvent');
    return { events, selected };
  }

  provenanceValues(binding: NdkBinding): readonly { action: string; value: string }[] {
    return this.provenanceEvents(binding).events.flatMap(event => {
      const observed = Array.from(event.children).find(node => node.namespaceURI === PROVENANCE && node.localName === 'observedValue');
      return observed ? [{ action: event.getAttribute('action') ?? 'unknown', value: observed.textContent ?? '' }] : [];
    });
  }

  provenance(binding: NdkBinding): { action: string; confidence: number | null; eventId?: string } {
    const { events, selected } = this.provenanceEvents(binding);
    const ranks: Record<string, number> = { annotate: 0, extract: 1, classify: 1, import: 2 };
    const event = selected?.trim() ? events.find(node => node.getAttribute('id') === selected)
      : events.reduce<Element | undefined>((best, node) => !best || (ranks[node.getAttribute('action') ?? ''] ?? 3)
        <= (ranks[best.getAttribute('action') ?? ''] ?? 3) ? node : best, undefined);
    const rawAction = event?.getAttribute('action') ?? 'unknown';
    const action = ['annotate','extract','classify','import'].includes(rawAction) ? rawAction : 'unknown';
    const raw = event?.getElementsByTagNameNS(PROVENANCE, 'confidence')[0]?.textContent?.trim();
    const score = raw ? Number(raw) : NaN;
    return { action, eventId: event?.getAttribute('id') ?? undefined, confidence: (action === 'extract' || action === 'classify') && Number.isFinite(score) && score >= 0 && score <= 1 ? score : null };
  }

  apply(operation: NdkOperation): NdkDocument {
    const result = this.copy();
    if (operation.kind === 'add') {
      const parent = result.context(operation.parentId, true)!;
      const target = result.createPath(parent, operation.definition, true);
      const id = `n${++result.nextId}`;
      result.ids.set(target, id); result.nodes.set(id, target); result.added.add(id);
      return result;
    }
    const binding = result.bindings.get(operation.id);
    if (!binding || result.locked(binding)) return result;
    if (operation.kind === 'remove') { result.removed.add(operation.id); return result; }
    if (operation.kind === 'restore') { result.removed.delete(operation.id); return result; }
    const target = result.resolve(binding);
    const value = operation.kind === 'value' ? operation.value : result.originalValue(binding);
    if (binding.definition.kind === 'attribute') setAttribute(target, binding.definition.attribute!, value);
    else setText(target, value);
    return result;
  }

  private context(id: string, materialize = false): Element | undefined {
    if (id === 'root') return this.document.documentElement;
    const binding = this.bindings.get(id);
    if (!binding) return undefined;
    if (binding.targetId) return this.nodes.get(binding.targetId);
    return materialize ? this.resolve(binding) : undefined;
  }

  private resolve(binding: NdkBinding): Element {
    if (binding.targetId) return this.nodes.get(binding.targetId)!;
    const parent = this.context(binding.parentId, true)!;
    const target = this.createPath(parent, binding.definition, false);
    let id = this.ids.get(target);
    if (!id) { id = `n${++this.nextId}`; this.ids.set(target, id); this.nodes.set(id, target); this.added.add(id); }
    binding.targetId = id;
    return target;
  }

  private createPath(parent: Element, definition: NdkDefinition, forceLast: boolean): Element {
    let context = parent;
    for (const [index, step] of definition.path.entries()) {
      let next = forceLast && index === definition.path.length - 1 ? undefined : elements(context, step)[0];
      if (!next) {
        next = this.document.createElementNS(MODS_NAMESPACE, `mods:${step.name}`);
        for (const [name, value] of Object.entries(step.attributes ?? {})) setAttribute(next, name, value);
        const order: Readonly<Record<string, readonly string[]>> = {
          location: ['physicalLocation','shelfLocator','url','holdingSimple','holdingExternal'],
          extent: ['start','end','total','list'],
        };
        const sequence = order[context.localName];
        const before = sequence ? Array.from(context.children).find(child => sequence.indexOf(child.localName) > sequence.indexOf(step.name)) : undefined;
        context.insertBefore(next, before ?? null);
        const id = `n${++this.nextId}`; this.ids.set(next, id); this.nodes.set(id, next); this.added.add(id);
      }
      context = next;
    }
    for (const [name, value] of Object.entries(definition.defaultAttributes ?? {})) {
      if (!context.hasAttribute(name)) setAttribute(context, name, value);
    }
    for (const child of definition.children ?? []) {
      if (child.kind === 'attribute' && !child.path.length && child.defaultValue && !context.hasAttribute(child.attribute!)) {
        setAttribute(context, child.attribute!, child.defaultValue);
      }
    }
    return context;
  }

  visibleInSimpleForm(binding: NdkBinding): boolean {
    if (this.changed(binding) || this.isRemoved(binding)) return true;
    const definition = binding.definition;
    if (definition.kind !== 'attribute' && definition.usage === 'M') return true;
    const target = binding.targetId ? this.nodes.get(binding.targetId) : undefined;
    if (definition.kind === 'attribute') return !!target && attribute(target, definition.attribute!) !== null;
    if (target) return true;
    return (binding.definition.children ?? []).some(child =>
      this.instances(child, binding.id).some(instance => this.visibleInSimpleForm(instance)));
  }

  // Saving a draft validates edited fields, including fields in newly materialized groups.
  // Required fields are checked only for full validation, not when saving a draft.
  valid(definitions: readonly NdkDefinition[], parentId = 'root', mode: 'all' | 'changes' | 'values' = 'all'): boolean {
    for (const definition of definitions) {
      for (const binding of this.instances(definition, parentId)) {
        if (this.isRemoved(binding)) continue;
        if (definition.kind === 'group') {
          if (this.exists(binding) && !this.valid(definition.children ?? [], binding.id, mode)) return false;
          continue;
        }
        if (mode === 'changes' && !this.changed(binding)) continue;
        if (mode === 'all' && definition.required && !this.value(binding).trim()) return false;
        if (definition.id === 'page/pageIndex' && this.value(binding) && !/^[1-9]\d*$/.test(this.value(binding))) return false;
      }
    }
    return true;
  }

  serialize(): string {
    const result = this.copy();
    const affectedAncestors = new Set<string>();
    for (const id of result.removed) {
      const binding = result.bindings.get(id);
      if (!binding?.targetId) continue;
      const target = result.nodes.get(binding.targetId);
      if (!target) continue;
      let ancestor = target.parentElement;
      while (ancestor) {
        const ancestorId = result.ids.get(ancestor);
        if (ancestorId) affectedAncestors.add(ancestorId);
        ancestor = ancestor.parentElement;
      }
      if (binding.definition.kind === 'attribute') setAttribute(target, binding.definition.attribute!, '');
      else if (!binding.definition.path.length) setText(target, '');
      else target.remove();
    }
    const prune = (element: Element) => {
      for (const child of Array.from(element.children)) prune(child);
      const id = result.ids.get(element);
      if (element === result.document.documentElement || element.namespaceURI !== MODS_NAMESPACE) return;
      if (id && result.added.has(id) && !element.children.length && !text(element)
          && (Array.from(element.attributes).every(attribute => attribute.namespaceURI === XMLNS)
            || ['place','originInfo','subject','detail'].includes(element.localName))) element.remove();
      else if (id && affectedAncestors.has(id) && !element.children.length && !text(element)
          && ['place','originInfo','subject','detail'].includes(element.localName)) element.remove();
    };
    prune(result.document.documentElement);
    return new XMLSerializer().serializeToString(result.document);
  }

  get dirty(): boolean {
    return !parse(this.serialize()).documentElement.isEqualNode(this.original.documentElement);
  }
}
