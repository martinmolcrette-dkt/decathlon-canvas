import { useId } from 'react';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import type { BlankTemplate } from '@studio/events';
import { t, type StringKey } from '@studio/i18n';
import { Dialog } from '../overlay/Dialog.js';

const STROKE = 'var(--color-text-secondary)';

function DashboardArt(): React.JSX.Element {
  return (
    <svg viewBox="0 0 160 100" width="100%" aria-hidden="true" fill="none" stroke={STROKE} strokeWidth="2" strokeLinecap="round">
      <rect x="6" y="6" width="148" height="88" rx="8" />
      <path d="M44 6v88M44 24h110" />
      <path d="M14 18h22M14 34h22M14 46h22" />
      <rect x="54" y="34" width="44" height="22" rx="4" />
      <rect x="106" y="34" width="40" height="22" rx="4" />
      <path d="M54 82l14-12 12 6 16-16 14 8 14-10" />
    </svg>
  );
}

function ScratchArt(): React.JSX.Element {
  return (
    <svg viewBox="0 0 160 100" width="100%" aria-hidden="true" fill="none" stroke={STROKE} strokeWidth="2" strokeLinecap="round" strokeDasharray="5 6">
      <rect x="6" y="6" width="148" height="88" rx="8" />
      <path d="M80 36v28M66 50h28" strokeDasharray="none" />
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
