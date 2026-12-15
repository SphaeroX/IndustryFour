import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Clock, DemoAccessView } from '@industryfour/core';
import type { ActionCatalog, ActionOutcome } from '../actions/catalog.ts';
import type { HiringService } from '../agent-catalog/hiring.ts';
import { loadAgentCatalog } from '../agent-catalog/template-files.ts';
import { withTenant, type Database, type TenantScope } from '../db/database.ts';
import {
  actors,
  agentHirings,
  approvals,
  documents,
  events,
  goals,
  mailGroups,
  messageCategories,
  messages,
  modelSettings,
  operatingBudgets,
  orgUnits,
  projectMessages,
  projectParticipants,
  projects,
  standingApprovals,
  tasks,
  testPurchases,
} from '../db/schema.ts';
import type { InboxService } from '../inbox/inbox-service.ts';
import { signUp } from '../tenants/sign-up.ts';
import { DEMO_CONTENT, DEMO_LABEL, type DemoContent, type DemoTask } from './demo-content.ts';

/**
 * The demo company (Nacharbeit Demo-Firma, docs/architecture.md, "Demo-Firma").
 *
 * Built at the start of the server, only through the regular write path: the
 * signup, the actions of the catalog run by the demo people with their own
 * rights, the hiring service and the inbound interface of the inbox. Requests
 * that need an approval are filed and decided by the demo top like by hand.
 *
 * Every start walks the steps; each step first looks whether its result is
 * already there (by a natural key: name, title, address), so an aborted build
 * goes on where it stopped. The last step (submitting the project document) is
 * the mark of a complete build: once its event exists, the demo is left alone,
 * whatever the people did in it since. Content added later comes as a
 * supplement (DemoSupplement): applied after the build and, on a finished demo,
 * on the next start, each item only if it is not there yet. An advisory lock of the database keeps
 * two servers starting at the same time from building it twice.
 */

export interface DemoTenantOptions {
  password: string;
  /**
   * Production (Nachtrag des Nutzers, 15.12.2026): the login page shows the
   * password to everybody, so the demo company may only use the test model.
   */
  testModelOnly: boolean;
  /** Mail domain label; only tests use another one than `demo`. */
  label?: string;
  /** Tests only: stop the build with an error after this step. */
  stopAfter?: string;
  content?: DemoContent;
}

export type DemoBuildResult =
  { status: 'ready'; tenantId: string; created: boolean } | { status: 'failed'; error: string };

export interface DemoTenant {
  /** The build started at the start of the server (started on first call). */
  ready(): Promise<DemoBuildResult>;
  /** What the login page may show; null while the demo is not ready. */
  accessView(): DemoAccessView | null;
  /** True while the build runs (started, not yet ready or failed). */
  building(): boolean;
  /** Whether the model layer must keep this company away from real providers. */
  testModelOnly(tenantId: string): boolean;
}

interface Deps {
  db: Database;
  catalog: ActionCatalog;
  clock: Clock;
  inbox: InboxService;
  hiring: HiringService;
  agentTemplatesDir?: string;
  log: { info(message: string): void; error(error: unknown, message: string): void };
}

/** Steps in build order; `stopAfter` names one of them. */
export const DEMO_STEPS = [
  'company',
  'models',
  'units',
  'people',
  'budget',
  'agents',
  'goals',
  'tasks',
  'approvals',
  'mail',
  'project',
] as const;
type Step = (typeof DEMO_STEPS)[number];

/** Marks the build as complete (event of the last step). */
const COMPLETE_EVENT = 'document.submitted';

class DemoStepFailed extends Error {
  constructor(what: string, outcome: unknown) {
    super(`demo step ${what} ended with ${JSON.stringify(outcome)}`);
  }
}

