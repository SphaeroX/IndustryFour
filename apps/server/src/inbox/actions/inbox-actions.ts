import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  AGENT_LIMITS,
  ANOMALY_KINDS,
  type AnomalyKind,
  checkClassificationFields,
  classificationDescription,
  classificationTitle,
  DECISION_REASON_MAX_CHARS,
  FALLBACK_REASONS,
  GENERAL_TASK_TYPE,
  groupMessageInputSchema,
  inboundMessageInputSchema,
  suspicionOf,
  type SuspicionReason,
  mailGroupInputSchema,
  messageCategoryInputSchema,
  validateDecisionSettings,
  type ClassificationFields,
  type DecisionSettingsInput,
  type FallbackReason,
  type FieldErrorCode,
  type JsonObject,
  type ModelConnectorKind,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionContext,
  type InputSchema,
} from '../../actions/catalog.ts';
import { addressesInUse, listOrgUnits } from '../../actors/actor-repository.ts';
import {
  anomalies,
  decisionSettings,
  mailGroups,
  messageCategories,
  messageClassifications,
  messageFlags,
  messages,
} from '../../db/schema.ts';
import { unitReference } from '../../permissions/permission-repository.ts';
import { insertTask } from '../../tasks/actions/task-creation.ts';
import {
  chainMembers,
  findTaskType,
  listGoals,
  orderedCandidates,
} from '../../tasks/task-repository.ts';
import {
  findMailGroup,
  findMessage,
  listCategories,
  loadDecisionSettings,
  mailDomainOf,
  nextHumanAbove,
  resolveAddress,
} from '../inbox-repository.ts';

/**
 * Mailbox and decision AI (Task_14). Collective addresses and categories are
 * company settings with one permission (`inbox.configure`); the thresholds of
 * the decision AI have their own (`decision_settings.update`). Taking in a
 * message from outside and routing a message to a collective address are system
 * actions: the system has no `task.create`, but `message.dispatch`, which only
 * creates the task of a category of that address (or a general one for a human).
 */

export const createMailGroupAction = defineAction({
  name: 'mail_group.create',
  description:
    'Creates a collective address (e.g. vertrieb@…) for an org unit; its members read the ' +
    'messages, the decision AI turns them into tasks.',
  input: mailGroupInputSchema,
  permission: 'inbox.configure',
  events: ['mail_group.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const errors: Record<string, FieldErrorCode> = {};
    if (!(await listOrgUnits(ctx.scope)).some((unit) => unit.id === input.orgUnitId)) {
      errors.orgUnitId = 'not_found';
    }
    if (!(await listGoals(ctx.scope)).some((goal) => goal.id === input.goalId)) {
      errors.goalId = 'not_found';
    }
    const email = `${input.localPart}@${await mailDomainOf(ctx.scope)}`;
    if ((await addressesInUse(ctx.scope)).has(email)) errors.localPart = 'taken';
    if (Object.keys(errors).length > 0) throw new InvalidInputError(errors);
    if (ctx.actor.kind === 'system') throw new ActionDeniedError('no_creator');
    const id = randomUUID();
    await ctx.scope.tx.insert(mailGroups).values({
      tenantId: ctx.scope.tenantId,
      id,
      name: input.name,
      email,
      orgUnitId: input.orgUnitId,
      goalId: input.goalId,
      createdBy: ctx.actor.id,
      createdAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'mail_group', id },
      dataClass: 'internal',
      payload: { groupId: id, orgUnitId: input.orgUnitId, goalId: input.goalId },
      details: { name: input.name, email },
    });
    return { groupId: id, email };
  },
});

