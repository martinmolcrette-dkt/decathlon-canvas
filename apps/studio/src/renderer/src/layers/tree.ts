import type { LayerRow } from '@studio/events';

export interface VisibleLayer {
  key: string;
  row: LayerRow;
  depth: number;
  isOpen: boolean;
}

const OPEN_DEPTH = 4;

/** A row's identity: its path, plus a marker for the text row that shares its parent's path. */
const layerKey = (row: LayerRow): string => (row.kind === 'text' ? `${row.path}#text` : row.path);

/** Every element above a given depth starts open, so a page reads at a glance. */
export function openByDefault(root: LayerRow, depth = OPEN_DEPTH): Set<string> {
  const open = new Set<string>();
  const walk = (row: LayerRow, level: number): void => {
    if (level >= depth || row.children.length === 0) return;
    open.add(layerKey(row));
    for (const child of row.children) walk(child, level + 1);
  };
  walk(root, 0);
  return open;
}

export function visibleLayers(root: LayerRow, open: ReadonlySet<string>): VisibleLayer[] {
  const rows: VisibleLayer[] = [];
  const walk = (row: LayerRow, depth: number): void => {
    const key = layerKey(row);
    const isOpen = open.has(key);
    rows.push({ key, row, depth, isOpen });
    if (isOpen) for (const child of row.children) walk(child, depth + 1);
  };
  walk(root, 0);
  return rows;
}

/** The keys above a path, so a selection made on the canvas can be revealed. */
export function ancestorKeys(root: LayerRow, path: string): string[] {
  const trail: string[] = [];
  const find = (row: LayerRow): boolean => {
    if (row.kind === 'element' && row.path === path) return true;
    for (const child of row.children) {
      if (child.kind === 'element' && find(child)) {
        trail.push(layerKey(row));
        return true;
      }
    }
    return false;
  };
  find(root);
  return trail;
}
