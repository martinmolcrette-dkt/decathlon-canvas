import { useId } from 'react';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import type { BlankTemplate } from '@studio/events';
import { t, type StringKey } from '@studio/i18n';
import { Dialog } from '../overlay/Dialog.js';

const STROKE = 'var(--color-text-secondary)';

function DashboardArt(): React.JSX.Element {
  return (
    <svg viewBox="0 0 160 100" width="100%" aria-hidden="true" fill="none" stroke={STROKE} strokeWidth="1" strokeLinecap="round">
      <rect x="6" y="6" width="148" height="88" rx="6" />
      <path d="M6 24h148M40 24v70" />
      <path d="M14 15h14M14 36h18M14 46h18M14 56h18" />
      <rect x="50" y="34" width="46" height="20" rx="3" />
      <rect x="104" y="34" width="42" height="20" rx="3" />
    </svg>
  );
}

function ScratchArt(): React.JSX.Element {
  return (
    <svg viewBox="0 0 160 100" width="100%" aria-hidden="true" fill="none" stroke={STROKE} strokeWidth="1" strokeLinecap="round" strokeDasharray="4 5">
      <rect x="6" y="6" width="148" height="88" rx="6" />
      <path d="M80 40v20M70 50h20" strokeDasharray="none" />
    </svg>
  );
}

const CHOICES: readonly { template: BlankTemplate; title: StringKey; body: StringKey; art: () => React.JSX.Element }[] = [
  { template: 'dashboard', title: 'projects.newDraft.dashboard.title', body: 'projects.newDraft.dashboard.body', art: DashboardArt },
  { template: 'scratch', title: 'projects.newDraft.scratch.title', body: 'projects.newDraft.scratch.body', art: ScratchArt },
];

export function NewDraftDialog({ isOpen, onChoose, onDismiss }: {
  isOpen: boolean;
  onChoose: (template: BlankTemplate) => void;
  onDismiss: () => void;
}): React.JSX.Element {
  const titleId = useId();
  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onDismiss();
      }}
      purpose="info"
      width={640}
      aria-labelledby={titleId}
      data-testid="new-draft-dialog"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20, padding: 24 }}>
        <Heading level={2} id={titleId} tabIndex={-1} data-autofocus="" style={{ outline: 'none' }}>
          {t('projects.newDraft.title')}
        </Heading>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
          {CHOICES.map(({ template, title, body, art: Art }) => (
            <button
              key={template}
              type="button"
              onClick={() => { onChoose(template); }}
              data-testid={`new-draft-${template}`}
              style={{
                flex: '1 1 240px', display: 'flex', flexDirection: 'column', gap: 12, padding: 16, textAlign: 'start',
                cursor: 'pointer', color: 'inherit', font: 'inherit', background: 'var(--color-background-surface)',
                border: '1px solid var(--color-border)', borderRadius: 'var(--radius-page)',
              }}
            >
              <div style={{ padding: 8, background: 'var(--color-background-muted)', borderRadius: 'var(--radius-element)' }}><Art /></div>
              <Text type="body" weight="semibold">{t(title)}</Text>
              <Text type="supporting" color="secondary">{t(body)}</Text>
            </button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
