import { StructureElement } from '../../services/metacheck-api.service';
import { NDK_MODEL_TEMPLATES } from './ndk-models.generated';

export type NdkModel = keyof typeof NDK_MODEL_TEMPLATES | 'page';

const aliases: Readonly<Record<string, NdkModel>> = {
  ndkpage: 'page',
  ndkperiodicaltitle: 'ndkperiodical',
  periodical: 'ndkperiodical',
  periodicalvolume: 'ndkperiodicalvolume',
  periodicalitem: 'ndkperiodicalissue',
  monograph: 'ndkmonographvolume',
  monographtitle: 'ndkmonographtitle',
  monographunit: 'ndkmonographunit',
  issue: 'ndkperiodicalissue',
  article: 'ndkarticle',
  chapter: 'ndkchapter',
  map: 'ndkmap',
  graphic: 'ndkgraphic',
  picture: 'ndkpicture',
  sheetmusic: 'ndksheetmusic',
};

export function resolveNdkModel(model: string, hierarchy?: string | null): NdkModel | null {
  const name = model.trim().toLowerCase().replace(/^model:/, '');
  if (name === 'page') return 'page';
  if (Object.hasOwn(NDK_MODEL_TEMPLATES, name)) return name as keyof typeof NDK_MODEL_TEMPLATES;
  if (Object.hasOwn(aliases, name)) return aliases[name];
  switch (name) {
    case 'title':
      switch (hierarchy) {
        case 'periodical': return 'ndkperiodical';
        case 'multipart': return 'ndkmonographtitle';
        case null: case undefined: case 'monograph': return 'ndkmonographvolume';
        default: return null;
      }
    case 'volume':
      switch (hierarchy) {
        case 'periodical': return 'ndkperiodicalvolume';
        case 'multipart': return 'ndkmonographunit';
        case null: case undefined: case 'monograph': return 'ndkmonographvolume';
        default: return null;
      }
    case 'unit': return 'ndkmonographunit';
    case 'supplement':
      if (hierarchy === 'periodical') return 'ndkperiodicalsupplement';
      if (hierarchy == null || hierarchy === 'monograph' || hierarchy === 'multipart') return 'ndkmonographsupplement';
      return null;
    default: return null;
  }
}

/** Structure IDs may include the uuid: prefix used by the object API. */
export function ndkObjectContext(uuid: string, model: string, elements: readonly StructureElement[]): {
  model: string; hierarchy: string | null;
} {
  const id = (value: string) => value.replace(/^uuid:/, '');
  const byId = new Map(elements.map(node => [id(node.id), node]));
  const node = byId.get(id(uuid));
  let current = node;
  const seen = new Set<string>();
  let inferred: string | null = null;
  while (current && !seen.has(id(current.id))) {
    const currentId = id(current.id);
    seen.add(currentId);
    if (current.hierarchy) return { model, hierarchy: current.hierarchy };
    if (current.type === 'issue') inferred = 'periodical';
    if (current.type === 'title' && elements.some(child => child.parent_id && id(child.parent_id) === currentId && child.type === 'volume')) {
      inferred ??= 'multipart';
    }
    current = current.parent_id ? byId.get(id(current.parent_id)) : undefined;
  }
  if (node && elements.some(child => child.parent_id && id(child.parent_id) === id(node.id) && child.type === 'issue')) inferred = 'periodical';
  return { model, hierarchy: inferred };
}
