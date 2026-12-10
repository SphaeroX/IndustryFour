import { LOGIN_NAME_MAX_LENGTH, LOGIN_NAME_PATTERN } from '../tenants/mail-domain.ts';
import { s, type Infer } from '../validation/schema.ts';
import type { AnomalyKind, DecisionSettings } from './anomalies.ts';
import type { ClassificationFields } from './decision.ts';

/**
 * Mailbox (Task_14): every actor has a mailbox behind its address, collective
 * addresses (Sammeladressen) belong to an org unit. Messages are the ones of
 * the table `messages` (Task_12); there is no second messaging system.
 */

export const MAIL_BODY_MAX_CHARS = 4000;
/** An address as given by the inbound interface (outside sender or company address). */
export const MAIL_ADDRESS_PATTERN = /^[a-z0-9._+-]{1,64}@[a-z0-9.-]{1,180}$/i;

export const mailGroupInputSchema = s.object({
  name: s.string({
    maxLength: 100,
    description: 'Name of the collective address (e.g. Vertrieb).',
  }),
  localPart: s.string({
    maxLength: LOGIN_NAME_MAX_LENGTH,
    pattern: LOGIN_NAME_PATTERN,
    description: 'Part of the address before the @ (e.g. vertrieb).',
  }),
  orgUnitId: s.uuid({ description: 'Org unit whose members read the collective address.' }),
  goalId: s.uuid({ description: 'Company goal the tasks made from its messages serve.' }),
});
export type MailGroupInput = Infer<typeof mailGroupInputSchema>;

export const MESSAGE_CATEGORY_CODE_PATTERN = /^[a-z][a-z0-9_]{1,39}$/;

export const messageCategoryInputSchema = s.object({
  groupId: s.uuid({ description: 'Collective address the category belongs to.' }),
  code: s.string({ maxLength: 40, pattern: MESSAGE_CATEGORY_CODE_PATTERN }),
  name: s.string({ maxLength: 100 }),
  description: s.optional(s.string({ maxLength: 500, minLength: 0 })),
  typeCode: s.optional(s.string({ maxLength: 40, pattern: MESSAGE_CATEGORY_CODE_PATTERN })),
  goalId: s.optional(s.uuid()),
});
export type MessageCategoryInput = Infer<typeof messageCategoryInputSchema>;

export const groupMessageInputSchema = s.object({
  groupId: s.uuid({ description: 'Collective address (e.g. Vertrieb) that gets the message.' }),
  body: s.string({ maxLength: MAIL_BODY_MAX_CHARS, description: 'Text of the message.' }),
});
export type GroupMessageInput = Infer<typeof groupMessageInputSchema>;

/** A message from outside, as the inbound interface takes it in (simulation only in V1). */
export const inboundMessageInputSchema = s.object({
  from: s.string({ maxLength: 200, pattern: MAIL_ADDRESS_PATTERN }),
  to: s.string({ maxLength: 200, pattern: MAIL_ADDRESS_PATTERN }),
  body: s.string({ maxLength: MAIL_BODY_MAX_CHARS }),
});
export type InboundMessageInput = Infer<typeof inboundMessageInputSchema>;

/** Writing a message in the mailbox: to the address of an actor or of a collective address. */
export const mailComposeInputSchema = s.object({
  to: s.string({ maxLength: 200, pattern: MAIL_ADDRESS_PATTERN }),
  body: s.string({ maxLength: MAIL_BODY_MAX_CHARS }),
});
export type MailComposeInput = Infer<typeof mailComposeInputSchema>;

export interface MailGroupView {
  id: string;
  name: string;
  email: string;
  orgUnitId: string;
  /** Whether the viewer reads this collective address (member of its unit). */
  member: boolean;
}

export interface MessageCategoryView {
  id: string;
  groupId: string;
  code: string;
  name: string;
  description: string;
  typeCode: string;
  goalId: string | null;
}

export type ClassificationView =
  | {
      status: 'classified';
      categoryCode: string;
      categoryName: string | null;
      reason: string | null;
      fields: ClassificationFields;
      model: string | null;
      taskId: string;
    }
  | { status: 'fallback'; fallbackReason: string; taskId: string }
  | { status: 'pending' };

export interface MailItemView {
  id: string;
  origin: 'internal' | 'external';
  /** Name of the sending actor, or the outside address. */
  from: { actorId: string | null; name: string | null; address: string | null };
  to: { actorId: string | null; groupId: string | null; name: string; address: string };
  /** Whether the viewer is the sender (outbox) or a recipient. */
  direction: 'in' | 'out';
  body: string;
  sentAt: string;
  taskId: string | null;
  classification: ClassificationView | null;
}

export interface MailboxView {
  address: string;
  items: MailItemView[];
  groups: MailGroupView[];
  permissions: { send: boolean; configure: boolean };
}

/** A collective address on the settings page (B7): where it belongs and which goal it serves. */
export interface MailGroupSettingView {
  id: string;
  name: string;
  email: string;
  orgUnitId: string;
  goalId: string;
}

/**
 * Settings page of the mailbox and the decision AI (Nacharbeiten zum Agentenkern,
 * B7). Each part only with its right (`inbox.configure`, `decision_settings.update`);
 * the other part is null.
 */
export interface InboxSettingsPageView {
  permissions: { inbox: boolean; decision: boolean };
  inbox: {
    groups: MailGroupSettingView[];
    categories: MessageCategoryView[];
    units: { id: string; name: string; parentId: string | null }[];
    goals: { id: string; title: string }[];
    types: { code: string; name: string | null }[];
  } | null;
  decision: {
    settings: DecisionSettings;
    /** Actions the decision AI can rate before an agent runs them. */
    actions: string[];
  } | null;
}

export interface AnomalyView {
  id: string;
  kind: AnomalyKind;
  agentId: string | null;
  agentName: string | null;
  taskId: string | null;
  taskTitle: string | null;
  runId: string | null;
  /** Task_16: the project of a `room_loop`. */
  projectId?: string | null;
  projectName?: string | null;
  figures: Record<string, number | string>;
  detectedAt: string;
}

export interface AnomalyListView {
  items: AnomalyView[];
}
