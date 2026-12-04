import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type {
  CopilotClient, CopilotSession as RuntimeSession, MessageOptions, PermissionHandler, SessionConfig, SessionEvent,
} from '@github/copilot-sdk';
import { isCopilotMode, isRecord } from '@studio/events';
import type {
  AgentConnection, AgentSkill, CopilotMode, EffortLevel, ModelChoice, PermissionMode, PromptAttachment, PromptOrigin, StudioEvent, WelcomeProject,
} from '@studio/events';
import { t } from '@studio/i18n';
import { readAttachment } from '../../images/store.js';
import { canonicalPath } from '../../lib/canonical-path.js';
import { briefing, type StarterBriefing } from '../../../instructions/context.js';
import type { AgentBackend, BackendState, ModelPick } from '../backend.js';
import { appServerToolRunner, appServerToolSpecs, APPSERVER_APPROVAL_TOOLS } from '../appserver/tools.js';
import { sessionBriefingContext } from '../briefing-context.js';
import { classifyDestructiveGit, externallyVisibleGit } from '../destructive-git.js';
import { EventLog, SESSION_CLOSED, type TurnObservationOptions, type TurnSummary } from '../event-log.js';
import { publishChangedSkills, type PublishedSkills } from '../session-core.js';
import { shareInFlight, type InFlight } from '../single-flight.js';
import { selectedSkillsAvailable } from '../skills.js';
import { buildPromptContent, formatArtifactAttachments, resolveAttachments, splitAttachments } from '../prompt-content.js';
import { rememberCopilotSession, storedCopilotSession } from '../sessions.js';
import type { StudioToolSinks } from '../studio-tools.js';
import { inWorktree } from '../written-paths.js';
import { runAutopilot } from './autopilot.js';
import { connectCopilot, copilotFailure } from './connection.js';
import { COPILOT_AUTO_MODEL, COPILOT_EFFORTS, listCopilotModels } from './models.js';
import { applyNativeCopilotMode, copilotToolsForMode, isReadOnlyCopilotMode, nativeCopilotMode, permitsCopilotTool } from './modes.js';

interface CopilotSessionOptions extends TurnObservationOptions {
  cwd: string;
  model?: string;
  effort?: EffortLevel | null;
  workspace: WelcomeProject;
  starter?: StarterBriefing;
  tools: StudioToolSinks;
  restoredEvents: readonly StudioEvent[];
  onConnection: (connection: AgentConnection) => void;
  onEvent: (event: StudioEvent) => void;
  onState: (state: BackendState) => void;
  onTurnEnded: (summary: TurnSummary) => void;
}

const TOOL_NAMES: Readonly<Record<string, string>> = {
  bash: 'Bash', powershell: 'Bash', view: 'Read', glob: 'Glob', grep: 'Grep', edit: 'Edit', create: 'Write',
};

function toolInput(name: string, args: unknown): unknown {
  if (!isRecord(args)) return args;
  if (name === 'Read' || name === 'Write' || name === 'Edit') {
    return { ...args, file_path: args['path'], old_string: args['old_str'], new_string: args['new_str'] };
  }
  return args;
}

function contentFor(text: string, attachments: PromptAttachment[], context?: string): MessageOptions {
  const { images, files, elements, skills } = splitAttachments(attachments);
  const input = [text, context, formatArtifactAttachments(attachments)].filter(Boolean).join('\n\n');
  const content = buildPromptContent(input, resolveAttachments([...images, ...files], readAttachment), elements, skills);
  if (typeof content === 'string') return { prompt: content };
  return {
    prompt: content.flatMap((block) => block.type === 'text' ? [block.text] : []).join('\n\n'),
    attachments: content.flatMap((block) => block.type === 'image' ? [{
      type: 'blob' as const, data: block.source.data, mimeType: block.source.media_type,
    }] : []),
  };
}

// gcloud and git credentials the Vitamin Play CLI and git need to read
const COPILOT_READONLY_PATHS = (): string[] => ['.config/gcloud', '.gitconfig', '.config/git', '.npmrc'].map((path) => join(homedir(), path));

