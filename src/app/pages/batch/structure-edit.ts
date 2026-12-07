import { StructureElement } from '../../services/metacheck-api.service';

export function canMoveStructure(nodes: readonly StructureElement[], id: string, parentId: string, index?: ReadonlyMap<string, StructureElement>): boolean {
  const byId = index ?? new Map(nodes.map(node => [node.id, node]));
  const node = byId.get(id);
  const parent = byId.get(parentId);
  if (!node?.parent_id || !parent || node.parent_id === parentId || !parent.allowedChildren?.includes(node.type)) return false;
  if (node.type === 'volume' && parent.type === 'title' && node.hierarchy && parent.hierarchy
      && (node.hierarchy === 'periodical') !== (parent.hierarchy === 'periodical')) return false;
  const seen = new Set<string>();
  let current: StructureElement | undefined = parent;
  while (current) {
    if (current.id === id || seen.has(current.id)) return false;
    seen.add(current.id);
    current = current.parent_id ? byId.get(current.parent_id) : undefined;
  }
  return true;
}

export function moveStructure(nodes: readonly StructureElement[], id: string, parentId: string): readonly StructureElement[] {
  if (!canMoveStructure(nodes, id, parentId)) return nodes;
  const node = nodes.find(node => node.id === id)!;
  return [...nodes.filter(node => node.id !== id), { ...node, parent_id: parentId }];
}

export function reorderStructure(nodes: readonly StructureElement[], id: string, direction: -1 | 1): readonly StructureElement[] {
  const node = nodes.find(node => node.id === id);
  if (!node) return nodes;
  const siblings = nodes.filter(item => item.parent_id === node.parent_id);
  const neighbor = siblings[siblings.findIndex(item => item.id === id) + direction];
  if (!neighbor) return nodes;
  const result = [...nodes];
  const from = result.findIndex(item => item.id === id);
  const to = result.findIndex(item => item.id === neighbor.id);
  [result[from], result[to]] = [result[to], result[from]];
  return result;
}

export function canDeleteStructure(nodes: readonly StructureElement[], id: string): boolean {
  const node = nodes.find(node => node.id === id);
  const parent = nodes.find(item => item.id === node?.parent_id);
  return !!node?.canDelete && node.type !== 'page' && !!parent && nodes
    .filter(item => item.parent_id === id).every(child => parent.allowedChildren?.includes(child.type));
}

export function deleteStructure(nodes: readonly StructureElement[], id: string): readonly StructureElement[] {
  if (!canDeleteStructure(nodes, id)) return nodes;
  const parentId = nodes.find(node => node.id === id)!.parent_id;
  return nodes.filter(node => node.id !== id).map(node => node.parent_id === id ? { ...node, parent_id: parentId } : node);
}

export type StructureDropPosition = 'before' | 'inside' | 'after';

export function dropStructure(nodes: readonly StructureElement[], id: string, targetId: string, position: StructureDropPosition): readonly StructureElement[] {
  if (id === targetId) return nodes;
  const node = nodes.find(node => node.id === id);
  const target = nodes.find(node => node.id === targetId);
  if (!node?.parent_id || !target) return nodes;
  if (position === 'inside') return moveStructure(nodes, id, targetId);
  const parentId = target.parent_id;
  if (!parentId || (parentId !== node.parent_id && !canMoveStructure(nodes, id, parentId))) return nodes;
  const remaining = nodes.filter(item => item.id !== id);
  const index = remaining.findIndex(item => item.id === targetId) + (position === 'after' ? 1 : 0);
  const result = [...remaining.slice(0, index), { ...node, parent_id: parentId }, ...remaining.slice(index)];
  return structureDraftSignature(result) === structureDraftSignature(nodes) ? nodes : result;
}

export function structureDraftSignature(nodes: readonly StructureElement[]): string {
  return JSON.stringify(nodes.map(node => [node.id, node.type, node.parent_id, node.title ?? null]));
}

