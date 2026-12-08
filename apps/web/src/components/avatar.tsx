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
}

/** Avatar for human, AI agent or system: shape, content and label (design "Mensch, KI-Agent, System"). */
export function ActorAvatar({ kind, name, size = 'sm' }: ActorAvatarProps) {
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
    </span>
  );
}