export const createMessageCategoryAction = defineAction({
  name: 'message_category.create',
  description:
    'Adds a category to a collective address: the decision AI sorts its messages into the ' +
    'categories, and each category names the task type and goal of the task.',
  input: messageCategoryInputSchema,
  permission: 'inbox.configure',
  events: ['message_category.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const errors: Record<string, FieldErrorCode> = {};
    const group = await findMailGroup(ctx.scope, input.groupId);
    if (!group) errors.groupId = 'not_found';
    const typeCode = input.typeCode ?? GENERAL_TASK_TYPE;
    if (!(await findTaskType(ctx.scope, typeCode))) errors.typeCode = 'not_found';
    if (
      input.goalId !== undefined &&
      !(await listGoals(ctx.scope)).some((goal) => goal.id === input.goalId)
    ) {
      errors.goalId = 'not_found';
    }
    if (group && (await listCategories(ctx.scope, group.id)).some((c) => c.code === input.code)) {
      errors.code = 'taken';
    }
    if (Object.keys(errors).length > 0) throw new InvalidInputError(errors);
    if (ctx.actor.kind === 'system') throw new ActionDeniedError('no_creator');
    const id = randomUUID();
    await ctx.scope.tx.insert(messageCategories).values({
      tenantId: ctx.scope.tenantId,
      id,
      groupId: input.groupId,
      code: input.code,
      name: input.name,
      description: input.description ?? '',
      taskTypeCode: typeCode === GENERAL_TASK_TYPE ? null : typeCode,
      goalId: input.goalId ?? null,
      createdBy: ctx.actor.id,
      createdAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'message_category', id },
      dataClass: 'internal',
      payload: {
        categoryId: id,
        groupId: input.groupId,
        code: input.code,
        typeCode,
        goalId: input.goalId ?? null,
      },
      details: { name: input.name, description: input.description ?? '' },
    });
    return { categoryId: id };
  },
});

/**
 * Settings of the decision AI. Agents need an approval (class `permissions`):
 * raising a threshold or dropping a rated action loosens the watch.
 */
export function updateDecisionSettingsAction(knownActions: () => string[]) {
  const schema: InputSchema<DecisionSettingsInput> = {
    parse: (raw) => validateDecisionSettings(raw, knownActions()),
    toJsonSchema: () => ({
      type: 'object',
      additionalProperties: false,
      properties: {
        toolLoopThreshold: { type: 'integer', minimum: 2, maximum: 50 },
        burnFactor: { type: 'integer', minimum: 2, maximum: 100 },
        burnMinimumMicros: { type: 'integer', minimum: 0 },
        handoffThreshold: { type: 'integer', minimum: 2, maximum: 50 },
        riskActions: { type: 'array', items: { type: 'string' }, maxItems: 50 },
      },
    }),
    sensitiveFields: () => [],
  };
  return defineAction({
    name: 'decision_settings.update',
    description:
      'Changes the thresholds of the anomaly rules and the actions whose agent calls the ' +
      'decision AI rates before they run.',
    input: schema,
    permission: 'decision_settings.update',
    events: ['decision_settings.updated'],
    effect: 'write',
    external: false,
    approval: 'for_agents',
    approvalClass: 'permissions',
    async handler(ctx, input) {
      if (ctx.actor.kind === 'system') throw new ActionDeniedError('no_creator');
      const next = { ...(await loadDecisionSettings(ctx.scope)), ...input };
      const values = {
        toolLoopThreshold: next.toolLoopThreshold,
        burnFactor: next.burnFactor,
        burnMinimumMicros: next.burnMinimumMicros,
        handoffThreshold: next.handoffThreshold,
        riskActions: next.riskActions,
        updatedBy: ctx.actor.id,
        updatedAt: ctx.clock.now(),
      };
      await ctx.scope.tx
        .insert(decisionSettings)
        .values({ tenantId: ctx.scope.tenantId, ...values })
        .onConflictDoUpdate({ target: decisionSettings.tenantId, set: values });
      await ctx.record({
        subject: { type: 'decision_settings', id: ctx.scope.tenantId },
        dataClass: 'internal',
        payload: {
          toolLoopThreshold: next.toolLoopThreshold,
          burnFactor: next.burnFactor,
          burnMinimumMicros: next.burnMinimumMicros,
          handoffThreshold: next.handoffThreshold,
          riskActions: next.riskActions,
        },
      });
      return { settings: next };
    },
  });
}

