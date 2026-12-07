import { canMoveStructure, moveStructure, reorderStructure, canDeleteStructure, deleteStructure, dropStructure, dropStructureGroup, reorderStructureGroup, withDraftRules } from './structure-edit';
import { StructureElement } from '../../services/metacheck-api.service';

const nodes: readonly StructureElement[] = [
  { id: 'root', type: 'volume', parent_id: null, allowedChildren: ['supplement','chapter','page'], canDelete: false },
  { id: 'folder', type: 'supplement', parent_id: 'root', allowedChildren: ['chapter','page'], canDelete: true },
  { id: 'page', type: 'page', parent_id: 'folder', allowedChildren: [], canDelete: false },
  { id: 'chapter', type: 'chapter', parent_id: 'root', allowedChildren: [], canDelete: true },
];

describe('structure editing', () => {
  it('moves scans only to valid parents and rejects roots, cycles and page-to-chapter links', () => {
    expect(canMoveStructure(nodes, 'page', 'root')).toBe(true);
    expect(moveStructure(nodes, 'page', 'root').find(node => node.id === 'page')?.parent_id).toBe('root');
    expect(canMoveStructure(nodes, 'page', 'chapter')).toBe(false);
    expect(canMoveStructure(nodes, 'root', 'folder')).toBe(false);
    expect(canMoveStructure(nodes, 'folder', 'page')).toBe(false);
    expect(nodes[2].parent_id).toBe('folder');
  });
  it('reorders siblings while retaining descendant relationships', () => {
    const reordered = reorderStructure(nodes, 'chapter', -1);
    expect(reordered.map(node => node.id)).toEqual(['root','chapter','page','folder']);
    expect(reordered.find(node => node.id === 'page')?.parent_id).toBe('folder');
    expect(reorderStructure(nodes, 'folder', -1)).toBe(nodes);
  });
  it('promotes children when deleting a logical parent and protects scans and roots', () => {
    expect(canDeleteStructure(nodes, 'folder')).toBe(true);
    const remaining = deleteStructure(nodes, 'folder');
    expect(remaining.map(node => node.id)).toEqual(['root','page','chapter']);
    expect(remaining.find(node => node.id === 'page')?.parent_id).toBe('root');
    expect(canDeleteStructure(nodes, 'page')).toBe(false);
    expect(canDeleteStructure(nodes, 'root')).toBe(false);
    expect(deleteStructure(nodes, 'page')).toBe(nodes);
    const invalid = nodes.map(node => node.id === 'root' ? { ...node, allowedChildren: ['chapter'] } : node);
    expect(canDeleteStructure(invalid, 'folder')).toBe(false);
  });
});

describe('drag-and-drop placement', () => {
  it('changes sibling order and places nodes before/after targets without losing descendants', () => {
    const data = withDraftRules([
      { id: 'root', type: 'volume', parent_id: null },
      { id: 'folder', type: 'supplement', parent_id: 'root' },
      { id: 'page', type: 'page', parent_id: 'root' },
      { id: 'page2', type: 'page', parent_id: 'folder' },
      { id: 'chapter', type: 'chapter', parent_id: 'root' },
    ]);
    expect(dropStructure(data, 'chapter', 'folder', 'before').map(node => node.id))
      .toEqual(['root','chapter','folder','page','page2']);
    const moved = dropStructure(data, 'page', 'page2', 'after');
    expect(moved.find(node => node.id === 'page')?.parent_id).toBe('folder');
    expect(moved.filter(node => node.parent_id === 'folder').map(node => node.id)).toEqual(['page2','page']);
    expect(dropStructure(data, 'folder', 'page2', 'inside')).toBe(data);
    expect(dropStructure(data, 'page', 'chapter', 'inside')).toBe(data);
    expect(data.find(node => node.id === 'page')?.parent_id).toBe('root');
  });
  it('gives newly-created draft containers valid rules for further local changes', () => {
    const data = withDraftRules([
      { id: 'root', type: 'volume', parent_id: null },
      { id: 'new', type: 'supplement', parent_id: 'root', title: 'New appendix' },
      { id: 'page', type: 'page', parent_id: 'root' },
    ]);
    expect(canMoveStructure(data, 'page', 'new')).toBe(true);
    expect(data.find(node => node.id === 'new')?.canDelete).toBe(true);
    expect(data.find(node => node.id === 'new')?.allowedChildren).toEqual(['chapter','page']);
  });
});

describe('moving page groups', () => {
  const data = withDraftRules([
    { id: 'root', type: 'volume', parent_id: null },
    { id: 'folder', type: 'supplement', parent_id: 'root' },
    ...['p1','p2','p3','p4','p5'].map(id => ({ id, type: 'page', parent_id: 'root' })),
    { id: 'chapter', type: 'chapter', parent_id: 'root' },
  ]);
  const pages = (items: readonly StructureElement[]) => items.filter(node => node.type === 'page').map(node => node.id);
  it('packs nonadjacent pages in tree order before or after a target, regardless of click order', () => {
    expect(pages(dropStructureGroup(data, ['p3','p1'], 'p4', 'after'))).toEqual(['p2','p4','p1','p3','p5']);
    expect(pages(dropStructureGroup(data, ['p5','p3'], 'p1', 'before'))).toEqual(['p3','p5','p1','p2','p4']);
    expect(pages(data)).toEqual(['p1','p2','p3','p4','p5']);
  });
  it('combines pages from different parents in full tree order and moves all to one parent', () => {
    const mixed = data.map(node => node.id === 'p3' ? { ...node, parent_id: 'folder' } : node);
    const result = dropStructureGroup(mixed, ['p1','p3'], 'p5', 'after');
    expect(pages(result)).toEqual(['p2','p4','p5','p3','p1']);
    expect(result.filter(node => ['p1','p3'].includes(node.id)).every(node => node.parent_id === 'root')).toBe(true);
    const inside = dropStructureGroup(data, ['p3','p1'], 'folder', 'inside');
    expect(inside.filter(node => node.parent_id === 'folder').map(node => node.id)).toEqual(['p1','p3']);
  });
  it('rejects invalid groups or destinations atomically', () => {
    for (const ids of [[], ['p1','missing'], ['p1','folder'], ['p1','p1']]) {
      expect(dropStructureGroup(data, ids, 'folder', 'inside')).toBe(data);
    }
    expect(dropStructureGroup(data, ['p1','p3'], 'chapter', 'inside')).toBe(data);
    expect(dropStructureGroup(data, ['p1','p3'], 'p3', 'after')).toBe(data);
  });
  it('moves a group by menu arrows as one block', () => {
    expect(pages(reorderStructureGroup(data, ['p4','p2'], -1))).toEqual(['p2','p4','p1','p3','p5']);
    expect(pages(reorderStructureGroup(data, ['p4','p2'], 1))).toEqual(['p1','p3','p5','p2','p4']);
    const mixed = data.map(node => node.id === 'p4' ? { ...node, parent_id: 'folder' } : node);
    expect(reorderStructureGroup(mixed, ['p4','p2'], 1)).toBe(mixed);
  });
});
