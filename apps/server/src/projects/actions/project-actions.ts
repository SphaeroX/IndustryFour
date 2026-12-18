import { randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import {
  agentStreakAfter,
  AGENT_REPLY_LIMIT,
  createProjectInputSchema,
  findMentions,
  postProjectMessageInputSchema,
  projectParticipantInputSchema,
  projectRefInputSchema,
  replyLimitReached,
  updateProjectInputSchema,
  type FieldErrorCode,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionContext,
} from '../../actions/catalog.ts';
import { listOrgUnits } from '../../actors/actor-repository.ts';
import { projectMessages, projectParticipants, projects } from '../../db/schema.ts';
import { nextHumanAbove } from '../../inbox/inbox-repository.ts';
import { findActorPlace, unitReference } from '../../permissions/permission-repository.ts';
import { listGoals } from '../../tasks/task-repository.ts';
import {
  findProject,
  listParticipants,
  listRoomMessages,
  projectLocation,
  type ProjectRow,
} from '../project-repository.ts';
import { listDocumentSummaries } from '../document-repository.ts';

/**
 * Actions of the project rooms (Task_16): starting a project, taking part,
 * writing into the room. Agents are woken only when they are named in a
 * message (`@` and the full name), never by every message; agent replies in a
 * row stop at the limit of the project and are reported to the lead.
 */

async function openProject(ctx: ActionContext, projectId: string): Promise<ProjectRow> {
  const project = await findProject(ctx.scope, projectId);
  if (!project) throw new InvalidInputError({ projectId: 'not_found' });
  if (project.state !== 'active') throw new InvalidInputError({ projectId: 'closed' });
  return project;
}

async function activeParticipant(ctx: ActionContext, projectId: string, actorId: string) {
  const [row] = await ctx.scope.tx
    .select({ id: projectParticipants.id })
    .from(projectParticipants)
    .where(
      and(
        eq(projectParticipants.tenantId, ctx.scope.tenantId),
        eq(projectParticipants.projectId, projectId),
        eq(projectParticipants.actorId, actorId),
        isNull(projectParticipants.removedAt),
      ),
    );
  return row ?? null;
}

async function addParticipantRow(ctx: ActionContext, projectId: string, actorId: string) {
  await ctx.scope.tx.insert(projectParticipants).values({
    tenantId: ctx.scope.tenantId,
    id: randomUUID(),
    projectId,
    actorId,
    addedBy: ctx.actor.kind === 'system' ? null : ctx.actor.id,
    addedAt: ctx.clock.now(),
  });
  await ctx.record({
    name: 'project.participant_added',
    subject: { type: 'project', id: projectId },
    dataClass: 'internal',
    payload: { projectId, actorId },
  });
}

export const createProjectAction = defineAction({
  name: 'project.create',
  description:
    'Starts a project with an objective, the company goal it serves and a lead (human or ' +
    'agent), at an org unit or the company level. The lead takes part from the start.',
  input: createProjectInputSchema,
  permission: 'project.create',
  events: ['project.created', 'project.participant_added'],
  effect: 'write',
  external: false,
  approval: 'none',
  async locate(scope, input) {
    return [await unitReference(scope, input.orgUnitId)];
  },
  async handler(ctx, input) {
    const errors: Record<string, FieldErrorCode> = {};
    if (!(await listGoals(ctx.scope)).some((goal) => goal.id === input.goalId)) {
      errors.goalId = 'not_found';
    }
    const lead = await findActorPlace(ctx.scope, input.leadId);
    if (!lead) errors.leadId = 'not_found';
    else if (!lead.active) errors.leadId = 'inactive';
    if (
      input.orgUnitId !== undefined &&
      !(await listOrgUnits(ctx.scope)).some((unit) => unit.id === input.orgUnitId)
    ) {
      errors.orgUnitId = 'not_found';
    }
    if (Object.keys(errors).length > 0) throw new InvalidInputError(errors);
    if (ctx.actor.kind === 'system') throw new ActionDeniedError('system_only');
    return { projectId: await insertProject(ctx, input, ctx.actor.id) };
  },
});

/**
 * Writes a checked project with its lead as first participant and records
 * `project.created`. Task_22: a venture starts its project through this, with
 * the human who approved the venture as creator.
 */
export async function insertProject(
  ctx: ActionContext,
  input: {
    name: string;
    objective: string;
    goalId: string;
    leadId: string;
    orgUnitId?: string;
    agentReplyLimit?: number;
  },
  createdBy: string,
): Promise<string> {
  const id = randomUUID();
  const now = ctx.clock.now();
  await ctx.scope.tx.insert(projects).values({
    tenantId: ctx.scope.tenantId,
    id,
    name: input.name,
    objective: input.objective,
    goalId: input.goalId,
    leadId: input.leadId,
    orgUnitId: input.orgUnitId ?? null,
    state: 'active',
    agentReplyLimit: input.agentReplyLimit ?? AGENT_REPLY_LIMIT.default,
    agentStreak: 0,
    createdBy,
    createdAt: now,
    updatedAt: now,
  });
  await ctx.record({
    name: 'project.created',
    subject: { type: 'project', id },
    dataClass: 'internal',
    payload: {
      projectId: id,
      goalId: input.goalId,
      leadId: input.leadId,
      orgUnitId: input.orgUnitId ?? null,
    },
    details: { name: input.name, objective: input.objective },
  });
  await addParticipantRow(ctx, id, input.leadId);
  return id;
}

/** Task_22: adds a participant (once) when a stage brings someone into the project. */
export async function ensureParticipant(ctx: ActionContext, projectId: string, actorId: string) {
  if (!(await activeParticipant(ctx, projectId, actorId))) {
    await addParticipantRow(ctx, projectId, actorId);
  }
}

export const addParticipantAction = defineAction({
  name: 'project.add_participant',
  description: 'Adds a human or an agent of the company to a project (lead and management).',
  input: projectParticipantInputSchema,
  permission: 'project.manage',
  events: ['project.participant_added'],
  effect: 'write',
  external: false,
  approval: 'none',
  locate: async (_scope, input) => [projectLocation(input.projectId)],
  async handler(ctx, input) {
    await openProject(ctx, input.projectId);
    const actor = await findActorPlace(ctx.scope, input.actorId);
    if (!actor) throw new InvalidInputError({ actorId: 'not_found' });
    if (!actor.active) throw new InvalidInputError({ actorId: 'inactive' });
    if (await activeParticipant(ctx, input.projectId, input.actorId)) {
      throw new InvalidInputError({ actorId: 'taken' });
    }
    await addParticipantRow(ctx, input.projectId, input.actorId);
    return { projectId: input.projectId };
  },
});

export const removeParticipantAction = defineAction({
  name: 'project.remove_participant',
  description:
    'Takes somebody out of a project; room, board and documents close for them at once. ' +
    'The lead stays.',
  input: projectParticipantInputSchema,
  permission: 'project.manage',
  events: ['project.participant_removed'],
  effect: 'write',
  external: false,
  approval: 'none',
  locate: async (_scope, input) => [projectLocation(input.projectId)],
  async handler(ctx, input) {
    const project = await findProject(ctx.scope, input.projectId);
    if (!project) throw new InvalidInputError({ projectId: 'not_found' });
    if (project.leadId === input.actorId) throw new InvalidInputError({ actorId: 'lead' });
    const row = await activeParticipant(ctx, input.projectId, input.actorId);
    if (!row) throw new InvalidInputError({ actorId: 'not_found' });
    await ctx.scope.tx
      .update(projectParticipants)
      .set({ removedAt: ctx.clock.now() })
      .where(
        and(
          eq(projectParticipants.tenantId, ctx.scope.tenantId),
          eq(projectParticipants.id, row.id),
        ),
      );
    await ctx.record({
      subject: { type: 'project', id: input.projectId },
      dataClass: 'internal',
      payload: { projectId: input.projectId, actorId: input.actorId },
    });
    return { projectId: input.projectId };
  },
});

export const updateProjectAction = defineAction({
  name: 'project.update',
  description: 'Changes the state of a project or its limit of agent replies in a row.',
  input: updateProjectInputSchema,
  permission: 'project.manage',
  events: ['project.updated'],
  effect: 'write',
  external: false,
  approval: 'none',
  locate: async (_scope, input) => [projectLocation(input.projectId)],
  async handler(ctx, input) {
    const project = await findProject(ctx.scope, input.projectId);
    if (!project) throw new InvalidInputError({ projectId: 'not_found' });
    await ctx.scope.tx
      .update(projects)
      .set({
        ...(input.state ? { state: input.state } : {}),
        ...(input.agentReplyLimit !== undefined ? { agentReplyLimit: input.agentReplyLimit } : {}),
        updatedAt: ctx.clock.now(),
      })
      .where(and(eq(projects.tenantId, ctx.scope.tenantId), eq(projects.id, project.id)));
    await ctx.record({
      subject: { type: 'project', id: project.id },
      dataClass: 'internal',
      payload: {
        projectId: project.id,
        state: input.state ?? project.state,
        agentReplyLimit: input.agentReplyLimit ?? project.agentReplyLimit,
      },
    });
    return { projectId: project.id };
  },
});

/** Sets the count of agent replies in a row (a human message or a new document: 0). */
export async function setAgentStreak(ctx: ActionContext, projectId: string, streak: number) {
  await ctx.scope.tx
    .update(projects)
    .set({ agentStreak: streak })
    .where(and(eq(projects.tenantId, ctx.scope.tenantId), eq(projects.id, projectId)));
}

export const postProjectMessageAction = defineAction({
  name: 'project.post',
  description:
    'Writes a message into the room of a project, for all participants. Name a participant ' +
    'with @ and the full name to ask them; agents are woken only when named.',
  input: postProjectMessageInputSchema,
  permission: 'project.post',
  events: ['project.message_posted', 'project.reply_limit_reached'],
  effect: 'write',
  external: false,
  approval: 'none',
  locate: async (_scope, input) => [projectLocation(input.projectId)],
  async handler(ctx, input) {
    if (ctx.actor.kind === 'system') throw new ActionDeniedError('system_only');
    const project = await openProject(ctx, input.projectId);
    const author = ctx.actor;
    const limit = project.agentReplyLimit;
    // The room is closed for agents until a human writes or a document comes.
    if (author.kind === 'agent' && replyLimitReached(project.agentStreak, limit)) {
      throw new ActionDeniedError('room_reply_limit');
    }
    const people = (await listParticipants(ctx.scope, project.id)).filter(
      (person) => person.id !== author.id && person.status === 'active',
    );
    const mentions = findMentions(input.body, people);
    const id = randomUUID();
    await ctx.scope.tx.insert(projectMessages).values({
      tenantId: ctx.scope.tenantId,
      id,
      projectId: project.id,
      authorId: author.id,
      authorKind: author.kind,
      body: input.body,
      mentions,
      createdAt: ctx.clock.now(),
    });
    const streak = agentStreakAfter(project.agentStreak, author.kind);
    await setAgentStreak(ctx, project.id, streak);
    await ctx.record({
      subject: { type: 'project', id: project.id },
      dataClass: 'internal',
      payload: { projectId: project.id, messageId: id, mentions, agentStreak: streak },
      details: { body: input.body },
    });
    if (author.kind === 'agent' && replyLimitReached(streak, limit)) {
      // Nobody is woken any more; the lead (or the next human above) hears of it.
      await ctx.record({
        name: 'project.reply_limit_reached',
        subject: { type: 'project', id: project.id },
        dataClass: 'internal',
        payload: { projectId: project.id, replies: streak, limit },
      });
      const lead = await findActorPlace(ctx.scope, project.leadId);
      const recipientId =
        lead?.kind === 'human' && lead.active
          ? lead.id
          : await nextHumanAbove(ctx.scope, project.leadId);
      if (recipientId) {
        ctx.followUp('anomaly.report', {
          kind: 'room_loop',
          fingerprint: `room_loop:${project.id}:${id}`,
          agentId: author.id,
          taskId: null,
          runId: ctx.run?.runId ?? null,
          recipientId,
          projectId: project.id,
          figures: { replies: streak, limit },
        });
      }
      return { messageId: id, mentions };
    }
    const chainDepth = author.kind === 'agent' ? (ctx.run?.chainDepth ?? 0) + 1 : 0;
    for (const person of people) {
      if (person.kind !== 'agent' || !mentions.includes(person.id)) continue;
      ctx.followUp('agent.wake', {
        agentId: person.id,
        reason: 'project_mention',
        projectMessageId: id,
        chainDepth: Math.min(chainDepth, 100),
      });
    }
    return { messageId: id, mentions };
  },
});

export const viewProjectAction = defineAction({
  name: 'project.view',
  description:
    'Reads a project room: objective, participants (with ids), the last messages and the ' +
    'handoff documents with their state.',
  input: projectRefInputSchema,
  permission: 'project.read',
  events: ['project.viewed'],
  effect: 'read',
  external: false,
  approval: 'none',
  locate: async (_scope, input) => [projectLocation(input.projectId)],
  async handler(ctx, input) {
    const project = await findProject(ctx.scope, input.projectId);
    if (!project) throw new InvalidInputError({ projectId: 'not_found' });
    const participants = await listParticipants(ctx.scope, project.id);
    const messages = await listRoomMessages(ctx.scope, project.id, 30);
    const documents = await listDocumentSummaries(ctx.scope, project.id);
    return {
      origin: 'internal',
      dataClass: 'internal',
      data: {
        projectId: project.id,
        name: project.name,
        objective: project.objective,
        state: project.state,
        leadId: project.leadId,
        participants: participants.map((person) => ({
          id: person.id,
          name: person.displayName,
          kind: person.kind,
        })),
        messages: messages.map((message) => ({
          id: message.id,
          authorId: message.authorId,
          body: message.body,
          at: message.createdAt.toISOString(),
        })),
        documents: documents.map((doc) => ({
          id: doc.id,
          typeCode: doc.typeCode,
          title: doc.title,
          state: doc.state,
          currentVersion: doc.currentVersion,
          approvedVersion: doc.approvedVersion,
          dataClass: doc.dataClass,
        })),
      },
    };
  },
});
