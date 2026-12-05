import { describe, expect, it } from 'bun:test';
import { LAYERS_SOURCE, layersOf } from './index.js';

interface Fake {
  tagName: string;
  classList: string[];
  childNodes: { nodeType: number; nodeValue: string }[];
  children: Fake[];
  parentElement: Fake | null;
  matches: (selector: string) => boolean;
}

function el(tagName: string, children: Fake[] = [], text = '', classes: string[] = []): Fake {
  const node: Fake = {
    tagName, classList: classes, children, parentElement: null,
    childNodes: text === '' ? [] : [{ nodeType: 3, nodeValue: text }],
    matches: (selector) => selector.split(',').includes(tagName.toLowerCase()),
  };
  for (const child of children) child.parentElement = node;
  return node;
}

describe('LAYERS_SOURCE', () => {
  it('walks the page with pick-spelled paths, text rows and no head or scripts', () => {
    const page = el('HTML', [
      el('HEAD', [el('STYLE')]),
      el('BODY', [el('DIV', [el('H1', [], '  Hello   world '), el('P'), el('P', [], 'x', ['a', 'b'])], '', ['grid']), el('SCRIPT')]),
    ]);
    const run = new Function('document', `return ${LAYERS_SOURCE}`) as (document: unknown) => unknown;
    const result = layersOf(JSON.stringify(run({ documentElement: page })));
    if (!result.ok) throw new Error('expected rows');
    const body = result.root.children[0]!;
    expect(result.root.children.map((row) => row.tag)).toEqual(['body']);
    expect(body.path).toBe('html > body:nth-of-type(1)');
    const div = body.children[0]!;
    expect(div.classes).toEqual(['grid']);
    expect(div.children.map((row) => row.path)).toEqual([
      'html > body:nth-of-type(1) > div:nth-of-type(1) > h1:nth-of-type(1)',
      'html > body:nth-of-type(1) > div:nth-of-type(1) > p:nth-of-type(1)',
      'html > body:nth-of-type(1) > div:nth-of-type(1) > p:nth-of-type(2)',
    ]);
    expect(div.children[0]!.children[0]).toMatchObject({ kind: 'text', text: 'Hello world' });
  });

  it('rejects a malformed answer', () => {
    expect(layersOf('nope')).toEqual({ ok: false });
    expect(layersOf('{"root":1}')).toEqual({ ok: false });
  });
});
