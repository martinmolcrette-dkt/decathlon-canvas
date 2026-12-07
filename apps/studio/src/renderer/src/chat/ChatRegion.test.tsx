import '../testing/dom.js';
import { describe, expect, it, mock } from 'bun:test';
import { act, useState, type ReactElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import * as chatUi from '@studio/chat-ui';
import * as toastUi from '@astryxdesign/core/Toast';
import { emptyState, type TranscriptItem } from '@studio/events';
import type { AgentSessionHandle } from './useAgentSession.js';
import { NO_LIVE_ERRORS } from './limitCopy.js';
import { installBridge } from '../testing/bridge.js';
import { seedFlags } from '../flags/store.js';
import { useSettingsStore } from '../settings/store.js';
import { useProjectsStore } from '../projects/store.js';

const showToast = mock(() => {});
mock.module('@astryxdesign/core/Toast', () => ({ ...toastUi, useToast: () => showToast }));

Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get: () => null });

const items: TranscriptItem[] = Array.from({ length: 6 }, (_, index) => ({
  kind: 'user',
  id: `u${index}`,
  text: `prompt ${index}`,
  attachments: [{ kind: 'artifact', artifactId: `a${index}`, title: `Sketch ${index}` }],
}) as TranscriptItem);
const accepted = async () => ({ accepted: true }) as never;
const session: AgentSessionHandle = {
  state: { ...emptyState, items },
  connection: { status: 'ok' } as AgentSessionHandle['connection'],
  liveErrors: NO_LIVE_ERRORS,
  sessionCwd: '/project',
  send: accepted,
  interrupt: () => {},
  dismissQuestion: () => Promise.resolve({ accepted: true }),
  resume: accepted,
  newChat: accepted,
  switchAgent: accepted,
  respond: accepted,
  startSession: () => {},
  setModel: accepted,
  setEffort: () => {},
  setPermissionMode: accepted,
};
let updateSession: (next: AgentSessionHandle) => void;
mock.module('./useAgentSession.js', () => ({ useAgentSession: () => {
  const [handle, setHandle] = useState(session);
  updateSession = setHandle;
  return handle;
} }));

let previewRenders = 0;
mock.module('../canvas/artifact/ArtifactChipPreview.js', () => ({
  ArtifactChipPreview: ({ children }: { children: ReactNode }) => {
    previewRenders += 1;
    return <>{children}</>;
  },
}));

let panel: chatUi.ChatPanelProps | undefined;
let panelRenders = 0;
const RealChatPanel = chatUi.ChatPanel;
mock.module('@studio/chat-ui', () => ({
  ...chatUi,
  ChatPanel: (props: chatUi.ChatPanelProps) => {
    panelRenders += 1;
    panel = props;
    return <RealChatPanel {...props} />;
  },
}));

const listen = () => () => {};
const pending = () => new Promise<never>(() => {});
installBridge({
  onDraftFlushRequested: listen,
  onAgentWorkingFrames: listen,
  draftState: pending,
  onChatFocus: listen,
});

