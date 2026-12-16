import type { EventView } from '@industryfour/core';
import { useI18n } from '../i18n/i18n.tsx';
import { eventSentence, segmentsOf } from '../lib/event-text.ts';

/** The sentence of an event with the names in bold ("Petra Lang hat die Firma angelegt"). */
export function EventSentence({ event }: { event: EventView }) {
  const { t, template } = useI18n();
  const { key, names } = eventSentence(event);
  return (
    <>
      {segmentsOf(template(key), names).map((segment, index) => {
        if (segment.placeholder === 'actor' && event.actor.kind === 'system') {
          return (
            <span className="nowrap" key={index}>
              <strong>{t('actor.system')}</strong>{' '}
              <span className="actor-tag actor-tag-system">{t('actor.systemTag')}</span>
            </span>
          );
        }
        if (segment.placeholder === 'actor' || segment.placeholder === 'subject') {
          return <strong key={index}>{segment.text}</strong>;
        }
        return <span key={index}>{segment.text}</span>;
      })}
    </>
  );
}
