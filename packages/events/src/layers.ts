export interface LayerRow {
  /** The element's `domPath`, the spelling a pick carries; a text row shares its parent's. */
  path: string;
  kind: 'element' | 'text';
  tag: string;
  classes: string[];
  /** The text a text row shows, or a short preview of an element's own text. */
  text?: string;
  children: LayerRow[];
}

export interface LayersReadRequest {
  docId: string;
  frameId: string;
}

export type LayersReadResult =
  | { ok: true; root: LayerRow; truncated: boolean }
  | { ok: false };