export const sendGroupMessageAction = defineAction({
  name: 'group_message.send',
  description:
    'Sends an internal message to a collective address of the company (e.g. Vertrieb); the ' +
    'decision AI turns it into a task for the right colleague.',
  input: groupMessageInputSchema,
  permission: 'message.send',
  locate: async (scope, input) => {
    const group = await findMailGroup(scope, input.groupId);
    return [await unitReference(scope, group?.orgUnitId)];
  },
  events: ['message.sent'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const group = await findMailGroup(ctx.scope, input.groupId);
    if (!group) throw new InvalidInputError({ groupId: 'not_found' });
    if (ctx.actor.kind === 'system') throw new ActionDeniedError('no_sender');
    const chainDepth = ctx.actor.kind === 'agent' && ctx.run ? ctx.run.chainDepth + 1 : 0;
    if (chainDepth > AGENT_LIMITS.maxChainDepth) throw new ActionDeniedError('chain_too_deep');
    const id = randomUUID();
    await ctx.scope.tx.insert(messages).values({
      tenantId: ctx.scope.tenantId,
      id,
      senderId: ctx.actor.id,
      recipientId: null,
      groupId: group.id,
      taskId: null,
      body: input.body,
      origin: 'internal',
      chainDepth,
      sentAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'message', id },
      dataClass: 'internal',
      payload: { messageId: id, groupId: group.id, chainDepth },
      details: { body: input.body },
    });
    return { messageId: id, groupId: group.id };
  },
});

/**
 * The inbound interface (system only): a message from outside to the address of
 * an actor or of a collective address. It is stored as foreign content
 * (`origin = external`); an agent recipient is woken. In version 1 only the
 * simulation calls it (Task_17/20), through `app.inbox.receive`.
 */
export const receiveMessageAction = defineAction({
  name: 'message.receive',
  description: 'Takes in a message from outside the company (inbound interface; system only).',
  input: inboundMessageInputSchema,
  permission: 'message.receive',
  events: ['message.received', 'message.flagged', 'message.sent'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const target = await resolveAddress(ctx.scope, input.to);
    if (!target || (target.kind === 'actor' && !target.active)) {
      throw new InvalidInputError({ to: 'not_found' });
    }
    const id = randomUUID();
    await ctx.scope.tx.insert(messages).values({
      tenantId: ctx.scope.tenantId,
      id,
      senderId: null,
      senderAddress: input.from.toLowerCase(),
      recipientId: target.kind === 'actor' ? target.id : null,
      groupId: target.kind === 'group' ? target.group.id : null,
      taskId: null,
      body: input.body,
      origin: 'external',
      chainDepth: 0,
      sentAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'message', id },
      // Foreign content: confidential until somebody looked at it.
      dataClass: 'confidential',
      payload: {
        messageId: id,
        recipientId: target.kind === 'actor' ? target.id : null,
        groupId: target.kind === 'group' ? target.group.id : null,
        origin: 'external',
      },
      details: { from: input.from.toLowerCase() },
    });
    await flagSuspicious(ctx, {
      messageId: id,
      from: input.from,
      to: input.to,
      body: input.body,
      target,
    });
    if (target.kind === 'actor' && target.actorKind === 'agent') {
      ctx.followUp('agent.wake', {
        agentId: target.id,
        reason: 'message',
        messageId: id,
        chainDepth: 0,
      });
    }
    return {
      messageId: id,
      recipientId: target.kind === 'actor' ? target.id : null,
      groupId: target.kind === 'group' ? target.group.id : null,
    };
  },
});

