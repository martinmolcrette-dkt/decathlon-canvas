import type { CopilotSession } from '@github/copilot-sdk';
import type { CopilotMode } from '@studio/events';
import { LIST_FRAMES_TOOL_NAME, LIST_PAGES_TOOL_NAME, READ_FRAME_TOOL_NAME } from '../tool-names.js';

const READ_TOOLS = ['view', 'glob', 'grep', 'skill'];
const WRITE_TOOLS = ['bash', 'powershell', 'edit', 'create', 'apply_patch'];
const PLAN_TOOLS = ['update_plan', 'exit_plan_mode'];
const READ_STUDIO_TOOLS: ReadonlySet<string> = new Set([LIST_FRAMES_TOOL_NAME, LIST_PAGES_TOOL_NAME, READ_FRAME_TOOL_NAME]);

export function isReadOnlyCopilotMode(mode: CopilotMode): boolean {
  return mode === 'ask' || mode === 'plan';
}

export function nativeCopilotMode(mode: CopilotMode): Exclude<CopilotMode, 'ask'> {
  return mode === 'ask' ? 'interactive' : mode;
}

export function permitsCopilotTool(mode: CopilotMode, name: string): boolean {
  return !isReadOnlyCopilotMode(mode)
    || READ_STUDIO_TOOLS.has(name)
    || READ_TOOLS.includes(name)
    || (mode === 'plan' && PLAN_TOOLS.includes(name));
}

export function copilotToolsForMode(mode: CopilotMode, studioTools: readonly string[]): string[] {
  const builtins = [...READ_TOOLS];
  if (!isReadOnlyCopilotMode(mode)) builtins.push(...WRITE_TOOLS);
  if (mode === 'plan') builtins.push(...PLAN_TOOLS);
  if (mode === 'autopilot') builtins.push('task_complete');
  const tools = isReadOnlyCopilotMode(mode) ? studioTools.filter((name) => READ_STUDIO_TOOLS.has(name)) : studioTools;
  return builtins.map((name) => `builtin:${name}`).concat(tools.map((name) => `custom:${name}`));
}

export async function applyNativeCopilotMode(runtime: CopilotSession, mode: CopilotMode): Promise<boolean> {
  const native = nativeCopilotMode(mode);
  if (await runtime.rpc.mode.get() === native) return true;
  const result = await runtime.rpc.mode.set({ mode: native });
  return result?.modeApplied !== false && result?.confirmation === undefined && await runtime.rpc.mode.get() === native;
}