/** Local rules for newly-created draft nodes; API remains authoritative on save. */
export function withDraftRules(nodes: readonly StructureElement[]): readonly StructureElement[] {
  const byId = new Map(nodes.map(node => [node.id, node]));
  function hierarchy(node: StructureElement): string {
    let current: StructureElement | undefined = node;
    const seen = new Set<string>();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      if (current.hierarchy) return current.hierarchy;
      if (current.type === 'issue') return 'periodical';
      current = current.parent_id ? byId.get(current.parent_id) : undefined;
    }
    if (nodes.some(child => child.parent_id === node.id && child.type === 'issue')) return 'periodical';
    if (node.type === 'title' && nodes.some(child => child.parent_id === node.id && child.type === 'volume')) return 'multipart';
    return 'monograph';
  }
  return nodes.map(node => {
    let allowedChildren: readonly string[];
    switch (node.type) {
      case 'title': allowedChildren = ['periodical','multipart'].includes(hierarchy(node)) ? ['volume'] : ['supplement','chapter','page']; break;
      case 'volume': allowedChildren = hierarchy(node) === 'periodical' ? ['issue','supplement'] : ['supplement','chapter','page']; break;
      case 'issue': allowedChildren = ['supplement','article','page']; break;
      case 'supplement': allowedChildren = hierarchy(node) === 'periodical' ? ['article','page'] : ['chapter','page']; break;
      default: allowedChildren = node.allowedChildren ?? [];
    }
    return { ...node, allowedChildren, canDelete: node.type !== 'page' && node.parent_id !== null };
  });
}

/** Resolve a page selection in full tree order, independent of click order or collapsed branches. */
function orderedPageGroup(nodes: readonly StructureElement[], ids: readonly string[]): readonly StructureElement[] | null {
  const chosen = new Set(ids);
  const index = new Map(nodes.map(node => [node.id, node]));
  if (!ids.length || chosen.size !== ids.length || ids.some(id => index.get(id)?.type !== 'page' || !index.get(id)?.parent_id)) return null;
  const children = new Map<string, StructureElement[]>();
  for (const node of nodes) {
    if (!node.parent_id) continue;
    const siblings = children.get(node.parent_id) ?? [];
    siblings.push(node);
    children.set(node.parent_id, siblings);
  }
  const result: StructureElement[] = [];
  const visited = new Set<string>();
  const visit = (first: StructureElement) => {
    const stack = [first];
    while (stack.length) {
      const current = stack.pop()!;
      if (visited.has(current.id)) continue;
      visited.add(current.id);
      if (chosen.has(current.id)) result.push(current);
      const descendants = children.get(current.id) ?? [];
      for (let i = descendants.length - 1; i >= 0; i--) stack.push(descendants[i]);
    }
  };
  nodes.filter(node => !node.parent_id || !index.has(node.parent_id)).forEach(visit);
  nodes.forEach(visit);
  return result;
}

/** Move all selected pages atomically as one consecutive block; reject invalid targets as a whole. */
export function dropStructureGroup(nodes: readonly StructureElement[], ids: readonly string[], targetId: string, position: StructureDropPosition): readonly StructureElement[] {
  if (ids.length === 1) return dropStructure(nodes, ids[0], targetId, position);
  const group = orderedPageGroup(nodes, ids);
  const chosen = new Set(ids);
  const index = new Map(nodes.map(node => [node.id, node]));
  const target = index.get(targetId);
  if (!group || !target || chosen.has(targetId)) return nodes;
  const parentId = position === 'inside' ? targetId : target.parent_id;
  const parent = parentId ? index.get(parentId) : undefined;
  if (!parent || chosen.has(parent.id) || !parent.allowedChildren?.includes('page')) return nodes;
  if (group.some(page => page.parent_id !== parent.id && !canMoveStructure(nodes, page.id, parent.id, index))) return nodes;
  const remaining = nodes.filter(node => !chosen.has(node.id));
  const insertion = position === 'inside' ? remaining.length
    : remaining.findIndex(node => node.id === targetId) + (position === 'after' ? 1 : 0);
  const moved = group.map(node => ({ ...node, parent_id: parent.id }));
  const result = [...remaining.slice(0, insertion), ...moved, ...remaining.slice(insertion)];
  return structureDraftSignature(result) === structureDraftSignature(nodes) ? nodes : result;
}

export function reorderStructureGroup(nodes: readonly StructureElement[], ids: readonly string[], direction: -1 | 1): readonly StructureElement[] {
  if (ids.length === 1) return reorderStructure(nodes, ids[0], direction);
  const group = orderedPageGroup(nodes, ids);
  if (!group || group.some(node => node.parent_id !== group[0].parent_id)) return nodes;
  const siblings = nodes.filter(node => node.parent_id === group[0].parent_id);
  const edge = direction < 0 ? group[0] : group[group.length - 1];
  const neighbor = siblings[siblings.findIndex(node => node.id === edge.id) + direction];
  return neighbor ? dropStructureGroup(nodes, ids, neighbor.id, direction < 0 ? 'before' : 'after') : nodes;
}