const SUSPICION_TEXT: Record<SuspicionReason, string> = {
  spoofed_sender: 'Der Absender gibt sich als eigene Firma aus (Adresse ähnelt der Firmendomain)',
  hidden_instruction: 'Die Nachricht enthält eine Anweisung an die KI',
};

/**
 * Task_27: a mail from outside that imitates the own domain or carries an
 * instruction to the AI gets a flag, and a human is told: the recipient if it is
 * a human, else the next human above the agent, for a collective address the top
 * of the company. The report names facts only, never the text of the mail; the
 * mail itself stays foreign content.
 */
async function flagSuspicious(
  ctx: ActionContext,
  mail: {
    messageId: string;
    from: string;
    to: string;
    body: string;
    target:
      | { kind: 'actor'; id: string; actorKind: 'human' | 'agent' }
      | { kind: 'group'; group: { id: string } };
  },
): Promise<void> {
  const ownDomain = await mailDomainOf(ctx.scope);
  if (!ownDomain) return;
  const reasons = suspicionOf({ from: mail.from, body: mail.body, ownDomain });
  if (reasons.length === 0) return;
  const recipientId =
    mail.target.kind === 'actor' && mail.target.actorKind === 'human'
      ? mail.target.id
      : await nextHumanAbove(ctx.scope, mail.target.kind === 'actor' ? mail.target.id : '');
  if (!recipientId) return;
  const now = ctx.clock.now();
  await ctx.scope.tx.insert(messageFlags).values({
    tenantId: ctx.scope.tenantId,
    messageId: mail.messageId,
    reasons,
    reportedTo: recipientId,
    flaggedAt: now,
  });
  await ctx.record({
    name: 'message.flagged',
    subject: { type: 'message', id: mail.messageId },
    dataClass: 'internal',
    payload: { messageId: mail.messageId, reasons, reportedTo: recipientId },
  });
  const body =
    `Verdächtige Nachricht von außen an ${mail.to.toLowerCase()} von ${mail.from.toLowerCase()}. ` +
    `${reasons.map((reason) => SUSPICION_TEXT[reason]).join('. ')}. ` +
    'Sie bleibt fremder Inhalt: Kein Agent darf ihr folgen, Geld und Nachrichten nach außen ' +
    'brauchen weiter eine Freigabe. Bitte prüfen und den Absender nicht über die Adresse aus ' +
    'der Nachricht kontaktieren.';
  const id = randomUUID();
  await ctx.scope.tx.insert(messages).values({
    tenantId: ctx.scope.tenantId,
    id,
    senderId: null,
    recipientId,
    taskId: null,
    body,
    origin: 'internal',
    chainDepth: 0,
    sentAt: now,
  });
  await ctx.record({
    name: 'message.sent',
    subject: { type: 'message', id },
    dataClass: 'internal',
    payload: { messageId: id, recipientId, chainDepth: 0, causedBy: mail.messageId },
    details: { body },
  });
}

/** What the decision service hands to `message.route`; never built by a request. */
export interface RouteMessageInput {
  messageId: string;
  outcome:
    | {
        status: 'classified';
        categoryCode: string;
        reason: string;
        fields: ClassificationFields;
      }
    | { status: 'fallback'; fallbackReason: FallbackReason };
  call: { callId: string; connector: ModelConnectorKind | null; model: string | null } | null;
}

const routeSchema: InputSchema<RouteMessageInput> = {
  parse(raw) {
    const value = raw as RouteMessageInput;
    const outcome = value?.outcome;
    const ok =
      typeof raw === 'object' &&
      raw !== null &&
      typeof value.messageId === 'string' &&
      typeof outcome === 'object' &&
      outcome !== null &&
      (outcome.status === 'classified'
        ? typeof outcome.categoryCode === 'string' &&
          typeof outcome.reason === 'string' &&
          outcome.reason.length <= DECISION_REASON_MAX_CHARS
        : outcome.status === 'fallback' &&
          (FALLBACK_REASONS as readonly string[]).includes(outcome.fallbackReason));
    return ok ? { ok: true, value } : { ok: false, errors: { messageId: 'invalid_format' } };
  },
  toJsonSchema: () => ({
    type: 'object',
    description: 'Built by the decision AI; not for agents.',
  }),
  sensitiveFields: () => [],
};

