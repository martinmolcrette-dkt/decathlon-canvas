import { afterAll, expect, it, mock } from 'bun:test';
import { join } from 'node:path';
import type { MessageOptions, SessionConfig, SessionEvent } from '@github/copilot-sdk';
import type { AgentSkill, CopilotMode, StudioEvent } from '@studio/events';
import { cleanupTempFixtures, makeDirWithFiles } from '@studio/fixtures';
import { inertToolSinks } from '../appserver/tools.js';

const list = mock(async () => ({ skills: [] as {
  name: string;
  description: string;
  enabled: boolean;
  userInvocable: boolean;
  path?: string;
}[] }));
const reload = mock(async () => ({ errors: [], warnings: [] }));
const sendAndWait = mock(async (_options: MessageOptions) => { throw new Error('proof turn'); });
const setModel = mock(async (_model: string) => undefined);
const listModels = mock(async () => [] as unknown[]);
const sessionModels = mock(async () => ({ list: [] as unknown[] }));
let nativeMode: Exclude<CopilotMode, 'ask'> = 'interactive';
const setMode = mock(async ({ mode }: { mode: typeof nativeMode }): Promise<{ modeApplied: boolean } | null> => {
  nativeMode = mode;
  return null;
});
const updateOptions = mock(async (_options: { availableTools: string[] }) => ({ success: true }));
const listeners = new Set<(event: SessionEvent) => void>();
function runtimeEvent(event: { type: 'user.message' | 'session.idle' | 'session.task_complete'; data: object }): void {
  for (const listener of listeners) listener(event as SessionEvent);
}
const send = mock(async (_options: MessageOptions) => 'message');
const runtime = {
  setModel,
  on: (listener: (event: SessionEvent) => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  rpc: {
    model: { getCurrent: async () => ({}), list: sessionModels },
    mode: { get: async () => nativeMode, set: setMode },
    options: { update: updateOptions },
    skills: { list, reload },
  },
  send,
  sendAndWait,
  abort: async () => undefined,
};
const createSession = mock(async (_config: SessionConfig) => runtime);
const connection = mock(async () => ({
  status: 'ok',
  client: { createSession, listModels, forceStop: async () => { listeners.clear(); } },
}));
mock.module('./connection.js', () => ({ connectCopilot: connection, copilotFailure: () => 'error' }));
const { CopilotSession } = await import('./session.js');

afterAll(cleanupTempFixtures);

it('discovers project skills, refreshes the slash menu and invokes only admitted skills', async () => {
  const cwd = makeDirWithFiles({ files: {} });
  const path = join(cwd, '.agents/skills/design-system/SKILL.md');
  const events: StudioEvent[] = [];
  let ended!: () => void;
  const done = new Promise<void>((resolve) => { ended = resolve; });
  const session = new CopilotSession({
    cwd, tools: inertToolSinks(), restoredEvents: [],
    workspace: { sourceRepoName: 'Demo', workspaceName: 'Demo', branchName: 'test', baseBranch: 'main' },
    onEvent: (event) => events.push(event),
    onConnection: () => undefined,
    onState: () => undefined,
    onTurnEnded: () => ended(),
  });

  try {
    session.open();
    expect((await session.whenConnected()).status).toBe('ok');
    const config = createSession.mock.calls.at(-1)?.[0];
    expect(config?.enableSkills).toBe(true);
    expect(config?.enableConfigDiscovery).toBe(false);
    expect(config?.skillDirectories).toEqual(expect.arrayContaining([expect.stringMatching(/[/\\]\.agents[/\\]skills$/)]));
    expect(config?.availableTools).toContain('builtin:skill');

    const skill: AgentSkill = { agent: 'copilot', name: 'design-system', description: 'Vitamin Play', path };
    expect(session.prompt('/design-system', [{ ...skill, kind: 'skill' }])).toBe(false);
    list.mockResolvedValue({
      skills: [
        { ...skill, enabled: true, userInvocable: true },
        { ...skill, name: 'disabled', enabled: false, userInvocable: true },
        { ...skill, name: 'hidden', enabled: true, userInvocable: false },
      ],
    });
    await session.refreshSkills();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(events.findLast((event) => event.type === 'session.settings')).toMatchObject({
      skills: [skill], skillsUnavailable: false,
    });

    expect(session.prompt('Build a header /design-system', [{ ...skill, kind: 'skill' }])).toBe(true);
    await done;
    expect(sendAndWait.mock.calls.at(-1)?.[0].prompt).toBe('/design-system Build a header');
  } finally {
    await session.close();
  }
});

it('restores Ask, keeps it read-only, and applies Plan and Autopilot between turns', async () => {
  const cwd = makeDirWithFiles({ files: {} });
  const events: StudioEvent[] = [];
  let ended!: () => void;
  const done = new Promise<void>((resolve) => { ended = resolve; });
  const session = new CopilotSession({
    cwd, tools: inertToolSinks(),
    restoredEvents: [{ type: 'session.settings', copilotMode: 'ask', sessionId: 'earlier-session', eventId: 'mode', seq: 1, ts: Date.now() }],
    workspace: { sourceRepoName: 'Demo', workspaceName: 'Demo', branchName: 'test', baseBranch: 'main' },
    onEvent: (event) => events.push(event),
    onConnection: () => undefined,
    onState: () => undefined,
    onTurnEnded: () => ended(),
  });

  try {
    session.open();
    expect((await session.whenConnected()).status).toBe('ok');
    const config = createSession.mock.calls.at(-1)?.[0];
    expect(config?.availableTools).toContain('builtin:view');
    expect(config?.availableTools).not.toContain('builtin:bash');
    expect(config?.permissionMode).toBe('manual');
    expect(config?.managedSettings?.permissions?.disableBypassPermissionsMode).toBe('disable');
    const preToolUse = config?.hooks?.onPreToolUse;
    const hook = { sessionId: 'test', workingDirectory: cwd, timestamp: new Date(), toolArgs: {} };
    expect(await preToolUse?.({ ...hook, toolName: 'view' }, hook)).toBeUndefined();
    expect(await preToolUse?.({ ...hook, toolName: 'bash' }, hook)).toMatchObject({ permissionDecision: 'deny' });
    expect(events.some((event) => event.type === 'session.settings' && event.copilotMode === 'ask')).toBe(true);

    expect(await session.setCopilotMode('plan')).toBe(true);
    expect(setMode.mock.calls.at(-1)?.[0]).toEqual({ mode: 'plan' });
    expect(updateOptions.mock.calls.at(-1)?.[0].availableTools).not.toContain('builtin:edit');
    expect(events.at(-1)).toMatchObject({ type: 'session.settings', copilotMode: 'plan' });

    setMode.mockResolvedValueOnce({ modeApplied: false });
    expect(await session.setCopilotMode('autopilot')).toBe(false);
    expect(events.at(-1)).toMatchObject({ type: 'session.settings', copilotMode: 'plan' });
    expect(updateOptions.mock.calls.at(-1)?.[0].availableTools).not.toContain('builtin:edit');

    expect(await session.setCopilotMode('autopilot')).toBe(true);
    expect(updateOptions.mock.calls.at(-1)?.[0].availableTools).toContain('builtin:edit');
    expect(events.at(-1)).toMatchObject({ type: 'session.settings', copilotMode: 'autopilot' });
    const sent = new Promise<void>((resolve) => {
      send.mockImplementationOnce(async () => {
        runtimeEvent({ type: 'user.message', data: { messageId: 'message' } });
        runtimeEvent({ type: 'session.idle', data: { mode: 'autopilot' } });
        resolve();
        return 'message';
      });
    });
    const permission = config?.onPermissionRequest;
    const shell = (fullCommandText: string) => ({ kind: 'shell', fullCommandText, toolCallId: 'call' }) as never;
    expect(await permission?.(shell('bun test'), { sessionId: 'test' })).toEqual({ kind: 'approve-once' });
    expect(await permission?.({ kind: 'write', fileName: 'a.ts', toolCallId: 'call' } as never, { sessionId: 'test' })).toEqual({ kind: 'approve-once' });
    expect(session.prompt('Update the header.')).toBe(true);
    expect(await session.setCopilotMode('ask')).toBe(false);
    await sent;
    expect(send.mock.calls.at(-1)?.[0].agentMode).toBe('autopilot');
    expect(session.isTurnLive).toBe(true);
    runtimeEvent({ type: 'session.task_complete', data: { success: true } });
    runtimeEvent({ type: 'session.idle', data: { mode: 'autopilot' } });
    await done;
    expect(events.at(-1)).toMatchObject({ type: 'turn.ended', stopReason: 'completed' });
  } finally {
    await session.close();
  }
});

it('offers Auto when the connected account has no selectable models', async () => {
  const events: StudioEvent[] = [];
  const session = new CopilotSession({
    cwd: makeDirWithFiles({ files: {} }),
    model: 'previous-account-model',
    tools: inertToolSinks(), restoredEvents: [],
    workspace: { sourceRepoName: 'Demo', workspaceName: 'Demo', branchName: 'test', baseBranch: 'main' },
    onEvent: (event) => events.push(event),
    onConnection: () => undefined,
    onState: () => undefined,
    onTurnEnded: () => undefined,
  });

  try {
    session.open();
    expect((await session.whenConnected()).status).toBe('ok');
    expect(createSession.mock.calls.at(-1)?.[0].model).toBeUndefined();
    expect(events.findLast((event) => event.type === 'session.settings' && event.models !== undefined)).toMatchObject({
      model: 'auto', models: [{ value: 'auto', displayName: 'Auto' }],
    });
    expect(await session.setModel('previous-account-model')).toEqual({ accepted: false });
  } finally {
    await session.close();
  }
});

it('applies a model listed for the current Copilot session and ignores disabled models', async () => {
  const events: StudioEvent[] = [];
  const session = new CopilotSession({
    cwd: makeDirWithFiles({ files: {} }),
    model: 'model-a',
    tools: inertToolSinks(), restoredEvents: [],
    workspace: { sourceRepoName: 'Demo', workspaceName: 'Demo', branchName: 'test', baseBranch: 'main' },
    onEvent: (event) => events.push(event),
    onConnection: () => undefined,
    onState: () => undefined,
    onTurnEnded: () => undefined,
  });
  sessionModels.mockResolvedValue({
    list: [
      { id: 'model-a', name: 'Model A', supportedReasoningEfforts: ['low', 'high'] },
      { id: 'model-b', name: 'Model B' },
      { id: 'disabled', name: 'Disabled', policy: { state: 'disabled' } },
    ],
  });

  try {
    session.open();
    expect((await session.whenConnected()).status).toBe('ok');
    expect(setModel.mock.calls.at(-1)?.[0]).toBe('model-a');
    expect(events.findLast((event) => event.type === 'session.settings' && event.models !== undefined)).toMatchObject({
      model: 'model-a',
      models: [
        { value: 'auto' },
        { value: 'model-a', displayName: 'Model A', supportedEffortLevels: ['low', 'high'] },
        { value: 'model-b', displayName: 'Model B' },
      ],
    });
    expect(await session.setModel('model-b')).toEqual({ accepted: true });
    expect(setModel.mock.calls.at(-1)?.[0]).toBe('model-b');
    expect(events.at(-1)).toMatchObject({ type: 'session.settings', model: 'model-b' });
    expect(await session.setModel('disabled')).toEqual({ accepted: false });
  } finally {
    await session.close();
  }
});