export function createDemoTenant(deps: Deps, options: DemoTenantOptions): DemoTenant {
  const content = options.content ?? DEMO_CONTENT;
  const label = options.label ?? DEMO_LABEL;
  const domain = `${label}.sim`;
  const emailOf = (loginName: string) => `${loginName}@${domain}`;
  let build: Promise<DemoBuildResult> | null = null;
  let readyTenant: string | null = null;
  let settled = false;
  /** Known as soon as the company exists, also while it is still being built. */
  let demoTenantId: string | null = null;

  async function ready(): Promise<DemoBuildResult> {
    build ??= locked()
      .then((result) => {
        readyTenant = result.tenantId;
        deps.log.info(`Demo company ${domain} ${result.created ? 'built' : 'present'}`);
        return result;
      })
      .catch((error: unknown) => {
        deps.log.error(error, `Demo company ${domain} could not be built`);
        return { status: 'failed', error: (error as Error).message } as DemoBuildResult;
      })
      .finally(() => {
        settled = true;
      });
    return build;
  }

  /** One build at a time across all servers on this database. */
  async function locked(): Promise<Extract<DemoBuildResult, { status: 'ready' }>> {
    // A transaction lock on its own connection, held while the steps run on others.
    const key = `industryfour-demo:${domain}`;
    return deps.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);
      return ensure();
    });
  }

  async function ensure(): Promise<Extract<DemoBuildResult, { status: 'ready' }>> {
    const ceoEmail = emailOf(content.ceo.loginName);
    let tenantId = await findTenant(ceoEmail);
    demoTenantId = tenantId;
    if (tenantId && (await isComplete(tenantId))) {
      // A finished demo only gets the supplements it lacks (DemoSupplement).
      await supplementsOf(createBuilder(deps, content, tenantId, emailOf, options.password));
      return { status: 'ready', tenantId, created: false };
    }
    if (!tenantId) {
      const outcome = await signUp(deps.db, deps.catalog, deps.clock, {
        tenantName: content.tenantName,
        mailDomainLabel: label,
        operatingMode: content.operatingMode,
        displayName: content.ceo.displayName,
        loginName: content.ceo.loginName,
        password: options.password,
      });
      if (outcome.status !== 'done') throw new DemoStepFailed('company', outcome);
      tenantId = outcome.tenantId;
      demoTenantId = tenantId;
    }
    const builder = createBuilder(deps, content, tenantId, emailOf, options.password);
    for (const step of DEMO_STEPS) {
      await builder[step]();
      if (options.stopAfter === step) throw new Error(`demo build stopped after ${step}`);
    }
    await supplementsOf(builder);
    return { status: 'ready', tenantId, created: true };
  }

  /** A supplement that fails (say, its sender was deactivated) leaves the demo usable. */
  async function supplementsOf(builder: { supplements(): Promise<void> }) {
    try {
      await builder.supplements();
    } catch (error) {
      deps.log.error(error, `Demo company ${domain}: a supplement could not be applied`);
    }
  }

  async function findTenant(email: string): Promise<string | null> {
    // The same lookup as the login (security definer, active humans only).
    const result = await deps.db.execute<{ tenant_id: string }>(
      sql`select tenant_id from auth_find_login(${email})`,
    );
    return result.rows[0]?.tenant_id ?? null;
  }

  async function isComplete(tenantId: string): Promise<boolean> {
    return withTenant(deps.db, tenantId, async (scope) => {
      const rows = await scope.tx
        .select({ id: events.id })
        .from(events)
        .where(and(eq(events.tenantId, tenantId), eq(events.name, COMPLETE_EVENT)))
        .limit(1);
      return rows.length > 0;
    });
  }

  return {
    ready,
    building: () => build !== null && !settled,
    testModelOnly: (tenantId) => options.testModelOnly && tenantId === demoTenantId,
    accessView() {
      if (!readyTenant) return null;
      return {
        accounts: content.logins.map((login) => ({
          email: emailOf(loginNameOf(content, login.key)),
          label: login.label,
        })),
        password: options.password,
      };
    },
  };
}

function loginNameOf(content: DemoContent, key: string): string {
  if (key === content.ceo.key) return content.ceo.loginName;
  const human = content.humans.find((entry) => entry.key === key);
  if (!human) throw new Error(`demo content: unknown person ${key}`);
  return human.loginName;
}