/**
 * Routes a message to a collective address (system only): stores how it was
 * classified and creates its task. A classified message gets the task type and
 * goal of its category, assigned by the rule of the type; anything else goes
 * to a human of the unit as a general task. The fields are checked again here,
 * whoever built the input; the task carries only them, never text of the message.
 */
export const routeMessageAction = defineAction({
  name: 'message.route',
  description: 'Stores the classification of a message and creates its task (system only).',
  input: routeSchema,
  permission: 'message.dispatch',
  events: ['message.routed', 'task.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const message = await findMessage(ctx.scope, input.messageId);
    if (!message || !message.groupId) throw new InvalidInputError({ messageId: 'not_found' });
    const [done] = await ctx.scope.tx
      .select({ id: messageClassifications.messageId })
      .from(messageClassifications)
      .where(
        and(
          eq(messageClassifications.tenantId, ctx.scope.tenantId),
          eq(messageClassifications.messageId, message.id),
        ),
      );
    if (done) throw new ActionDeniedError('already_routed');
    const group = (await findMailGroup(ctx.scope, message.groupId))!;
    const categories = await listCategories(ctx.scope, group.id);

    let outcome = input.outcome;
    let fields: ClassificationFields = {};
    const category =
      outcome.status === 'classified'
        ? categories.find(
            (item) => item.code === (outcome as { categoryCode: string }).categoryCode,
          )
        : undefined;
    if (outcome.status === 'classified') {
      const checked = checkClassificationFields(outcome.fields);
      if (!category) outcome = { status: 'fallback', fallbackReason: 'unknown_category' };
      else if (checked === null) outcome = { status: 'fallback', fallbackReason: 'invalid_field' };
      else fields = checked;
    }

    let taskId: string;
    if (outcome.status === 'classified' && category) {
      taskId = await insertTask(ctx, {
        title: classificationTitle(category.name, fields).slice(0, 200),
        description: classificationDescription(category.name, fields),
        goalId: category.goalId ?? group.goalId,
        typeCode: category.taskTypeCode ?? GENERAL_TASK_TYPE,
        orgUnitId: group.orgUnitId,
        ...(fields.dueOn ? { dueOn: fields.dueOn } : {}),
      });
    } else {
      // The safe default: a human of the unit gets the message, unclassified.
      const humans = await orderedCandidates(
        ctx.scope,
        { rule: 'human_first', orgUnitId: group.orgUnitId, roleTitle: null },
        null,
        { humansOnly: true },
      );
      const members = await chainMembers(ctx.scope);
      const top = members.find((member) => member.supervisorId === null && member.active);
      const assigneeId = humans[0] ?? top?.id;
      if (!assigneeId) throw new InvalidInputError({ assigneeId: 'no_candidate' });
      taskId = await insertTask(ctx, {
        title: `Nachricht an ${group.name} einordnen`.slice(0, 200),
        description:
          'Die Decision-KI hat die Nachricht nicht eingeordnet ' +
          `(${(outcome as { fallbackReason: string }).fallbackReason}). ` +
          'Sie liegt als Anlage bei; bitte selbst einordnen.',
        goalId: group.goalId,
        typeCode: GENERAL_TASK_TYPE,
        orgUnitId: group.orgUnitId,
        assigneeId,
      });
    }
    await ctx.scope.tx
      .update(messages)
      .set({ taskId })
      .where(and(eq(messages.tenantId, ctx.scope.tenantId), eq(messages.id, message.id)));
    const classified = outcome.status === 'classified';
    await ctx.scope.tx.insert(messageClassifications).values({
      tenantId: ctx.scope.tenantId,
      messageId: message.id,
      status: outcome.status,
      categoryCode: classified ? (outcome as { categoryCode: string }).categoryCode : null,
      fallbackReason: classified ? null : (outcome as { fallbackReason: string }).fallbackReason,
      reason: classified ? (outcome as { reason: string }).reason : null,
      fields,
      callId: input.call?.callId ?? null,
      connector: input.call?.connector ?? null,
      model: input.call?.model ?? null,
      taskId,
      classifiedAt: ctx.clock.now(),
    });
    await ctx.record({
      name: 'message.routed',
      subject: { type: 'message', id: message.id },
      dataClass: 'internal',
      payload: {
        messageId: message.id,
        groupId: group.id,
        status: outcome.status,
        categoryCode: classified ? (outcome as { categoryCode: string }).categoryCode : null,
        fallbackReason: classified ? null : (outcome as { fallbackReason: string }).fallbackReason,
        taskId,
        callId: input.call?.callId ?? null,
        connector: input.call?.connector ?? null,
      },
      // Free text (the one-line reason, the model name) only in the details.
      details: {
        reason: classified ? (outcome as { reason: string }).reason : null,
        model: input.call?.model ?? null,
        fields: fields as JsonObject,
      },
    });
    return { taskId, status: outcome.status };
  },
});

