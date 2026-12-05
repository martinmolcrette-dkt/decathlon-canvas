import { useCallback, useEffect, useMemo, useState } from 'react';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Text } from '@astryxdesign/core/Text';
import type { LayerRow } from '@studio/events';
import { t } from '@studio/i18n';
import { studio } from '../bridge.js';
import { ChevronDownIcon, ForwardIcon, GlyphLayerElement, GlyphLayerText, ReloadIcon } from '../icons/glyphs.js';
import { HAIRLINE, SURFACE } from '../panels/rowGeometry.js';
import { ignoreRefusal } from '../refusal.js';
import { ancestorKeys, openByDefault, visibleLayers, type VisibleLayer } from './tree.js';

const INDENT = 14;
const ROW_HEIGHT = 28;

type Read = { phase: 'loading' } | { phase: 'failed' } | { phase: 'ready'; root: LayerRow; truncated: boolean };

export interface LayersPanelProps {
  docId: string | null;
  frameId: string | null;
  /** Changes when the Frame's page loads again, so the tree is read again. */
  reloadKey: string;
  /** The `domPath` of the element picked on the canvas, if it is in this Frame. */
  selectedPath: string | null;
  onSelect: (path: string) => void;
}

function Row({ layer, isSelected, onToggle, onSelect }: { layer: VisibleLayer; isSelected: boolean; onToggle: () => void; onSelect: () => void }): React.JSX.Element {
  const { row, depth, isOpen } = layer;
  const hasChildren = row.children.length > 0 && row.kind === 'element';
  const label = row.kind === 'text' ? row.text ?? '' : row.tag;
  return (
    <div
      role="treeitem"
      aria-selected={isSelected}
      aria-expanded={hasChildren ? isOpen : undefined}
      data-testid="layer-row"
      onClick={onSelect}
      style={{
        display: 'flex', alignItems: 'center', gap: 6, height: ROW_HEIGHT, paddingInlineStart: 8 + depth * INDENT, paddingInlineEnd: 8,
        cursor: 'pointer', borderRadius: 'var(--radius-sm)', minWidth: 0,
        backgroundColor: isSelected ? 'var(--color-background-selected, var(--color-background-hover))' : undefined,
      }}
    >
      <span
        aria-hidden="true"
        onClick={(event) => { event.stopPropagation(); if (hasChildren) onToggle(); }}
        style={{ display: 'flex', width: 14, flex: '0 0 14px', color: 'var(--color-text-secondary)', visibility: hasChildren ? 'visible' : 'hidden' }}
      >
        <Icon icon={isOpen ? ChevronDownIcon : ForwardIcon} size="sm" color="inherit" />
      </span>
      <span aria-hidden="true" style={{ display: 'flex', flex: '0 0 auto', color: 'var(--color-text-secondary)' }}>
        {row.kind === 'text' ? <GlyphLayerText size={14} color="inherit" mode="raw" /> : <GlyphLayerElement size={14} color="inherit" mode="raw" />}
      </span>
      <Text type="body" {...(row.kind === 'text' ? { weight: 'medium' as const } : {})} color="primary" maxLines={1} style={{ flex: '0 1 auto', minWidth: 0 }}>{label}</Text>
      {row.kind === 'element' && row.classes.length > 0 && (
        <Text type="supporting" color="secondary" maxLines={1} style={{ flex: '0 1 auto', minWidth: 0 }}>{row.classes.map((name) => `.${name}`).join(' ')}</Text>
      )}
    </div>
  );
}

/** The page's elements as a tree; a press on a row picks that element on the canvas. */
export function LayersPanel({ docId, frameId, reloadKey, selectedPath, onSelect }: LayersPanelProps): React.JSX.Element {
  const [read, setRead] = useState<Read>({ phase: 'loading' });
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const load = useCallback((): void => {
    if (docId === null || frameId === null) return;
    setRead({ phase: 'loading' });
    void studio().layersRead({ docId, frameId }).then((answer) => {
      if (!answer.ok) { setRead({ phase: 'failed' }); return; }
      setOpen(openByDefault(answer.root));
      setRead({ phase: 'ready', root: answer.root, truncated: answer.truncated });
    }, ignoreRefusal('rail', 'layers read'));
  }, [docId, frameId]);
  useEffect(load, [load, reloadKey]);

  useEffect(() => {
    if (read.phase !== 'ready' || selectedPath === null) return;
    const above = ancestorKeys(read.root, selectedPath);
    if (above.length > 0) setOpen((current) => new Set([...current, ...above]));
  }, [read, selectedPath]);

  const rows = useMemo(() => (read.phase === 'ready' ? visibleLayers(read.root, open) : []), [read, open]);
  const toggle = (key: string): void => {
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  };

  return (
    <VStack gap={0} height="100%" data-testid="layers-panel" style={{ flex: '1 1 auto', minWidth: 0, ...SURFACE, borderRight: HAIRLINE }}>
      <HStack align="center" justify="between" style={{ padding: 'var(--spacing-3)', paddingBlockEnd: 0 }}>
        <Text type="supporting" weight="medium" color="primary">{t('rail.layers')}</Text>
        <IconButton
          label={t('rail.layers.refresh')}
          tooltip={t('rail.layers.refresh')}
          variant="ghost"
          size="sm"
          icon={<Icon icon={ReloadIcon} size="sm" color="inherit" />}
          style={{ marginBlock: -14 }}
          onClick={load}
          data-testid="layers-refresh"
        />
      </HStack>
      <div role="tree" aria-label={t('rail.layers.panel.label')} style={{ flex: 1, overflow: 'auto', padding: 'var(--spacing-3)', paddingBlockStart: 'var(--spacing-2)', minHeight: 0 }}>
        {frameId === null ? (
          <Text type="body" color="secondary">{t('rail.layers.empty')}</Text>
        ) : read.phase === 'loading' ? (
          <Text type="body" color="secondary">{t('rail.layers.loading')}</Text>
        ) : read.phase === 'failed' ? (
          <Text type="body" color="secondary">{t('rail.layers.unavailable')}</Text>
        ) : (
          <>
            {rows.map((layer) => (
              <Row
                key={layer.key}
                layer={layer}
                isSelected={layer.row.kind === 'element' && layer.row.path === selectedPath}
                onToggle={() => { toggle(layer.key); }}
                onSelect={() => { onSelect(layer.row.path); }}
              />
            ))}
            {read.truncated && <Text type="supporting" color="secondary">{t('rail.layers.truncated')}</Text>}
          </>
        )}
      </div>
    </VStack>
  );
}
