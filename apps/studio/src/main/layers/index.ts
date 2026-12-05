import { IPC_INVOKE, type LayerRow, type LayersReadRequest, type LayersReadResult } from '@studio/events';
import { evaluateInGuest } from '../canvas/cdp.js';
import { frameMirror } from '../canvas/mirror.js';
import { onFrameLane } from '../code/mapper/lane.js';
import { log } from '../log/index.js';
import { handle } from '../ipc/bridge.js';

const logger = log('layers');

const MAX_LAYER_ROWS = 3000;
const SKIPPED = 'head,script,style,noscript,template,[data-studio-picker]';

/** Runs in the Frame's page: its own `domPath` spelling, one row per element, and one text row for an element's own text. */
export const LAYERS_SOURCE = `(() => {
  const MAX = ${String(MAX_LAYER_ROWS)};
  let count = 0;
  let truncated = false;
  const skipped = ${JSON.stringify(SKIPPED)};
  const pathOf = (el, parentPath) => {
    const parent = el.parentElement;
    if (!parent) return el.tagName.toLowerCase();
    let index = 1;
    for (const sibling of parent.children) {
      if (sibling === el) break;
      if (sibling.tagName === el.tagName) index += 1;
    }
    return parentPath + ' > ' + el.tagName.toLowerCase() + ':nth-of-type(' + index + ')';
  };
  const ownText = (el) => {
    let text = '';
    for (const node of el.childNodes) if (node.nodeType === 3) text += node.nodeValue;
    return text.replace(/\\s+/g, ' ').trim().slice(0, 80);
  };
  const walk = (el, parentPath) => {
    count += 1;
    const path = pathOf(el, parentPath);
    const row = { path, kind: 'element', tag: el.tagName.toLowerCase(), classes: Array.from(el.classList).slice(0, 3), children: [] };
    const text = ownText(el);
    if (text) row.children.push({ path, kind: 'text', tag: '#text', classes: [], text, children: [] });
    for (const child of el.children) {
      if (child.matches(skipped)) continue;
      if (count >= MAX) { truncated = true; break; }
      row.children.push(walk(child, path));
    }
    return row;
  };
  return JSON.stringify({ root: walk(document.documentElement, ''), truncated });
})()`;

function isRow(value: unknown): value is LayerRow {
  return typeof value === 'object' && value !== null && typeof (value as LayerRow).path === 'string' && Array.isArray((value as LayerRow).children);
}

export function layersOf(raw: string): LayersReadResult {
  try {
    const parsed = JSON.parse(raw) as { root?: unknown; truncated?: unknown };
    return isRow(parsed.root) ? { ok: true, root: parsed.root, truncated: parsed.truncated === true } : { ok: false };
  } catch {
    return { ok: false };
  }
}

async function readLayers(req: LayersReadRequest): Promise<LayersReadResult> {
  const webContentsId = frameMirror().peek(req.docId, req.frameId)?.webContentsId;
  if (webContentsId === undefined) {
    logger.warn('layers read: frame has no guest', { frame: req.frameId });
    return { ok: false };
  }
  const answer = await onFrameLane(
    webContentsId,
    '',
    () => evaluateInGuest({ frameId: req.frameId, webContentsId, localOnly: true }, LAYERS_SOURCE),
    { remember: false },
  );
  if (!answer.ok) {
    logger.warn('layers read refused', { reason: answer.reason.slice(0, 200) });
    return { ok: false };
  }
  if (!('value' in answer)) return { ok: false };
  const result = layersOf(answer.value);
  if (!result.ok) logger.warn('layers read: unreadable answer', { length: answer.value.length });
  return result;
}

export function registerLayersHandlers(): void {
  handle(IPC_INVOKE.layersRead, (_project, req): Promise<LayersReadResult> => readLayers(req), () => ({ ok: false }));
}