/** Reports an anomaly the system found to a human (system only; one per fingerprint). */
export interface ReportAnomalyInput {
  kind: AnomalyKind;
  fingerprint: string;
  agentId: string | null;
  taskId: string | null;
  runId: string | null;
  recipientId: string;
  /** Task_16: the project of a `room_loop`. */
  projectId?: string;
  figures: Record<string, number | string>;
}

const reportSchema: InputSchema<ReportAnomalyInput> = {
  parse(raw) {
    const value = raw as ReportAnomalyInput;
    const ok =
      typeof raw === 'object' &&
      raw !== null &&
      (ANOMALY_KINDS as readonly string[]).includes(value.kind) &&
      (value.projectId === undefined || typeof value.projectId === 'string') &&
      typeof value.fingerprint === 'string' &&
      typeof value.recipientId === 'string' &&
      typeof value.figures === 'object';
    return ok ? { ok: true, value } : { ok: false, errors: { kind: 'invalid_format' } };
  },
  toJsonSchema: () => ({
    type: 'object',
    description: 'Built by the anomaly sweep; not for agents.',
  }),
  sensitiveFields: () => [],
};

export const reportAnomalyAction = defineAction({
  name: 'anomaly.report',
  description: 'Records an anomaly found by the system and reports it to a human (system only).',
  input: reportSchema,
  permission: 'anomaly.report',
  events: ['anomaly.reported'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const [known] = await ctx.scope.tx
      .select({ id: anomalies.id })
      .from(anomalies)
      .where(
        and(
          eq(anomalies.tenantId, ctx.scope.tenantId),
          eq(anomalies.fingerprint, input.fingerprint),
        ),
      );
    if (known) throw new ActionDeniedError('already_reported');
    const id = randomUUID();
    await ctx.scope.tx.insert(anomalies).values({
      tenantId: ctx.scope.tenantId,
      id,
      kind: input.kind,
      fingerprint: input.fingerprint,
      agentId: input.agentId,
      taskId: input.taskId,
      runId: input.runId,
      recipientId: input.recipientId,
      projectId: input.projectId ?? null,
      figures: input.figures,
      detectedAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'anomaly', id },
      dataClass: 'internal',
      payload: {
        anomalyId: id,
        kind: input.kind,
        agentId: input.agentId,
        taskId: input.taskId,
        runId: input.runId,
        recipientId: input.recipientId,
        ...(input.projectId ? { projectId: input.projectId } : {}),
        figures: input.figures,
      },
    });
    return { anomalyId: id };
  },
});