export class CopilotSession implements AgentBackend {
  readonly id = randomUUID();
  readonly harness = 'copilot';
  readonly midTurn = 'refuse';
  readonly cwd: string;
  private readonly log: EventLog;
  private readonly lifetime = new AbortController();
  private readonly approvals = new Map<string, { toolCallId: string; resolve: (allowed: boolean) => void }>();
  private client?: CopilotClient;
  private runtime?: RuntimeSession;
  private opening?: Promise<void>;
  private status: AgentConnection['status'] = 'unknown';
  private turn?: { origin: PromptOrigin; cancel: AbortController; work: Promise<void>; interrupting?: Promise<void> };
  private storedRuntime?: string;
  private model?: string;
  private mode: CopilotMode = 'interactive';
  private modesAvailable = false;
  private changingMode = false;
  private studioToolNames: string[] = [];
  private effort: EffortLevel | null;
  private models: ModelChoice[] = [];
  private skills: AgentSkill[] = [];
  private readonly publishedSkills: PublishedSkills = { fingerprint: undefined };
  private readonly skillsRefresh: InFlight<void> = {};

  constructor(private readonly options: CopilotSessionOptions) {
    this.cwd = options.cwd;
    this.model = options.model;
    this.effort = options.effort ?? null;
    const savedMode = options.restoredEvents.findLast((event) => event.type === 'session.settings' && isCopilotMode(event.copilotMode));
    if (savedMode?.type === 'session.settings' && isCopilotMode(savedMode.copilotMode)) this.mode = savedMode.copilotMode;
    this.log = new EventLog({ ...options, sessionId: this.id, emit: options.onEvent });
  }

  get events(): readonly StudioEvent[] { return this.log.events; }
  get lastSeq(): number { return this.log.lastSeq; }
  get storedRows(): number { return this.log.storedRows; }
  get isRestoringTranscript(): boolean { return this.log.isRestoringTranscript; }
  get isStreaming(): boolean { return this.turn !== undefined; }
  get isTurnLive(): boolean { return this.turn !== undefined; }
  get needsAttention(): boolean { return this.approvals.size > 0; }

  eventsSince(sinceSeq?: number): StudioEvent[] { return this.log.since(sinceSeq); }

  welcome(workspace: WelcomeProject): void {
    this.log.push({ type: 'session.welcome', workspace });
  }

  open(): void {
    if (this.opening !== undefined) return;
    if (this.options.restoredEvents.length > 0) this.log.restore(this.options.restoredEvents);
    else this.welcome(this.options.workspace);
    this.log.push({ type: 'session.started', cwd: this.cwd, harnessId: 'copilot' });
    this.log.push({ type: 'session.settings', copilotMode: null, permissionModes: [], connectors: null, skills: [] });
    this.connection('unknown');
    this.opening = this.connect().catch(async (error: unknown) => {
      await this.client?.forceStop().catch(() => undefined);
      this.connection(copilotFailure(error));
    });
  }

  async whenConnected(): Promise<AgentConnection> {
    await this.opening;
    return { status: this.status, harness: 'copilot' };
  }

  private connection(status: AgentConnection['status']): void {
    this.status = status;
    if (!this.lifetime.signal.aborted) this.options.onConnection({ status, harness: 'copilot' });
  }

