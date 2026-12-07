import { NdkModel } from './ndk-profile';

const MODS_NS = 'http://www.loc.gov/mods/v3';
const clean = (value: string | null | undefined) => value?.replace(/\s+/g, ' ').trim() ?? '';
const children = (parent: Element | undefined, name: string) => Array.from(parent?.children ?? [])
  .filter(child => child.namespaceURI === MODS_NS && child.localName === name);
const value = (parent: Element | undefined, name: string) => clean(children(parent, name)[0]?.textContent);

/** ProArc NdkMapper/MapperUtils and the model-specific createObjectLabel overrides. */
export function proarcObjectLabel(xml: string | null, model: NdkModel | null): string {
  if (!xml || /<!DOCTYPE/i.test(xml)) return '';
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  const root = document.documentElement;
  if (root.namespaceURI !== MODS_NS || root.localName !== 'mods' || document.getElementsByTagName('parsererror').length) return '';
  const titles = children(root, 'titleInfo');
  const mainTitle = titles.find(title => !clean(title.getAttribute('type')));
  const partNumber = value(titles[0], 'partNumber');
  const partName = value(titles[0], 'partName');
  const dates = children(root, 'originInfo').map(origin => children(origin, 'dateIssued')[0]);
  const titleString = (title: Element | undefined) => {
    let result = [value(title, 'nonSort'), value(title, 'title')].filter(Boolean).join(' ');
    for (const [field, separator] of [['subTitle', ': '], ['partNumber', '. '], ['partName', '. ']]) {
      const part = value(title, field);
      if (part) result += (result ? separator : '') + part;
    }
    return result;
  };
  let label: string;
  switch (model) {
    case 'ndkperiodicalvolume':
      label = [clean(dates[0]?.textContent), partNumber].filter(Boolean).join(', ');
      break;
    case 'ndkperiodicalissue': {
      const date = dates.find(date => date && !date.hasAttribute('point'))
        ?? dates.find(date => date?.getAttribute('point') === 'start');
      const issued = clean(date?.textContent);
      label = partNumber || issued ? `${partNumber || '?'}, ${issued || '?'}` : '';
      break;
    }
    case 'ndkmonographsupplement':
      label = [partNumber, partName].filter(Boolean).join(', ') || titleString(titles[0]);
      break;
    case 'ndkperiodicalsupplement':
      label = [value(mainTitle, 'title'), partName].filter(Boolean).join(': ');
      break;
    default:
      label = titleString(mainTitle);
  }
  return label.slice(0, 2000);
}

export function proarcPageLabel(number: string | null | undefined, type: string | null | undefined,
  translateType: (type: string) => string): string {
  const pageNumber = clean(number);
  const pageType = clean(type);
  if (!pageNumber && (!pageType || pageType.toLowerCase() === 'normalpage')) return '';
  return [pageNumber || '?', pageType && pageType.toLowerCase() !== 'normalpage' ? translateType(pageType) : '']
    .filter(Boolean).join(', ');
}