/** The steps for one demo company; each one skips what is already there. */
function createBuilder(
  deps: Deps,
  content: DemoContent,
  tenantId: string,
  emailOf: (loginName: string) => string,
  password: string,
): Record<Step | 'supplements', () => Promise<void>> {
  const { db, catalog, clock } = deps;
  const read = <T>(fn: (scope: TenantScope) => Promise<T>) => withTenant(db, tenantId, fn);
  const ids = new Map<string, string>();
  const idOf = (key: string) => {
    const id = ids.get(key);
    if (!id) throw new Error(`demo content: ${key} is not built yet`);
    return id;
  };

  async function run(actorKey: string, name: string, input: unknown): Promise<ActionOutcome> {
    return catalog.run(db, tenantId, { actor: { kind: 'human', id: idOf(actorKey) } }, name, input);
  }

  /** Runs an action that must be done at once. */
  async function act<T>(actorKey: string, name: string, input: unknown): Promise<T> {
    const outcome = await run(actorKey, name, input);
    if (outcome.status !== 'done') throw new DemoStepFailed(`${name} by ${actorKey}`, outcome);
    return outcome.result as T;
  }

  async function actorByEmail(email: string) {
    const [row] = await read((scope) =>
      scope.tx
        .select({ id: actors.id, orgUnitId: actors.orgUnitId })
        .from(actors)
        .where(and(eq(actors.tenantId, tenantId), eq(actors.email, email))),
    );
    return row ?? null;
  }

  async function unitIds() {
    const rows = await read((scope) =>
      scope.tx
        .select({ id: orgUnits.id, name: orgUnits.name })
        .from(orgUnits)
        .where(eq(orgUnits.tenantId, tenantId)),
    );
    return new Map(rows.map((row) => [row.name, row.id]));
  }

  async function loadKnown() {
    const ceo = await actorByEmail(emailOf(content.ceo.loginName));
    if (ceo) ids.set(content.ceo.key, ceo.id);
    const units = await unitIds();
    for (const unit of content.units) {
      const id = units.get(unit.name);
      if (id) ids.set(unit.key, id);
    }
    for (const human of content.humans) {
      const row = await actorByEmail(emailOf(human.loginName));
      if (row) ids.set(human.key, row.id);
    }
    const hired = await read((scope) =>
      scope.tx
        .select({ displayName: agentHirings.displayName, actorId: agentHirings.actorId })
        .from(agentHirings)
        .where(eq(agentHirings.tenantId, tenantId)),
    );
    for (const agent of content.agents) {
      const row = hired.find((entry) => entry.displayName === agent.displayName);
      if (row?.actorId) ids.set(agent.key, row.actorId);
    }
    const goalRows = await read((scope) =>
      scope.tx.select().from(goals).where(eq(goals.tenantId, tenantId)),
    );
    for (const goal of content.goals) {
      const row = goalRows.find((entry) => entry.title === goal.title);
      if (row) ids.set(`goal:${goal.key}`, row.id);
    }
  }

  async function ensureTask(task: DemoTask, projectId?: string) {
    let [row] = await read((scope) =>
      scope.tx
        .select({ id: tasks.id, state: tasks.state, assigneeId: tasks.assigneeId })
        .from(tasks)
        .where(and(eq(tasks.tenantId, tenantId), eq(tasks.title, task.title))),
    );
    if (!row) {
      const { taskId } = await act<{ taskId: string }>(task.creator, 'task.create', {
        title: task.title,
        description: task.description,
        // A task of a project lies on its board; the others serve a goal.
        // At the unit of the assignee, where the creator's rights reach.
        ...(projectId
          ? { projectId }
          : { goalId: idOf(`goal:${task.goal}`), orgUnitId: idOf(unitOf(task.assignee)) }),
        assigneeId: idOf(task.assignee),
      });
      [row] = await read((scope) =>
        scope.tx
          .select({ id: tasks.id, state: tasks.state, assigneeId: tasks.assigneeId })
          .from(tasks)
          .where(and(eq(tasks.tenantId, tenantId), eq(tasks.id, taskId))),
      );
    }
    // The assignee takes the task as far as the content says, step by step.
    const steps: Record<string, [string, unknown] | undefined> = {
      assigned: ['task.accept', {}],
      accepted: ['task.start', {}],
      in_progress: ['task.document', { documentation: task.documentation }],
      documented: ['task.complete', {}],
    };
    const order = ['assigned', 'accepted', 'in_progress', 'documented', 'completed'];
    let state = row!.state;
    while (order.indexOf(state) < order.indexOf(task.state)) {
      const next = steps[state];
      if (!next) throw new Error(`demo task ${task.title} stands in ${state}`);
      const [name, extra] = next;
      const result = await act<{ state: string }>(task.assignee, name, {
        taskId: row!.id,
        ...(extra as object),
      });
      state = result.state as typeof state;
    }
  }

  function unitOf(key: string): string {
    const entry =
      content.humans.find((human) => human.key === key) ??
      content.agents.find((agent) => agent.key === key);
    return entry ? entry.unit : content.ceo.unit;
  }

  async function approve(approvalId: string) {
    const [row] = await read((scope) =>
      scope.tx
        .select({ checksum: approvals.checksum, state: approvals.state })
        .from(approvals)
        .where(and(eq(approvals.tenantId, tenantId), eq(approvals.id, approvalId))),
    );
    if (row?.state !== 'pending') return;
    // Decided by the demo top, the decider the request names, as in the UI.
    await act(content.ceo.key, 'approval.approve', { approvalId, checksum: row.checksum });
    await deps.hiring.afterDecision(tenantId, approvalId);
  }

  return {
    async company() {
      await loadKnown();
    },

    async models() {
      const [current] = await read((scope) =>
        scope.tx.select().from(modelSettings).where(eq(modelSettings.tenantId, tenantId)),
      );
      const wanted = content.modelSettings;
      if (
        current &&
        current.claudeCeiling === wanted.claudeCeiling &&
        current.localCeiling === wanted.localCeiling &&
        current.testCeiling === wanted.testCeiling
      ) {
        return;
      }
      await act(content.ceo.key, 'model_settings.update', wanted);
    },

    async units() {
      const existing = await unitIds();
      for (const unit of content.units) {
        const id =
          existing.get(unit.name) ??
          (
            await act<{ orgUnitId: string }>(content.ceo.key, 'org_unit.create', {
              name: unit.name,
              ...(unit.parent ? { parentId: idOf(unit.parent) } : {}),
            })
          ).orgUnitId;
        ids.set(unit.key, id);
      }
      const ceo = await actorByEmail(emailOf(content.ceo.loginName));
      if (ceo && ceo.orgUnitId === null) {
        await act(content.ceo.key, 'actor.move', {
          actorId: ceo.id,
          orgUnitId: idOf(content.ceo.unit),
        });
      }
    },

    async people() {
      for (const human of content.humans) {
        if (ids.has(human.key)) continue;
        const { actorId } = await act<{ actorId: string }>(content.ceo.key, 'actor.create', {
          displayName: human.displayName,
          roleTitle: human.roleTitle,
          supervisorId: idOf(human.supervisor),
          orgUnitId: idOf(human.unit),
          loginName: human.loginName,
          password,
          roleTemplate: human.roleTemplate,
        });
        ids.set(human.key, actorId);
      }
    },

    async budget() {
      const [cap] = await read((scope) =>
        scope.tx
          .select({ id: operatingBudgets.id })
          .from(operatingBudgets)
          .where(and(eq(operatingBudgets.tenantId, tenantId), isNull(operatingBudgets.actorId))),
      );
      if (cap) return;
      await act(content.ceo.key, 'operating_budget.set', {
        amountMinor: content.companyBudgetMinor,
        currency: 'USD',
      });
    },

    async agents() {
      const { templates } = await loadAgentCatalog(deps.agentTemplatesDir);
      for (const agent of content.agents) {
        if (ids.has(agent.key)) continue;
        const template = templates.find((entry) => entry.code === agent.templateCode);
        if (!template) throw new Error(`demo content: no agent template ${agent.templateCode}`);
        // Hired from the catalog by the top: personnel and budget at once (Task_15).
        const result = await deps.hiring.hire(tenantId, idOf(content.ceo.key), {
          templateCode: agent.templateCode,
          displayName: agent.displayName,
          supervisorId: idOf(agent.supervisor),
          orgUnitId: idOf(agent.unit),
          mission: agent.mission,
          tools: [...template.tools],
          budgetMinor: agent.budgetMinor,
        });
        if (
          result.status !== 'filed' ||
          result.hiring.state !== 'ready' ||
          !result.hiring.actorId
        ) {
          throw new DemoStepFailed(`hiring ${agent.displayName}`, result);
        }
        ids.set(agent.key, result.hiring.actorId);
      }
    },

    async goals() {
      for (const goal of content.goals) {
        if (ids.has(`goal:${goal.key}`)) continue;
        const { goalId } = await act<{ goalId: string }>(content.ceo.key, 'goal.create', {
          title: goal.title,
        });
        ids.set(`goal:${goal.key}`, goalId);
      }
    },

    async tasks() {
      for (const task of content.tasks) await ensureTask(task);
    },

    async approvals() {
      const frame = content.standingApproval;
      const granteeId = idOf(frame.grantee);
      const [standing] = await read((scope) =>
        scope.tx
          .select({ id: standingApprovals.id })
          .from(standingApprovals)
          .where(
            and(
              eq(standingApprovals.tenantId, tenantId),
              eq(standingApprovals.granteeId, granteeId),
              eq(standingApprovals.purpose, frame.purpose),
            ),
          ),
      );
      if (!standing) {
        const until = new Date(clock.now().getTime() + frame.validForDays * 86_400_000);
        await act(frame.grantor, 'standing_approval.create', {
          granteeId,
          purpose: frame.purpose,
          counterparty: frame.counterparty,
          currency: frame.currency,
          maxPerUseMinor: frame.maxPerUseMinor,
          maxPerPeriodMinor: frame.maxPerPeriodMinor,
          period: frame.period,
          validUntil: until.toISOString().slice(0, 10),
        });
      }

      const placed = await read((scope) =>
        scope.tx.select().from(testPurchases).where(eq(testPurchases.tenantId, tenantId)),
      );
      const requested = await read((scope) =>
        scope.tx
          .select({ id: approvals.id, input: approvals.input })
          .from(approvals)
          .where(
            and(eq(approvals.tenantId, tenantId), eq(approvals.actionName, 'test_purchase.place')),
          ),
      );
      for (const purchase of content.purchases) {
        const same = (entry: { counterparty?: unknown; amountMinor?: unknown }) =>
          entry.counterparty === purchase.counterparty &&
          Number(entry.amountMinor) === purchase.amountMinor;
        if (placed.some(same)) continue;
        const request = requested.find((entry) => same(entry.input));
        if (request) {
          if (purchase.decision === 'approved') await approve(request.id);
          continue;
        }
        const outcome = await run(purchase.by, 'test_purchase.place', {
          amountMinor: purchase.amountMinor,
          currency: 'EUR',
          counterparty: purchase.counterparty,
          purpose: purchase.purpose,
        });
        const expected = purchase.decision === 'standing' ? 'done' : 'pending_approval';
        if (outcome.status !== expected) throw new DemoStepFailed('test_purchase.place', outcome);
        if (outcome.status === 'pending_approval' && purchase.decision === 'approved') {
          await approve(outcome.approvalId);
        }
      }
    },

    async mail() {
      const group = content.mailGroup;
      const address = emailOf(group.localPart);
      let [row] = await read((scope) =>
        scope.tx
          .select({ id: mailGroups.id })
          .from(mailGroups)
          .where(and(eq(mailGroups.tenantId, tenantId), eq(mailGroups.email, address))),
      );
      if (!row) {
        const { groupId } = await act<{ groupId: string }>(group.creator, 'mail_group.create', {
          name: group.name,
          localPart: group.localPart,
          orgUnitId: idOf(group.unit),
          goalId: idOf(`goal:${group.goal}`),
        });
        row = { id: groupId };
      }
      const groupId = row.id;
      const codes = await read((scope) =>
        scope.tx
          .select({ code: messageCategories.code })
          .from(messageCategories)
          .where(
            and(eq(messageCategories.tenantId, tenantId), eq(messageCategories.groupId, groupId)),
          ),
      );
      for (const category of group.categories) {
        if (codes.some((entry) => entry.code === category.code)) continue;
        await act(group.creator, 'message_category.create', { groupId, ...category });
      }
      const received = await read((scope) =>
        scope.tx
          .select({ from: messages.senderAddress })
          .from(messages)
          .where(and(eq(messages.tenantId, tenantId), eq(messages.groupId, groupId))),
      );
      for (const message of group.messages) {
        if (received.some((entry) => entry.from === message.from)) continue;
        // The inbound interface (Task_14): routed like any message from outside.
        const outcome = await deps.inbox.receive(tenantId, { ...message, to: address });
        if (outcome.status !== 'done') throw new DemoStepFailed('message.receive', outcome);
      }
    },

    async project() {
      const project = content.project;
      let [row] = await read((scope) =>
        scope.tx
          .select({ id: projects.id })
          .from(projects)
          .where(and(eq(projects.tenantId, tenantId), eq(projects.name, project.name))),
      );
      if (!row) {
        const { projectId } = await act<{ projectId: string }>(project.creator, 'project.create', {
          name: project.name,
          objective: project.objective,
          goalId: idOf(`goal:${project.goal}`),
          leadId: idOf(project.lead),
          orgUnitId: idOf(project.unit),
        });
        row = { id: projectId };
      }
      const projectId = row.id;
      const present = await read((scope) =>
        scope.tx
          .select({ actorId: projectParticipants.actorId })
          .from(projectParticipants)
          .where(
            and(
              eq(projectParticipants.tenantId, tenantId),
              eq(projectParticipants.projectId, projectId),
              isNull(projectParticipants.removedAt),
            ),
          ),
      );
      for (const key of project.participants) {
        if (present.some((entry) => entry.actorId === idOf(key))) continue;
        await act(project.creator, 'project.add_participant', { projectId, actorId: idOf(key) });
      }
      const posted = await read((scope) =>
        scope.tx
          .select({ body: projectMessages.body })
          .from(projectMessages)
          .where(
            and(eq(projectMessages.tenantId, tenantId), eq(projectMessages.projectId, projectId)),
          ),
      );
      for (const message of project.messages) {
        if (posted.some((entry) => entry.body === message.body)) continue;
        await act(message.author, 'project.post', { projectId, body: message.body });
      }
      for (const task of project.boardTasks) await ensureTask(task, projectId);

      const doc = project.document;
      let [document] = await read((scope) =>
        scope.tx
          .select({ id: documents.id, currentVersion: documents.currentVersion })
          .from(documents)
          .where(
            and(
              eq(documents.tenantId, tenantId),
              eq(documents.projectId, projectId),
              eq(documents.title, doc.title),
            ),
          ),
      );
      if (!document) {
        const created = await act<{ documentId: string; version: number }>(
          doc.author,
          'document.create',
          { projectId, typeCode: doc.typeCode, title: doc.title, fields: doc.versions[0] },
        );
        document = { id: created.documentId, currentVersion: created.version };
      }
      const documentId = document.id;
      for (let version = document.currentVersion + 1; version <= doc.versions.length; version++) {
        await act(doc.author, 'document.write_version', {
          documentId,
          fields: doc.versions[version - 1],
        });
      }
      // Last step and mark of a complete build: the current version goes to approval.
      await act(doc.author, 'document.submit', { documentId, version: doc.versions.length });
    },

    /** After the build and on every later start: what a supplement adds, if missing. */
    async supplements() {
      await loadKnown();
      for (const supplement of content.supplements) {
        for (const message of supplement.messages) {
          const senderId = idOf(message.from);
          const recipientId = idOf(message.to);
          // A sent message cannot be changed or deleted: once there, always there.
          const [sent] = await read((scope) =>
            scope.tx
              .select({ id: messages.id })
              .from(messages)
              .where(
                and(
                  eq(messages.tenantId, tenantId),
                  eq(messages.senderId, senderId),
                  eq(messages.recipientId, recipientId),
                  eq(messages.body, message.body),
                ),
              )
              .limit(1),
          );
          if (sent) continue;
          await act(message.from, 'message.send', { recipientId, body: message.body });
        }
      }
    },
  };
}