  private async connect(): Promise<void> {
    const worktree = canonicalPath(this.cwd);
    const { client, status } = await connectCopilot(worktree, this.lifetime.signal);
    if (client === undefined) {
      this.connection(status);
      return;
    }
    this.client = client;
    if (this.lifetime.signal.aborted) return;
    const runTool = appServerToolRunner(this.options.tools, () => this.turn?.cancel.signal);
    const { convertMcpCallToolResult } = await import('@github/copilot-sdk');
    const tools = appServerToolSpecs(this.options.tools).map(({ name, description, inputSchema }) => ({
      name, description, parameters: inputSchema,
      handler: async (input: unknown, invocation: { toolCallId: string }) => {
        if (!permitsCopilotTool(this.mode, name)) return 'This tool is unavailable in the current mode.';
        if (APPSERVER_APPROVAL_TOOLS.includes(name) && !await this.ask(invocation.toolCallId, name, input, description)) {
          return 'The user did not approve this action.';
        }
        if (this.turn?.cancel.signal.aborted !== false) return 'The turn was stopped.';
        const result = await runTool(name, input);
        return convertMcpCallToolResult({
          isError: !result.success,
          content: result.contentItems.flatMap<Parameters<typeof convertMcpCallToolResult>[0]['content'][number]>((item) => {
            if (item.type === 'inputText') return [{ type: 'text' as const, text: item.text }];
            const match = /^data:([^;]+);base64,(.+)$/.exec(item.imageUrl);
            return match === null ? [] : [{ type: 'image' as const, mimeType: match[1]!, data: match[2]! }];
          }),
        });
      },
    }));
    const instructions = briefing(this.options.workspace, {
      ...sessionBriefingContext('copilot', this.cwd),
      starter: this.options.starter,
    });
    this.studioToolNames = tools.map((tool) => tool.name);
    const config: SessionConfig = {
      workingDirectory: worktree,
      streaming: true,
      enableConfigDiscovery: false,
      enableSkills: true,
      skillDirectories: ['.agents/skills', '.github/skills']
        .map((directory) => canonicalPath(join(worktree, directory)))
        .filter((directory) => inWorktree(directory, worktree) !== null),
      permissionMode: 'manual',
      managedSettings: { permissions: { disableBypassPermissionsMode: 'disable' } },
      hooks: { onPreToolUse: ({ toolName }) => permitsCopilotTool(this.mode, toolName)
        ? undefined
        : { permissionDecision: 'deny', permissionDecisionReason: 'This tool is unavailable in the current mode.' } },
      onExitPlanModeRequest: () => ({ approved: false, feedback: 'Present the plan in chat and wait for the user to switch modes.' }),
      sandboxConfig: { enabled: true, userPolicy: { filesystem: { readwritePaths: [worktree, join(homedir(), '.config/gh')], readonlyPaths: COPILOT_READONLY_PATHS() } } },
      skipCustomInstructions: false,
      ...(instructions === undefined ? {} : { systemMessage: { mode: 'append', content: instructions } }),
      availableTools: copilotToolsForMode(this.mode, this.studioToolNames),
      tools,
      onPermissionRequest: this.handlePermission,
    };
    const preferred = this.model;
    const initialModels = await listCopilotModels(client);
    if (this.lifetime.signal.aborted) return;
    const initial = initialModels.find((model) => model.value === preferred);
    const effort = COPILOT_EFFORTS.find((level) => level === this.effort && initial?.supportedEffortLevels?.includes(level));

    const id = storedCopilotSession(this.cwd);
    const existing = id === undefined ? undefined : await client.getSessionMetadata(id);
    if (this.lifetime.signal.aborted) return;
    if (id !== undefined && existing === undefined && !this.events.some((event) => event.type === 'session.boundary' && event.threadId === id)) {
      this.log.push({ type: 'session.boundary', threadId: id, message: t('agent.copilot.sessionEnded') });
    }
    const runtime = id !== undefined && existing !== undefined
      ? await client.resumeSession(id, config)
      : await client.createSession({ ...config, ...(initial === undefined ? {} : { model: initial.value }), ...(effort === undefined ? {} : { reasoningEffort: effort }) });
    this.storedRuntime = existing === undefined ? undefined : id;
    if (this.lifetime.signal.aborted) return;
    const models = initialModels.length > 1 ? initialModels : await listCopilotModels(client, runtime);
    const current = await runtime.rpc.model.getCurrent().catch(() => undefined);
    if (this.lifetime.signal.aborted) return;
    this.models = models;
    const preferredChoice = existing === undefined ? models.find((choice) => choice.value === preferred) : undefined;
    const active = current?.modelId ?? initial?.value;
    const choice = preferredChoice ?? models.find((model) => model.value === active);
    const selected = choice?.value ?? COPILOT_AUTO_MODEL;
    const selectedEffort = COPILOT_EFFORTS.find((level) =>
      level === (preferredChoice === undefined ? current?.reasoningEffort : this.effort)
      && choice?.supportedEffortLevels?.includes(level));
    if (active === undefined ? preferredChoice !== undefined : selected !== active) {
      await runtime.setModel(selected, selectedEffort === undefined ? undefined : { reasoningEffort: selectedEffort });
    }
    if (this.lifetime.signal.aborted) return;
    this.model = selected;
    this.effort = selectedEffort ?? null;
    this.modesAvailable = await applyNativeCopilotMode(runtime, this.mode).catch(() => false);
    if (!this.modesAvailable && this.mode !== 'interactive') throw new Error('Copilot could not restore the chat mode');
    if (this.lifetime.signal.aborted) return;
    this.runtime = runtime;
    runtime.on((event) => this.onRuntimeEvent(event));
    this.log.push({
      type: 'session.settings', model: this.model, models: this.models, effort: this.effort,
      copilotMode: this.modesAvailable ? this.mode : null,
    });
    await shareInFlight(this.skillsRefresh, () => this.publishSkills(runtime));
    this.connection('ok');
    void this.publishQuota();
  }

