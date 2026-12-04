import type { CopilotSession, MessageOptions, SessionEvent } from '@github/copilot-sdk';

export async function runAutopilot(
  runtime: CopilotSession, message: MessageOptions, signal: AbortSignal,
): Promise<void> {
  const stop = AbortSignal.any([signal, AbortSignal.timeout(30 * 60_000)]);
  stop.throwIfAborted();
  return new Promise((resolve, reject) => {
    let messageId: string | undefined;
    let started = false;
    let completed = false;
    let settled = false;
    const early: SessionEvent[] = [];

    const finish = (error?: Error): void => {
      if (settled) return;
      settled = true;
      unsubscribe();
      stop.removeEventListener('abort', onAbort);
      if (error === undefined) resolve();
      else reject(error);
    };
    const onAbort = (): void => finish(stop.reason);
    const observe = (event: SessionEvent): void => {
      if (event.agentId) return;
      switch (event.type) {
        case 'user.message':
          started ||= event.data.messageId === messageId;
          break;
        case 'session.warning':
          if (event.data.warningType === 'policy_blocked' && event.data.originatingMessageId === messageId) {
            started = true;
            completed = true;
          }
          break;
        case 'session.task_complete':
          if (started && event.data.success !== false) completed = true;
          break;
        case 'session.autopilot_stopped':
          if (event.data.requestId !== messageId && !(started && event.data.requestId === undefined)) break;
          if (event.data.reason === 'aborted' || event.data.reason === 'error') finish(new Error(event.data.reason));
          else finish();
          break;
        case 'session.idle':
          if (!started) break;
          if (event.data.aborted) finish(new Error('Autopilot was interrupted'));
          // Older runtimes go idle after task_complete without emitting autopilot_stopped.
          else if (completed || event.data.mode !== 'autopilot') finish();
          break;
        case 'session.error':
          if (event.data.originatingMessageId === undefined || event.data.originatingMessageId === messageId) {
            finish(new Error(event.data.message));
          }
          break;
      }
    };
    const unsubscribe = runtime.on((event) => {
      if (messageId === undefined) early.push(event);
      else observe(event);
    });
    stop.addEventListener('abort', onAbort, { once: true });
    void runtime.send(message).then((id) => {
      if (settled) return;
      messageId = id;
      for (const event of early) observe(event);
      early.length = 0;
    }, finish);
  });
}
