import { Bot, Cpu } from 'lucide-react';
import type { EventActorKind } from '@industryfour/core';
import { useI18n } from '../i18n/i18n.tsx';
import { initialsOf } from '../lib/initials.ts';

/** Round avatar of a human with initials (building block "Avatar"). */
export function HumanAvatar({ name }: { name: string }) {
  const { t } = useI18n();
  return (
    <span className="avatar avatar-human avatar-sm" role="img" aria-label={t('actor.human')}>
      {initialsOf(name)}
    </span>
  );
}

interface ActorAvatarProps {
  kind: EventActorKind;
  name: string | null;
  size?: 'sm' | 'md' | 'lg';
  /** Task_12: state dot of an agent ("arbeitet", "angehalten"). */
  dot?: { className: string; label: string } | null | undefined;
}

/** Avatar for human, AI agent or system: shape, content and label (design "Mensch, KI-Agent, System"). */
export function ActorAvatar({ kind, name, size = 'sm', dot }: ActorAvatarProps) {
  const { t } = useI18n();
  const sizeClass = size === 'md' ? '' : ` avatar-${size}`;
  if (kind === 'human') {
    return (
      <span className={`avatar avatar-human${sizeClass}`} role="img" aria-label={t('actor.human')}>
        {initialsOf(name ?? '')}
      </span>
    );
  }
  const Icon = kind === 'agent' ? Bot : Cpu;
  return (
    <span
      className={`avatar avatar-${kind}${sizeClass}`}
      role="img"
      aria-label={t(kind === 'agent' ? 'actor.agent' : 'actor.system')}
    >
      <Icon className="icon" aria-hidden="true" />
      {dot ? (
        <span className={`avatar-dot ${dot.className}`} title={dot.label}>
          <span className="sr-only">{dot.label}</span>
        </span>
      ) : null}
    </span>
  );
}