  private async publishQuota(): Promise<void> {
    try {
      const quota = (await this.client?.rpc.account.getQuota({}))?.quotaSnapshots['premium_interactions'];
      if (quota === undefined || quota.isUnlimitedEntitlement || quota.entitlementRequests <= 0 || this.lifetime.signal.aborted) return;
      const reset = quota.resetDate === undefined ? Number.NaN : Date.parse(quota.resetDate) / 1000;
      this.log.push({
        type: 'usage.limits',
        windows: [{
          kind: 'copilot_premium',
          usedPercent: Math.min(100, Math.max(0, 100 - quota.remainingPercentage)),
          remaining: Math.max(0, quota.entitlementRequests - quota.usedRequests),
          total: quota.entitlementRequests,
          ...(Number.isFinite(reset) ? { resetsAt: reset } : {}),
        }],
      });
    } catch {
      // Quota is a courtesy reading: a client without the call, or a refused one, shows no row.
    }
  }

  refreshSkills(): Promise<void> {
    const runtime = this.runtime;
    if (runtime === undefined || this.lifetime.signal.aborted) return Promise.resolve();
    return shareInFlight(this.skillsRefresh, () => this.publishSkills(runtime, true));
  }

  private async publishSkills(runtime: RuntimeSession, reload = false): Promise<void> {
    let skills: AgentSkill[] = [];
    let unavailable = false;
    try {
      if (reload) {
        const diagnostics = await runtime.rpc.skills.reload();
        unavailable = diagnostics.errors.length > 0;
      }
      const catalog = await runtime.rpc.skills.list();
      skills = catalog.skills.flatMap(({ enabled, userInvocable, commandName, name, description, path }) => {
        const command = commandName ?? name;
        if (!enabled || !userInvocable || !/^[\w][\w.:-]*$/.test(command)) return [];
        return [{ name: command, description, agent: 'copilot' as const, ...(path === undefined ? {} : { path }) }];
      });
    } catch {
      unavailable = true;
    }
    if (this.lifetime.signal.aborted) return;
    this.skills = skills;
    publishChangedSkills(this.log, this.publishedSkills, skills, unavailable);
  }

  prompt(text: string, attachments: PromptAttachment[] = [], context?: string, origin: PromptOrigin = 'user', display?: { origin: PromptOrigin; hidden?: true }): boolean {
    if (this.runtime === undefined || this.turn !== undefined || this.changingMode || this.lifetime.signal.aborted) return false;
    if (!selectedSkillsAvailable(attachments, this.skills)) return false;
    const runtime = this.runtime;
    const cancel = new AbortController();
    const turn = { origin: display?.origin ?? origin, cancel, work: Promise.resolve() };
    this.turn = turn;
    const turnId = this.log.beginTurn(turn.origin);
    this.log.push({ type: 'turn.started', turnId });
    this.log.push({
      type: 'message.user', turnId, messageId: randomUUID(), text, origin: turn.origin,
      ...(display?.hidden ? { hidden: true } : {}),
      ...(attachments.length === 0 ? {} : { attachments }),
    });
    this.publishState();
    turn.work = this.runTurn(runtime, text, attachments, context, turn);
    return true;
  }

  private async runTurn(runtime: RuntimeSession, text: string, attachments: PromptAttachment[], context: string | undefined, turn: NonNullable<CopilotSession['turn']>): Promise<void> {
    let stopReason = 'completed';
    try {
      if (this.modesAvailable && !await applyNativeCopilotMode(runtime, this.mode)) throw new Error('Copilot could not apply the chat mode');
      if (turn.cancel.signal.aborted) return;
      const message = contentFor(text, attachments, context);
      if (this.mode === 'ask') {
        message.prompt += '\n\nThis request is in Ask mode. Use inspection tools as needed and leave project files and the canvas unchanged for this request.';
      }
      if (this.modesAvailable) message.agentMode = nativeCopilotMode(this.mode);
      if (this.mode === 'autopilot') await runAutopilot(runtime, message, turn.cancel.signal);
      else await runtime.sendAndWait(message, 30 * 60_000);
      if (!turn.cancel.signal.aborted) this.recordRuntime();
    } catch (error) {
      if (!turn.cancel.signal.aborted) {
        await runtime.abort().catch(() => undefined);
        stopReason = 'error';
        const status = copilotFailure(error);
        const code = status === 'unauthenticated' ? 'unauthenticated' : 'unknown';
        this.log.push({ type: 'session.error', message: '', code });
        if (status !== 'error') this.connection(status);
      }
    } finally {
      await turn.interrupting?.catch(() => undefined);
      if (turn.cancel.signal.aborted) stopReason = this.lifetime.signal.aborted ? SESSION_CLOSED : 'interrupted';
      this.settleApprovals();
      void this.publishQuota();
      this.log.cancelOpenToolCalls('');
      const tally = this.log.turnTally();
      this.turn = undefined;
      if (tally !== undefined) {
        this.log.push({
          type: 'turn.ended', turnId: tally.turnId, stopReason, durationMs: tally.durationMs,
          isError: stopReason === 'error', filesChanged: tally.filesChanged,
        });
        this.options.onTurnEnded({ ...tally, stopReason, origin: turn.origin });
      }
      this.publishState();
    }
  }

