import { useCallback, useEffect, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import type { SdlcSkill, SdlcStatus } from '@studio/events';
import { t } from '@studio/i18n';
import { studio } from '../bridge.js';
import { HAIRLINE, SURFACE } from '../panels/rowGeometry.js';
import { ignoreRefusal } from '../refusal.js';

const AGENT_PREFIX = 'bmad-agent-';

type Install = 'idle' | 'running' | 'failed';

function SkillList({ title, skills, onRun }: { title: string; skills: readonly SdlcSkill[]; onRun: (skill: SdlcSkill) => void }): React.JSX.Element | null {
  if (skills.length === 0) return null;
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <Text type="supporting" weight="medium" color="secondary">{title}</Text>
      {skills.map((skill) => (
        <button
          key={skill.name}
          type="button"
          onClick={() => { onRun(skill); }}
          data-testid={`sdlc-skill-${skill.name}`}
          style={{ all: 'unset', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 2, padding: '8px 10px', borderRadius: 'var(--radius-md)', boxSizing: 'border-box' }}
        >
          <Text type="body" weight="medium" color="primary" maxLines={1}>{`/${skill.name}`}</Text>
          {skill.description !== '' && <Text type="supporting" color="secondary" maxLines={2}>{skill.description}</Text>}
        </button>
      ))}
    </section>
  );
}

/** The SDLC agents and skills a project holds; a press sends one to the Onlook Agent. */
export function SdlcPanel({ onRun }: { onRun: (skill: SdlcSkill) => void }): React.JSX.Element {
  const [status, setStatus] = useState<SdlcStatus | undefined>();
  const [install, setInstall] = useState<Install>('idle');
  const read = useCallback((): void => {
    void studio().sdlcStatus().then(setStatus, ignoreRefusal('rail', 'sdlc status'));
  }, []);
  useEffect(read, [read]);

  const runInstall = (): void => {
    setInstall('running');
    void studio().sdlcInstall().then((result) => {
      setInstall(result.ok ? 'idle' : 'failed');
      void studio().agentCommand({ type: 'skills.refresh' }).catch(ignoreRefusal('rail', 'skills refresh'));
      read();
    }, ignoreRefusal('rail', 'sdlc install'));
  };

  return (
    <VStack gap={0} height="100%" data-testid="sdlc-panel" style={{ flex: '1 1 auto', minWidth: 0, ...SURFACE, borderRight: HAIRLINE }}>
      <HStack align="center" style={{ padding: 'var(--spacing-3)', paddingBlockEnd: 0 }}>
        <Text type="supporting" weight="medium" color="primary">{t('rail.sdlc')}</Text>
      </HStack>
      <div style={{ flex: 1, overflowY: 'auto', padding: 'var(--spacing-3)', minHeight: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
      {status === undefined ? (
        <Text type="body" color="secondary">{t('rail.sdlc.loading')}</Text>
      ) : !status.installed ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Heading level={3}>{t('rail.sdlc.empty.title')}</Heading>
          <Text type="body" color="secondary">{t('rail.sdlc.empty.body')}</Text>
          {install === 'failed' && <Text type="supporting" color="secondary">{t('rail.sdlc.failed')}</Text>}
          <div>
            <Button
              variant="primary"
              label={install === 'running' ? t('rail.sdlc.installing') : t('rail.sdlc.install')}
              isDisabled={install === 'running'}
              onClick={runInstall}
              data-testid="sdlc-install"
            />
          </div>
        </div>
      ) : (
        <>
          {!status.customized && (
            <div data-testid="sdlc-custom" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 'var(--spacing-3)', border: HAIRLINE, borderRadius: 'var(--radius-md)' }}>
              <Text type="body" weight="medium" color="primary">{t('rail.sdlc.custom.title')}</Text>
              <Text type="supporting" color="secondary">{install === 'failed' ? t('rail.sdlc.failed') : t('rail.sdlc.custom.body')}</Text>
              <div>
                <Button
                  variant="secondary"
                  label={install === 'running' ? t('rail.sdlc.installing') : t('rail.sdlc.custom.apply')}
                  isDisabled={install === 'running'}
                  onClick={runInstall}
                  data-testid="sdlc-apply"
                />
              </div>
            </div>
          )}
          <SkillList title={t('rail.sdlc.agents')} skills={status.skills.filter((skill) => skill.name.startsWith(AGENT_PREFIX))} onRun={onRun} />
          <SkillList title={t('rail.sdlc.skills')} skills={status.skills.filter((skill) => !skill.name.startsWith(AGENT_PREFIX))} onRun={onRun} />
        </>
      )}
      </div>
    </VStack>
  );
}
