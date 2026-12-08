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