  private recordRuntime(): void {
    const id = this.runtime?.sessionId;
    if (id === undefined || this.storedRuntime === id) return;
    rememberCopilotSession(this.cwd, id);
    this.storedRuntime = id;
  }

  private onRuntimeEvent(event: SessionEvent): void {
    if (this.turn === undefined || this.turn.cancel.signal.aborted) return;
    switch (event.type) {
      case 'assistant.message_delta': {
        const { messageId, deltaContent } = event.data;
        const blockId = this.log.currentBlock(messageId) ?? this.log.openBlock(messageId, 'text');
        this.log.push({ type: 'text.delta', blockId, delta: deltaContent });
        break;
      }
      case 'assistant.message': {
        this.recordRuntime();
        const { messageId, content } = event.data;
        const existing = this.log.currentBlock(messageId);
        if (existing === undefined && !content) break;
        const blockId = existing ?? this.log.openBlock(messageId, 'text');
        if (existing === undefined) this.log.push({ type: 'text.start', blockId });
        this.log.push({ type: 'text.end', blockId, text: content });
        this.log.closeBlock(messageId);
        break;
      }
      case 'tool.execution_start': {
        const { toolCallId, toolName, arguments: args } = event.data;
        const name = TOOL_NAMES[toolName] ?? toolName;
        this.log.ensureToolStart(toolCallId, name, toolInput(name, args), 'in_progress', { source: 'stream', agentId: event.agentId });
        break;
      }
      case 'tool.execution_complete': {
        const { toolCallId, success, result } = event.data;
        this.log.endTool(toolCallId, success ? 'completed' : 'failed', { result: result?.content });
        break;
      }
    }
  }

  private readonly handlePermission: PermissionHandler = async (request) => {
    if (isReadOnlyCopilotMode(this.mode) && (request.kind === 'write' || request.kind === 'shell')) {
      return { kind: 'denied-no-approval-rule-and-could-not-request-from-user' };
    }
    if (request.kind === 'custom-tool' && !request.managedApprovalRequired) return { kind: 'approve-once' };
    if (request.kind !== 'shell' && request.kind !== 'write' && request.kind !== 'read' && request.kind !== 'custom-tool') return { kind: 'denied-no-approval-rule-and-could-not-request-from-user' };
    if (this.mode === 'autopilot' && !(request.kind === 'shell' && (classifyDestructiveGit(request.fullCommandText) !== undefined || externallyVisibleGit(request.fullCommandText)))) return { kind: 'approve-once' };
    const target = request.kind === 'shell' ? request.fullCommandText
      : request.kind === 'write' ? request.fileName
        : request.kind === 'read' ? request.path : request.toolName;
    const allowed = await this.ask(request.toolCallId ?? randomUUID(), request.kind === 'shell' ? 'Bash' : request.kind, request.kind === 'shell' ? { command: target } : { path: target }, target);
    return allowed ? { kind: 'approve-once' } : { kind: 'denied-interactively-by-user' };
  };

  private ask(toolCallId: string, toolName: string, input: unknown, description: string): Promise<boolean> {
    if (this.turn?.cancel.signal.aborted !== false) return Promise.resolve(false);
    const requestId = randomUUID();
    return new Promise((resolve) => {
      this.approvals.set(requestId, { toolCallId, resolve });
      this.log.holdTurnSilence();
      this.log.push({
        type: 'permission.requested', requestId, toolCallId, toolName, input, description,
        options: [
          { optionId: 'allow_once', kind: 'allow_once', label: t('chat.permission.approve') },
          { optionId: 'reject_once', kind: 'reject_once', label: t('chat.permission.deny') },
        ],
      });
      this.publishState();
    });
  }

