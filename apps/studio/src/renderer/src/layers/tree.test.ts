import { describe, expect, it } from 'bun:test';
import type { LayerRow } from '@studio/events';
import { ancestorKeys, openByDefault, visibleLayers } from './tree.js';

const row = (path: string, children: LayerRow[] = [], kind: 'element' | 'text' = 'element'): LayerRow => ({ path, kind, tag: path, classes: [], children });
const tree = row('a', [row('b', [row('c', [row('c', [], 'text')])]), row('d')]);

describe('layer tree', () => {
  it('lists only what open rows reveal', () => {
    expect(visibleLayers(tree, new Set(['a'])).map((layer) => layer.row.path)).toEqual(['a', 'b', 'd']);
    expect(visibleLayers(tree, new Set(['a', 'b', 'c'])).map((layer) => [layer.row.path, layer.depth])).toEqual([['a', 0], ['b', 1], ['c', 2], ['c', 3], ['d', 1]]);
  });

  it('opens parents down to a depth and leaves leaves closed', () => {
    expect([...openByDefault(tree, 2)]).toEqual(['a', 'b']);
  });

  it('names the rows above a path', () => {
    expect(ancestorKeys(tree, 'c')).toEqual(['b', 'a']);
    expect(ancestorKeys(tree, 'zzz')).toEqual([]);
  });
});
