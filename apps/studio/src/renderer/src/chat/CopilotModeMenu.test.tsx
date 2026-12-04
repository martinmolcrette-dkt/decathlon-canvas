import '../testing/dom.js';
import { expect, it, mock } from 'bun:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { LayerProvider } from '@astryxdesign/core/Layer';
import type { ClientCommand, StudioBridge } from '@studio/events';
import { t } from '@studio/i18n';
import { CopilotModeMenu } from './CopilotModeMenu.js';

it('sends the selected mode to the current Copilot chat and reflects the confirmed setting', async () => {
  const previous = window.studio;
  const agentCommand = mock(async (_command: ClientCommand) => ({ accepted: true }));
  window.studio = { ...previous, agentCommand } as StudioBridge;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<LayerProvider><CopilotModeMenu mode="interactive" sessionId="chat-1" isDisabled={false} /></LayerProvider>));
    const trigger = container.querySelector<HTMLButtonElement>('[data-testid="chat-copilot-mode"]');
    expect(trigger?.textContent).toBe(t('agent.copilot.mode.interactive'));
    await act(async () => trigger?.click());
    const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="chat-copilot-mode-row"]')];
    expect(rows.map((row) => row.getAttribute('data-value'))).toEqual(['ask', 'interactive', 'plan', 'autopilot']);
    await act(async () => rows[3]?.click());
    expect(agentCommand).toHaveBeenCalledWith({ type: 'session.setCopilotMode', mode: 'autopilot', sessionId: 'chat-1' });
    expect(trigger?.textContent).toBe(t('agent.copilot.mode.interactive'));
    await act(async () => root.render(<LayerProvider><CopilotModeMenu mode="autopilot" sessionId="chat-1" isDisabled /></LayerProvider>));
    expect(trigger?.textContent).toBe(t('agent.copilot.mode.autopilot'));
    expect(trigger?.disabled).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    window.studio = previous;
  }
});