  respond(requestId: string, optionId: string): boolean {
    if (optionId !== 'allow_once' && optionId !== 'reject_once') return false;
    return this.resolveApproval(requestId, optionId === 'allow_once' ? 'allow_once' : 'deny');
  }

  private resolveApproval(requestId: string, outcome: 'allow_once' | 'deny' | 'canceled'): boolean {
    const held = this.approvals.get(requestId);
    if (held === undefined) return false;
    this.approvals.delete(requestId);
    this.log.push({ type: 'permission.resolved', requestId, toolCallId: held.toolCallId, outcome });
    if (this.approvals.size === 0) this.log.releaseTurnSilence();
    held.resolve(outcome === 'allow_once');
    this.publishState();
    return true;
  }

  private settleApprovals(): void {
    for (const id of this.approvals.keys()) this.resolveApproval(id, 'canceled');
  }

  private publishState(): void {
    this.options.onState({ isStreaming: this.isStreaming, isTurnLive: this.isTurnLive, midTurn: this.midTurn, needsAttention: this.needsAttention });
  }

  async setCopilotMode(mode: CopilotMode): Promise<boolean> {
    const runtime = this.runtime;
    if (!isCopilotMode(mode) || runtime === undefined || !this.modesAvailable || this.isTurnLive || this.changingMode || this.lifetime.signal.aborted) return false;
    if (mode === this.mode) return true;
    const apply = async (next: CopilotMode): Promise<boolean> => {
      const updated = await runtime.rpc.options.update({ availableTools: copilotToolsForMode(next, this.studioToolNames) });
      return updated.success && await applyNativeCopilotMode(runtime, next);
    };
    this.changingMode = true;
    try {
      if (!await apply(mode)) throw new Error('Copilot refused the chat mode');
      if (this.lifetime.signal.aborted) return false;
      this.mode = mode;
      this.log.push({ type: 'session.settings', copilotMode: mode });
      return true;
    } catch {
      if (!this.lifetime.signal.aborted && !await apply(this.mode).catch(() => false)) {
        this.runtime = undefined;
        await this.client?.forceStop().catch(() => undefined);
        this.connection('error');
      }
      return false;
    } finally {
      this.changingMode = false;
    }
  }

  setPermissionMode(mode: PermissionMode): Promise<boolean> { return Promise.resolve(mode === 'default'); }
  answerQuestion(): boolean { return false; }
  dismissQuestion(): Promise<boolean> { return Promise.resolve(false); }

  async setModel(model: string): Promise<ModelPick> {
    if (this.runtime === undefined || this.isStreaming || this.changingMode || !this.models.some((choice) => choice.value === model)) return { accepted: false };
    try {
      await this.runtime.setModel(model);
      this.model = model;
      this.effort = null;
      this.log.push({ type: 'session.settings', model, effort: null });
      return { accepted: true };
    } catch {
      return { accepted: false };
    }
  }

  async setEffort(effort: EffortLevel | null): Promise<void> {
    if (this.runtime === undefined || this.model === undefined || this.isStreaming || this.changingMode) return;
    const accepted = this.models.find((model) => model.value === this.model)?.supportedEffortLevels;
    const level = COPILOT_EFFORTS.find((candidate) => candidate === effort);
    if (effort !== null && (level === undefined || !accepted?.includes(level))) return;
    await this.runtime.setModel(this.model, level === undefined ? undefined : { reasoningEffort: level });
    this.effort = effort;
    this.log.push({ type: 'session.settings', effort });
  }

  async interrupt(): Promise<void> {
    const turn = this.turn;
    if (turn === undefined) return;
    turn.interrupting ??= this.runtime?.abort();
    turn.cancel.abort();
    this.settleApprovals();
    await turn.interrupting;
  }

  async close(): Promise<void> {
    this.lifetime.abort();
    this.turn?.cancel.abort();
    this.settleApprovals();
    await this.client?.forceStop().catch(() => undefined);
    await this.opening;
    await this.client?.forceStop().catch(() => undefined);
    await this.turn?.work;
    this.log.push({ type: 'session.ended', reason: 'completed' });
  }
}
