import { useCallback, useEffect, useState } from 'react';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import type { RegistryAuthStatus } from '@studio/events';
import { t, type StringKey } from '@studio/i18n';
import { studio } from '../bridge.js';
import { KeyIcon } from '../icons/glyphs.js';
import { ignoreRefusal } from '../refusal.js';
import { RAIL_CONTROL } from './Rail.js';
import { RegistryAuthDialog } from './RegistryAuthDialog.js';

const STATUS_KEY: Record<RegistryAuthStatus | 'checking', StringKey> = {
  checking: 'rail.registry.checking',
  'signed-in': 'rail.registry.signedIn',
  'signed-out': 'rail.registry.signedOut',
  unknown: 'rail.registry.unknown',
};

const DOT: Record<RegistryAuthStatus | 'checking', string> = {
  checking: 'var(--color-text-secondary)',
  'signed-in': 'var(--color-icon-green)',
  'signed-out': 'var(--color-icon-red)',
  unknown: 'var(--color-text-secondary)',
};

/** The design system registry sign-in, read through the user's own npm setup; a press reads it again. */
export function RailRegistryAuth(): React.JSX.Element {
  const [status, setStatus] = useState<RegistryAuthStatus | 'checking'>('checking');
  const [isOpen, setOpen] = useState(false);
  const check = useCallback((): void => {
    setStatus('checking');
    void studio().registryAuth().then(setStatus, ignoreRefusal('rail', 'registry auth'));
  }, []);
  useEffect(() => {
    check();
    window.addEventListener('focus', check);
    return () => { window.removeEventListener('focus', check); };
  }, [check]);
  const label = t(STATUS_KEY[status]);
  return (
    <>
    <Tooltip content={label} placement="end">
      <span style={{ position: 'relative', display: 'inline-flex' }}>
        <IconButton
          variant="ghost"
          size="lg"
          label={label}
          icon={<Icon icon={KeyIcon} size="md" />}
          style={RAIL_CONTROL}
          data-testid="rail-registry-auth"
          data-status={status}
          onClick={() => { setOpen(true); }}
        />
        <span aria-hidden="true" style={{ position: 'absolute', top: 6, insetInlineEnd: 6, width: 6, height: 6, borderRadius: '50%', background: DOT[status] }} />
      </span>
    </Tooltip>
    <RegistryAuthDialog isOpen={isOpen} onDismiss={() => { setOpen(false); }} onChanged={setStatus} />
    </>
  );
}