describe('ChatRegion', () => {
  it('offers no other agent from the composer menu or a failure row', async () => {
    const { ChatRegion } = await import('./ChatRegion.js');
    const { useWorkspaceStore } = await import('../workspace/store.js');
    useWorkspaceStore.setState({ workspace: { workspacePath: '/project' } as never });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => { root.render(<ChatRegion />); });
      await act(async () => { updateSession({ ...session, connection: { status: 'ok', harness: 'copilot' }, state: { ...session.state, harnessId: 'copilot', models: [{ value: 'gpt', displayName: 'GPT' }], model: 'gpt' } }); });
      const model = container.querySelector<HTMLButtonElement>('[data-testid="chat-model-effort"]');
      expect(model).not.toBeNull();
      await act(async () => { model?.click(); });
      expect(document.querySelector('[role="menu"]')).not.toBeNull();
      expect(document.querySelector('[data-testid="chat-switch-agent"]')).toBeNull();
      expect(panel?.failureContext?.harness).toBe('copilot');
      expect(panel?.failureContext?.other).toBeUndefined();
    } finally {
      await act(async () => { root.unmount(); });
      container.remove();
      previewRenders = 0;
    }
  });

  async function verifyConnectorsLayout(connectors: boolean): Promise<void> {
    const { ChatRegion } = await import('./ChatRegion.js');
    const previousSettings = useSettingsStore.getState();
    const previousWorkspaces = useProjectsStore.getState().workspaces;
    const project = (name: string) => ({ workspacePath: `/w/${name}`, name, editableName: name, branchName: name, repoIdentity: 'repo', lastOpenedAt: '', createdAt: '', missing: false, archived: false });
    useProjectsStore.setState({ workspaces: [{ repoIdentity: 'repo', name: 'repo', sourcePath: '/repo', lastOpenedAt: '', archived: false, projects: [project('one'), project('two'), project('three')] }] });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const setMode = mock(async () => ({ accepted: true }));
    seedFlags();
    useSettingsStore.setState({ isPrimed: true, connectorsNoticeDismissed: false });
    try {
      await act(async () => { root.render(<ChatRegion />); });
      await act(async () => { updateSession({ ...session, setPermissionMode: setMode, state: { ...session.state, harnessId: 'claude', permissionMode: 'default', permissionModes: ['default', 'acceptEdits', 'auto', 'plan'], connectors: { servers: [] }, models: [{ value: 'opus', displayName: 'Claude Opus' }], model: 'opus' } }); });
      expect(container.querySelectorAll('[data-testid="chat-connectors"]')).toHaveLength(0);
      expect(container.querySelectorAll('[data-testid="chat-connectors-notice"]')).toHaveLength(0);
      expect(container.querySelectorAll('[data-testid="chat-permission-mode-slot"]')).toHaveLength(1);
      const initialAddMenu = container.querySelector<HTMLButtonElement>('[data-testid="chat-add-menu"]');
      expect(initialAddMenu).not.toBeNull();
      await act(async () => { initialAddMenu?.click(); });
      expect([...document.querySelectorAll('[role="menuitem"]')].filter((row) => row.textContent === 'Connectors')).toHaveLength(0);
      await act(async () => { initialAddMenu?.click(); });
      expect(initialAddMenu?.getAttribute('aria-expanded')).toBe('false');
      await act(async () => { seedFlags({ sections: false, connectors, 'blank-first-moment': true }); });
      expect(container.querySelectorAll('[data-testid="chat-connectors"]')).toHaveLength(0);
      const addMenu = container.querySelector<HTMLButtonElement>('[data-testid="chat-add-menu"]');
      expect(addMenu).not.toBeNull();
      await act(async () => { addMenu?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); });
      expect(addMenu?.getAttribute('aria-expanded')).toBe('true');
      expect([...document.querySelectorAll('[role="menuitem"]')].filter((row) => row.textContent === 'Connectors')).toHaveLength(connectors ? 1 : 0);
      await act(async () => { document.querySelector('[role="menu"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
      expect(addMenu?.getAttribute('aria-expanded')).toBe('false');
      expect(container.querySelectorAll('[data-testid="chat-connectors-notice"]')).toHaveLength(connectors ? 1 : 0);
      expect(container.querySelectorAll('[data-testid="chat-permission-mode-slot"]')).toHaveLength(connectors ? 0 : 1);
      const model = container.querySelector<HTMLButtonElement>('[data-testid="chat-model-effort"]');
      expect(model).not.toBeNull();
      await act(async () => { model?.click(); });
      expect(document.querySelectorAll('[data-testid="chat-permission-row"]')).toHaveLength(connectors ? 1 : 0);
      if (connectors) {
        await act(async () => { document.querySelector<HTMLButtonElement>('[data-testid="chat-permission-row"]')?.click(); });
      } else {
        await act(async () => { model?.click(); });
        await act(async () => { container.querySelector<HTMLButtonElement>('[data-testid="chat-permission-mode"]')?.click(); });
        const acceptEdits = Array.from(document.querySelectorAll<HTMLDivElement>('[data-testid="chat-permission-mode-row"]')).find((row) => row.textContent?.includes('Accept edits'));
        expect(acceptEdits).toBeDefined();
        await act(async () => { acceptEdits?.click(); });
      }
      expect(setMode).toHaveBeenCalledWith('acceptEdits');
    } finally {
      await act(async () => { root.unmount(); });
      container.remove();
      seedFlags();
      useSettingsStore.setState(previousSettings);
      useProjectsStore.setState({ workspaces: previousWorkspaces });
    }
  }

  it('connectors flag off preserves composer permissions', () => verifyConnectorsLayout(false));
  it('connectors flag on adds Connectors to + and moves permissions after a late answer', () => verifyConnectorsLayout(true));

  it('keeps completed turns idle while the active reply streams with a queued prompt', async () => {
    const turns = 30;
    const { ChatRegion } = await import('./ChatRegion.js');
    const { useWorkspaceStore } = await import('../workspace/store.js');
    useWorkspaceStore.setState({ workspace: { workspacePath: '/project' } as never });
    const history: TranscriptItem[] = Array.from({ length: turns }, (_, index) => [
      { kind: 'user' as const, id: `history-user-${index}`, text: `Prompt ${index}`, attachments: [{ kind: 'artifact' as const, artifactId: `artifact-${index}`, title: 'Reference' }] },
      { kind: 'assistant-text' as const, id: `history-reply-${index}`, text: `Reply ${index}`, isStreaming: false },
    ]).flat();
    const active: TranscriptItem = { kind: 'user', id: 'active', text: 'Check the remaining sections' };
    const queued: TranscriptItem = { kind: 'user', id: 'queued', text: 'Then check the footer', delivery: 'waiting' };
    const nextState = (flush: number): AgentSessionHandle => ({
      ...session,
      state: {
        ...session.state,
        isStreaming: true,
        midTurn: 'steer',
        items: [...history, active, { kind: 'assistant-text', id: 'live-reply', text: `Checking section ${flush}`, isStreaming: true }, queued],
      },
    });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => { root.render(<ChatRegion />); });
      await act(async () => { updateSession(nextState(0)); });
      const responder = panel?.onRespond;
      previewRenders = 0;
      for (let flush = 1; flush <= 5; flush += 1) {
        await act(async () => { updateSession(nextState(flush)); });
        expect(previewRenders).toBe(0);
        expect(panel?.onRespond).toBe(responder);
        expect(panel?.state.items.at(-2)).toMatchObject({ text: `Checking section ${flush}`, isStreaming: true });
        expect(container.textContent).toContain('Then check the footer');
      }
      const settled = nextState(5);
      settled.state = {
        ...settled.state,
        isStreaming: false,
        items: settled.state.items.map(item => item.kind === 'assistant-text' && item.isStreaming ? { ...item, isStreaming: false } : item),
      };
      await act(async () => { updateSession(settled); });
      expect(container.textContent).toContain('Checking section 5');
      expect(container.querySelectorAll('[data-testid="chat-message"]')).toHaveLength(turns * 2 + 3);
    } finally {
      await act(async () => { root.unmount(); });
      container.remove();
      previewRenders = 0;
    }
  });

  it('streamed session updates re-render no unchanged transcript row', async () => {
    const { ChatRegion } = await import('./ChatRegion.js');
    const { useWorkspaceStore } = await import('../workspace/store.js');
    useWorkspaceStore.setState({ workspace: { workspacePath: '/project' } as never });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    previewRenders = 0;
    try {
      await act(async () => { root.render(<ChatRegion />); });
      expect(previewRenders).toBe(items.length);
      const onRespond = panel?.onRespond;
      previewRenders = 0;
      for (let flush = 0; flush < 3; flush += 1) {
        await act(async () => { updateSession({ ...session, state: { ...session.state, items: [...items] } }); });
        expect(previewRenders).toBe(0);
        expect(panel?.onRespond).toBe(onRespond);
      }
      const changedItems = items.map((item, index) => index === 0 ? { ...item, text: 'updated prompt' } : item);
      await act(async () => { updateSession({ ...session, state: { ...session.state, items: changedItems } }); });
      expect(previewRenders).toBe(1);
      expect(container.textContent).toContain('updated prompt');
    } finally {
      await act(async () => { root.unmount(); });
      container.remove();
      previewRenders = 0;
    }
  });

  it('permission responses use the current session responder after a session switch', async () => {
    const { ChatRegion } = await import('./ChatRegion.js');
    const { useWorkspaceStore } = await import('../workspace/store.js');
    useWorkspaceStore.setState({ workspace: { workspacePath: '/project' } as never });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const respond = mock(async () => ({ accepted: true }));
    try {
      await act(async () => { root.render(<ChatRegion />); });
      const previousRespond = panel?.onRespond;
      await act(async () => { updateSession({ ...session, sessionCwd: '/other-project', respond }); });
      expect(panel?.onRespond).not.toBe(previousRespond);
      const answers = { question: 'answer' };
      expect(await panel?.onRespond?.('request', 'allow', answers, 'tap', true)).toBe(true);
      expect(respond).toHaveBeenCalledWith('request', 'allow', answers, 'tap', true);
    } finally {
      await act(async () => { root.unmount(); });
      container.remove();
      previewRenders = 0;
    }
  });

  it.each([
    ['setUpCodex', 'failed', 'setup-failed', 'try-again', 'idle'],
    ['setUpCodex', 'downloading', 'downloading', 'cancel', 'idle'],
    ['setUpCodex', 'downloading', 'downloading', 'cancel', 'ready'],
    ['setUpCodex', 'signed-out', 'not-signed-in', 'sign-in', 'idle'],
    ['signInCodex', 'signed-out', 'fallback', 'check-again', 'idle'],
  ] as const)('shows %s result %s (%s, %s) from %s', async (remedy, status, state, action, initial) => {
    const { ChatRegion } = await import('./ChatRegion.js');
    const { useAgentSetupStore } = await import('../agent-setup/store.js');
    const { useWorkspaceStore } = await import('../workspace/store.js');
    useWorkspaceStore.setState({ workspace: { workspacePath: '/project' } as never });
    const previousSetup = useAgentSetupStore.getState();
    session.connection = { status: remedy === 'setUpCodex' ? 'cli_missing' : 'unauthenticated', harness: 'codex' };
    useAgentSetupStore.setState({ codex: { status: initial }, codexSignInAttempted: false });
    const result = async () => {
      useAgentSetupStore.getState().applyCodex(status === 'signed-out'
        ? { status, message: 'Setup could not finish', command: 'codex login --device-auth' }
        : { status, message: 'Setup could not finish' });
      return { accepted: true };
    };
    installBridge({
      onDraftFlushRequested: listen,
      onAgentWorkingFrames: listen,
      draftState: pending,
      onChatFocus: listen,
      codexInstall: result,
      codexSignIn: result,
      codexSignInCancel: accepted,
      telemetryEvent: () => {},
    });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => { root.render(<ChatRegion />); });
      const button = container.querySelector<HTMLButtonElement>('[data-testid="chat-connection-remedy"]');
      expect(button).not.toBeNull();
      await act(async () => { button?.click(); });
      const dialog = document.querySelector('[data-testid="onboarding-dialog-codex"]');
      expect(dialog).not.toBeNull();
      expect(dialog?.getAttribute('data-state')).toBe(state);
      expect(dialog?.querySelector(`[data-testid="setup-action-${action}"]`)).not.toBeNull();
    } finally {
      await act(async () => { root.unmount(); });
      container.remove();
      session.connection = { status: 'ok' };
      useAgentSetupStore.setState(previousSetup);
      installBridge({ onDraftFlushRequested: listen, onAgentWorkingFrames: listen, draftState: pending, onChatFocus: listen });
      previewRenders = 0;
    }
  });

  it('keeps the setup sheet mounted across a Project switch', async () => {
    const { ChatRegion } = await import('./ChatRegion.js');
    const { useAgentSetupStore } = await import('../agent-setup/store.js');
    const { useWorkspaceStore } = await import('../workspace/store.js');
    useWorkspaceStore.setState({ workspace: { workspacePath: '/project' } as never, session: { kind: 'none' } });
    const previousSetup = useAgentSetupStore.getState();
    session.connection = { status: 'unauthenticated', harness: 'codex' };
    useAgentSetupStore.setState({ codex: { status: 'idle' }, codexSignInAttempted: false });
    installBridge({
      onDraftFlushRequested: listen,
      onAgentWorkingFrames: listen,
      draftState: pending,
      onChatFocus: listen,
      codexSignIn: pending,
      codexSignInCancel: accepted,
      telemetryEvent: () => {},
    });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => { root.render(<ChatRegion />); });
      await act(async () => { container.querySelector<HTMLButtonElement>('[data-testid="chat-connection-remedy"]')?.click(); });
      const opened = document.querySelector('[data-testid="onboarding-dialog-codex"]');
      expect(opened === null).toBe(false);
      // The unmount would cancel the sign-in still running in main (ONL-2743).
      await act(async () => { useWorkspaceStore.setState({ session: { kind: 'opening', covered: true } }); });
      // Identity, compared as a boolean: a mismatch of two DOM trees prints both.
      expect(document.querySelector('[data-testid="onboarding-dialog-codex"]') === opened).toBe(true);
    } finally {
      await act(async () => { root.unmount(); });
      container.remove();
      session.connection = { status: 'ok' };
      useWorkspaceStore.setState({ session: { kind: 'none' } });
      useAgentSetupStore.setState(previousSetup);
      installBridge({ onDraftFlushRequested: listen, onAgentWorkingFrames: listen, draftState: pending, onChatFocus: listen });
      previewRenders = 0;
    }
  });

  it('a composer keystroke re-renders no transcript row', async () => {
    const { ChatRegion } = await import('./ChatRegion.js');
    const { useWorkspaceStore } = await import('../workspace/store.js');
    useWorkspaceStore.setState({ workspace: { workspacePath: '/project' } as never });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => { root.render(<ChatRegion />); });
    expect(previewRenders).toBe(items.length);

    previewRenders = 0;
    await act(async () => { panel?.onComposerChange('a'); });
    panelRenders = 0;
    await act(async () => { panel?.onComposerChange('ab'); });
    await act(async () => { panel?.onComposerChange('abc'); });
    expect(panelRenders).toBe(0);
    expect(container.querySelector('[data-testid="chat-composer"] [role="textbox"]')?.textContent).toBe('abc');
    expect(previewRenders).toBe(0);
    await act(async () => { root.unmount(); });
  });

  it('draws the notifications invitation in the chat once the invite tip is switched off (ONL-2995)', async () => {
    const { ChatRegion } = await import('./ChatRegion.js');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const inviteHidden = () => (panel?.notificationSlot as ReactElement<{ isHidden: boolean }> | undefined)?.props.isHidden;
    try {
      await act(async () => { seedFlags({ 'invite-tip': true }); });
      await act(async () => { root.render(<ChatRegion />); });
      expect(inviteHidden()).toBe(true);
      await act(async () => { seedFlags({ 'invite-tip': false }); });
      expect(inviteHidden()).toBe(false);
    } finally {
      await act(async () => { root.unmount(); });
      container.remove();
      seedFlags();
    }
  });
});
