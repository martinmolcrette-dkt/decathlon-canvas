const pickers = new Map<string, (selector: string) => void>();

export function registerPathPicker(frameId: string, pick: (selector: string) => void): () => void {
  pickers.set(frameId, pick);
  return () => {
    if (pickers.get(frameId) === pick) pickers.delete(frameId);
  };
}

/** Picks an element of a Frame by its `domPath`, as a click on it would; false when the Frame has no picker mounted. */
export function pickFramePath(frameId: string, selector: string): boolean {
  const pick = pickers.get(frameId);
  pick?.(selector);
  return pick !== undefined;
}
