import { expect, test, type Page } from '@playwright/test';
import { DESIGN_URL } from '../../playwright.config.ts';
import { decideAPosition, noApprovals, standingApprovals } from './support/approval-scenes.ts';
import {
  agentAnswers,
  askAboutWire,
  chatFirm,
  post as postJson,
  withScriptLock,
} from './support/chat-scenes.ts';
import { INQUIRY, LOOP_SCRIPT, salesAddress, waitForRunEnd } from './support/inbox-scenes.ts';
import { createTenantViaApi, loginAsLindner, PASSWORD, uniqueLabel } from './support/tenants.ts';

// Screenshot comparison with the approved design (docs/design.md, "Bildvergleich").
// For every screen, theme and width the reference image is taken from the design
// page (docs/design/screens/...) and the app must match it. Reference images are
// only re-recorded after an approved design change:
//   npx playwright test design-match --update-snapshots -g "design reference"

/** Logs in and returns the path of the app page to compare. */
type Prepare = (page: Page) => Promise<string>;

/** A fresh company of the design examples: two events, founder logged in by the sign-up. */
async function newLindner(page: Page): Promise<string> {
  return await createTenantViaApi(page.request, {
    tenantName: 'Schraubenwerk Lindner GmbH',
    // Unique, but as long as "lindner-schrauben" in the design: the hidden
    // personal details then wrap the same way.
    mailDomainLabel: `lindner-s${uniqueLabel().slice(4)}`,
  });
}

async function post<T>(page: Page, url: string, data: Record<string, string>): Promise<T> {
  const response = await page.request.post(url, { data });
  expect(response.ok()).toBe(true);
  return (await response.json()) as T;
}

/**
 * The org chart of the design (organigramm#aufbau): Petra Lang on top, Jonas
 * Krüger with the maintenance agent below him, purchasing and sales agent.
 * Returns the login address of the founder, the ids of the purchasing agent and
 * of Jonas Krüger, and the ids of the units.
 */
async function lindnerOrgChart(page: Page): Promise<{
  email: string;
  purchasingId: string;
  jonasId: string;
  unit: Record<string, string>;
}> {
  const email = await newLindner(page);
  const unit: Record<string, string> = {};
  for (const name of ['Einkauf', 'Fertigung', 'Geschäftsführung', 'Vertrieb']) {
    unit[name] = (await post<{ id: string }>(page, '/api/org-units', { name })).id;
  }
  const session = (await (await page.request.get('/api/session')).json()) as {
    actor: { id: string };
  };
  await post(page, `/api/actors/${session.actor.id}/move`, { orgUnitId: unit.Geschäftsführung! });
  type Created = { actor: { id: string } };
  const jonas = await post<Created>(page, '/api/actors', {
    displayName: 'Jonas Krüger',
    roleTitle: 'Meister Fertigung',
    orgUnitId: unit.Fertigung!,
    password: ORG_PASSWORD,
  });
  await post(page, '/api/actors', {
    kind: 'agent',
    displayName: 'Instandhalter-Agent',
    roleTitle: 'Instandhaltung',
    supervisorId: jonas.actor.id,
    orgUnitId: unit.Fertigung!,
  });
  const purchasing = await post<Created>(page, '/api/actors', {
    kind: 'agent',
    displayName: 'Einkauf-Agent',
    roleTitle: 'Einkauf und Lager',
    orgUnitId: unit.Einkauf!,
  });
  await post(page, '/api/actors', {
    kind: 'agent',
    displayName: 'Vertrieb-Agent',
    roleTitle: 'Vertrieb',
    orgUnitId: unit.Vertrieb!,
  });
  return { email, purchasingId: purchasing.actor.id, jonasId: jonas.actor.id, unit };
}
const ORG_PASSWORD = 'jonas-geheim-12345';

/**
 * Sales of the Lindner company for the inbox (Task_07): Jonas Krüger leads
 * sales (template teamLead), the sales agent may work on tasks, one goal.
 */
async function lindnerSales(page: Page) {
  const email = await newLindner(page);
  const unit = await post<{ id: string }>(page, '/api/org-units', { name: 'Vertrieb' });
  type Created = { actor: { email: string } };
  const jonas = await post<Created>(page, '/api/actors', {
    displayName: 'Jonas Krüger',
    roleTitle: 'Teamleiter Vertrieb',
    orgUnitId: unit.id,
    roleTemplate: 'teamLead',
    password: ORG_PASSWORD,
  });
  await post(page, '/api/actors', {
    kind: 'agent',
    displayName: 'Vertrieb-Agent',
    roleTitle: 'Vertrieb',
    orgUnitId: unit.id,
    roleTemplate: 'sales',
  });
  const goal = await post<{ id: string }>(page, '/api/goals', { title: 'Lieferfähigkeit halten' });
  return { email, unit, jonas: jonas.actor, goal };
}

/** The day the design shows ("Dienstag, 8. Dezember 2026"); see `freeze`. */
const DESIGN_DAY = 'Dienstag, 8. Dezember 2026';

/** Deadlines and the short id depend on when the test runs. */
const TASK_VOLATILE = '.list-meta, .decision-head .badge, .decision-head .mono';

const SCREENS: {
  name: string;
  design: string;
  state: string;
  prepare: Prepare;
  /** Steps in the app after it has loaded (e.g. open a form). */
  act?: (page: Page) => Promise<void>;
  hide?: string;
  /**
   * Text that depends on the day the test runs (weekday, month name, date),
   * replaced in the app by the text of the approved design before the picture
   * is taken, so a hidden box has the same size as in the design on every day
   * (docs/testing.md, "Bildvergleich"). Selector → text of the design.
   */
  freeze?: Record<string, string>;
  /**
   * Task_16: parts the app has and the approved design does not (recorded as
   * additions in docs/design.md); left out of the app picture only.
   */
  remove?: string;
  /**
   * Task_17: parts of the approved design that later tasks build (the other
   * tiles of the control room); left out of the design picture only.
   */
  designRemove?: string;
}[] = [
  { name: 'login', design: 'anmeldung.html', state: 'normal', prepare: async () => '/login' },
  { name: 'signup', design: 'anmeldung.html', state: 'firma', prepare: async () => '/signup' },
  {
    name: 'home',
    design: 'geruest.html',
    state: 'leer',
    prepare: async (page) => {
      await loginAsLindner(page);
      return '/';
    },
  },
  {
    name: 'audit-trail',
    design: 'pruefpfad.html',
    state: 'neu',
    prepare: async (page) => {
      await newLindner(page);
      return '/audit-trail';
    },
    // Date of the day heading: depends on when the test runs.
    hide: '.audit-list time',
    freeze: { '.audit-list .list-group-title time': DESIGN_DAY },
  },
  {
    name: 'audit-trail-detail',
    design: 'pruefpfad.html',
    state: 'detail',
    prepare: async (page) => {
      await newLindner(page);
      const response = await page.request.get('/api/events?name=tenant.created');
      const { items } = (await response.json()) as { items: { id: string }[] };
      return `/audit-trail/${items[0]!.id}`;
    },
    // Dates, ids and hashes differ in every run; their boxes keep their size.
    hide: '.audit-list time, .audit-detail time, .audit-detail .mono',
    freeze: {
      '.audit-list .list-group-title time': DESIGN_DAY,
      '.audit-detail .card-meta time': `${DESIGN_DAY}, 08:02:13`,
    },
  },
  {
    name: 'org-chart',
    design: 'organigramm.html',
    state: 'aufbau',
    prepare: async (page) => `/organization/${(await lindnerOrgChart(page)).purchasingId}`,
    // The address contains the unique mail domain of the test company.
    hide: '.detail dd.mono',
  },
  {
    name: 'org-chart-read-only',
    design: 'organigramm.html',
    state: 'aufbau-ohne-recht',
    prepare: async (page) => {
      const { email, purchasingId } = await lindnerOrgChart(page);
      await page.request.delete('/api/session');
      const login = await page.request.post('/api/session', {
        data: { email: `jonas.krueger@${email.split('@')[1]!}`, password: ORG_PASSWORD },
      });
      expect(login.status()).toBe(200);
      return `/organization/${purchasingId}`;
    },
    hide: '.detail dd.mono',
  },
  {
    name: 'org-chart-empty',
    design: 'organigramm.html',
    state: 'aufbau-leer',
    prepare: async (page) => {
      await newLindner(page);
      return '/organization';
    },
  },
  {
    name: 'org-chart-create',
    design: 'organigramm.html',
    state: 'anlegen',
    prepare: async (page) => {
      await lindnerOrgChart(page);
      return '/organization';
    },
    act: async (page) => {
      await page.locator('.page-actions').getByRole('button', { name: 'Stelle besetzen' }).click();
      await expect(page.getByRole('heading', { name: 'Stelle besetzen', level: 2 })).toBeVisible();
    },
  },
  {
    // Task_06: the master user looks at the rights of Jonas Krüger.
    name: 'org-chart-rights',
    design: 'organigramm.html',
    state: 'rechte',
    prepare: async (page) => {
      const { jonasId, unit } = await lindnerOrgChart(page);
      for (const permission of ['actor.create', 'permission.read']) {
        await post(page, `/api/actors/${jonasId}/permissions`, {
          permission,
          scopeType: 'org_unit',
          scopeId: unit.Fertigung!,
        });
      }
      return `/organization/${jonasId}`;
    },
    act: async (page) => {
      await page.locator('aside.detail').getByRole('button', { name: 'Rechte' }).click();
      await expect(page.getByRole('heading', { name: 'Rechte von Jonas Krüger' })).toBeVisible();
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      // The click scrolled the page (fixed bars sit where the scroll left them)
      // and the pointer would hover a card.
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.mouse.move(0, 0);
    },
  },
  {
    // Task_32: the company node with the ways into the settings.
    name: 'org-chart-company',
    design: 'organigramm.html',
    state: 'unternehmen',
    prepare: async (page) => {
      await lindnerOrgChart(page);
      return '/organization';
    },
    act: async (page) => {
      await page.getByRole('button', { name: /Schraubenwerk Lindner GmbH/ }).click();
      await expect(
        page.getByRole('heading', { name: 'Schraubenwerk Lindner GmbH', level: 2 }),
      ).toBeVisible();
      await page.mouse.move(0, 0);
    },
  },
  {
    // Task_32: "+" below Jonas Krüger, form with the preview node.
    name: 'org-chart-add-below',
    design: 'organigramm.html',
    state: 'darunter-besetzen',
    prepare: async (page) => `/organization/${(await lindnerOrgChart(page)).jonasId}`,
    act: async (page) => {
      await page.getByRole('button', { name: 'Stelle unter Jonas Krüger besetzen' }).click();
      await expect(page.locator('.org-node-ghost')).toBeVisible();
      await page.mouse.move(0, 0);
      // Task_42: the taller canvas puts the form below the fold on the phone, the page
      // scrolls to it; the full-page picture is taken from the top like the design.
      await page.evaluate(() => window.scrollTo(0, 0));
    },
  },
  {
    name: 'org-chart-error',
    design: 'organigramm.html',
    state: 'fehler',
    prepare: async (page) => {
      await newLindner(page);
      await page.route('**/api/org-chart*', (route) => route.abort());
      return '/organization';
    },
    // The design shows counters in the navigation that come with later tasks.
    hide: '.nav-item .count',
  },
];
SCREENS.push(
  {
    // Task_07: Jonas Krüger decides on a task assigned to him by the rule.
    name: 'tasks-accept',
    design: 'eingang.html',
    state: 'aufgabe-annehmen',
    prepare: async (page) => {
      const { unit, jonas, goal } = await lindnerSales(page);
      await post(page, '/api/tasks', {
        title: 'Kundenanfrage Hartmann Rahmenbau',
        description:
          '„Wir suchen 20.000 Schrauben für Bilderrahmen, Lieferung in vier Wochen. Was kostet das?“',
        goalId: goal.id,
        orgUnitId: unit.id,
      });
      await page.request.delete('/api/session');
      const login = await page.request.post('/api/session', {
        data: { email: jonas.email, password: ORG_PASSWORD },
      });
      expect(login.status()).toBe(200);
      const list = (await (await page.request.get('/api/tasks')).json()) as {
        mine: { id: string }[];
      };
      return `/tasks/${list.mine[0]!.id}`;
    },
    act: async (page) => {
      await expect(page.locator('article.decision .stream .event')).toHaveCount(2);
      // Since Task_42 the navigation carries no counters (they sit at the "Arbeit" toolbar of the org chart).
    },
    hide: TASK_VOLATILE,
  },
  {
    name: 'tasks-empty',
    design: 'eingang.html',
    state: 'aufgaben-leer',
    prepare: async (page) => {
      await newLindner(page);
      return '/tasks';
    },
  },
  {
    name: 'tasks-create',
    design: 'eingang.html',
    state: 'aufgabe-anlegen',
    prepare: async (page) => {
      await lindnerSales(page);
      return '/tasks';
    },
    act: async (page) => {
      await page.getByRole('button', { name: 'Aufgabe anlegen' }).click();
      await expect(
        page.getByLabel('Bereich', { exact: true }).locator('option', { hasText: 'Vertrieb' }),
      ).toHaveCount(1);
      await expect(
        page.getByLabel('Zuweisen an').locator('option', { hasText: 'Jonas' }),
      ).toHaveCount(1);
    },
  },
);

SCREENS.push(
  {
    // Task_08: the founder decides a position Jonas Krüger asked for.
    name: 'approvals-decide',
    design: 'eingang.html',
    state: 'freigabe-stelle',
    prepare: decideAPosition,
    act: async (page) => {
      await expect(page.locator('article.decision .stream .event')).toHaveCount(1);
      // Since Task_42 the navigation carries no counters (they sit at the "Arbeit" toolbar of the org chart).
    },
    // Deadline and times depend on when the test runs.
    hide: `${TASK_VOLATILE}, .decision-meta > span:not(.actor)`,
  },
  {
    name: 'approvals-empty',
    design: 'eingang.html',
    state: 'freigaben-leer',
    prepare: noApprovals,
  },
  {
    name: 'standing-approvals',
    design: 'eingang.html',
    state: 'dauerfreigaben',
    prepare: standingApprovals,
    act: async (page) => {
      await expect(page.getByText('Jonas Krüger: 120,50 € bei Stahlhandel Süd')).toBeVisible();
    },
    hide: '.list-meta',
  },
);

SCREENS.push({
  // Task_09: the AI models of a new company, no key in the environment.
  name: 'model-settings',
  design: 'geruest.html',
  state: 'ki-modelle',
  prepare: async (page) => {
    await newLindner(page);
    return '/settings/models';
  },
  act: async (page) => {
    await expect(page.getByText('Kein Cloud-Modell eingerichtet')).toBeVisible();
  },
});

SCREENS.push({
  // Task_11: the AI costs of a company with one agent and its monthly budget,
  // no calls yet; the price list shows the start values.
  name: 'ai-costs',
  design: 'geruest.html',
  state: 'ki-kosten',
  prepare: async (page) => {
    await newLindner(page);
    const { actor } = await post<{ actor: { id: string } }>(page, '/api/actors', {
      kind: 'agent',
      displayName: 'Einkauf-Agent',
      roleTitle: 'Disposition',
    });
    const response = await page.request.post('/api/operating-budgets', {
      data: { actorId: actor.id, amountMinor: 2500, currency: 'USD' },
    });
    expect(response.status()).toBe(200);
    return '/costs';
  },
  act: async (page) => {
    await expect(page.getByRole('meter', { name: 'Betriebsbudget' })).toContainText('25,00 $');
  },
  // The month in the selection depends on when the test runs.
  hide: '#costs-period',
  freeze: { '#costs-period option': 'Dezember 2026' },
});

SCREENS.push(
  {
    // Task_13: the chat of a new company, nothing asked yet.
    name: 'chat-empty',
    design: 'chat.html',
    state: 'leer',
    prepare: async (page) => {
      await newLindner(page);
      return '/chat';
    },
    // The large empty-state icon is an older trace of "message-square" in the
    // design (lucide-react draws it with a new path); alone it takes a third of
    // the tolerance. Its box stays, so the layout is still compared.
    hide: '.empty > .icon',
  },
  {
    // Task_13: an answer with its source, a figure from the data and a proposed task.
    name: 'chat-answer',
    design: 'chat.html',
    state: 'antwort',
    prepare: async (page) => {
      // The scripted test model may be held by another test for a while.
      test.setTimeout(120_000);
      await chatFirm(page);
      await askAboutWire(page);
      return '/chat';
    },
    act: async (page) => {
      await expect(page.getByText('Aufgabe anlegen?')).toBeVisible();
      // The chat brings the newest message into view; compare from the top.
      await page.evaluate(() => window.scrollTo(0, 0));
    },
    hide: '.msg-head time',
  },
  {
    // Task_13: no model is allowed, so no model was asked; the chat says why.
    name: 'chat-no-model',
    design: 'chat.html',
    state: 'kein-modell',
    prepare: async (page) => {
      await chatFirm(page, { models: false });
      await postJson(page, '/api/chat/knowledge', { question: 'Wer arbeitet hier?' });
      return '/chat';
    },
    act: async (page) => {
      await expect(page.getByText('Kein KI-Modell zugelassen')).toBeVisible();
      // The chat brings the newest message into view; compare from the top.
      await page.evaluate(() => window.scrollTo(0, 0));
    },
    hide: '.msg-head time',
    // B6 (Nacharbeiten): the founder may fix the refusal, so "KI-Modelle öffnen"
    // stands under it; the design state has no such link yet (docs/design.md).
    remove: '.msg-action .alert-actions',
  },
  {
    // Task_13: Petra addressed the purchasing agent; its reply is its statement.
    name: 'chat-agent',
    design: 'chat.html',
    state: 'agent',
    prepare: async (page) => {
      test.setTimeout(120_000);
      const firm = await chatFirm(page);
      await agentAnswers(page, firm, '@Einkauf-Agent bitte kümmere dich um Draht 2 mm.');
      return `/chat/${firm.agentId}`;
    },
    act: async (page) => {
      await expect(
        page.getByText('Aussage des Agenten, kein bestätigtes Firmenwissen'),
      ).toBeVisible();
      // The chat brings the newest message into view; compare from the top.
      await page.evaluate(() => window.scrollTo(0, 0));
    },
    hide: '.msg-head time',
  },
);

const THEMES = ['light', 'dark'] as const;

/** The time of the first event depends on when the test runs. */
SCREENS.push(
  {
    // Task_14: a customer inquiry to the collective address, classified by the
    // decision AI into a task, and a message from outside to Petra herself.
    name: 'mail',
    design: 'eingang.html',
    state: 'postfach',
    prepare: async (page) => {
      test.setTimeout(120_000);
      const firm = await chatFirm(page);
      const address = await salesAddress(page, firm);
      const session = (await (await page.request.get('/api/session')).json()) as {
        actor: { email: string };
      };
      await postJson(page, '/api/dev/inbound-messages', {
        from: 'einkauf@kunde-maier.example',
        to: session.actor.email,
        body: 'Wann kommt unsere Lieferung vom 2. Dezember?',
      });
      await withScriptLock(page, async () => {
        await postJson(page, '/api/dev/test-model/script', { steps: [{ text: INQUIRY }] });
        await postJson(page, '/api/dev/inbound-messages', {
          from: 'anfrage@maier-gmbh.example',
          to: address,
          body: 'Bitte ein Angebot für 5000 Schrauben M8, Lieferung bis 20.12.',
        });
      });
      return '/mail';
    },
    act: async (page) => {
      await expect(page.getByText('Eingeordnet: Anfrage')).toBeVisible();
    },
    // Times and the mail domain of the company differ per run.
    hide: '.list-meta time, .page-sub, .list-meta.mono',
  },
  {
    // Task_14: an agent read its mail four times in a row; Petra, its supervisor, sees it.
    name: 'anomalies',
    design: 'eingang.html',
    state: 'auffaelligkeiten',
    prepare: async (page) => {
      test.setTimeout(120_000);
      const firm = await chatFirm(page);
      await withScriptLock(page, async () => {
        await postJson(page, '/api/dev/test-model/script', { steps: LOOP_SCRIPT });
        await postJson(page, '/api/messages', {
          recipientId: firm.agentId,
          body: 'Lies deine Post.',
        });
        await waitForRunEnd(page, firm.agentId);
      });
      await expect
        .poll(async () => {
          const view = (await (await page.request.get('/api/anomalies')).json()) as {
            items: unknown[];
          };
          return view.items.length;
        })
        .toBe(1);
      return '/anomalies';
    },
    hide: '.list-meta time',
  },
);

SCREENS.push({
  // Task_16: a room just created by Petra Lang, nothing in it yet.
  name: 'project-room-empty',
  design: 'projektraum.html',
  state: 'leer',
  prepare: async (page) => {
    await newLindner(page);
    const session = (await (await page.request.get('/api/session')).json()) as {
      actor: { id: string };
    };
    const goal = await post<{ id: string }>(page, '/api/goals', { title: 'Neues Produkt' });
    const project = await post<{ id: string }>(page, '/api/projects', {
      name: 'Bilderrahmen-Schraube',
      objective: 'Produkt bis Tag 40 im Verkauf',
      goalId: goal.id,
      leadId: session.actor.id,
    });
    return `/project-rooms/${project.id}`;
  },
  remove: '.chat-compose, .doc-create',
});

/** Task_17: a company of the design built from the scenario, in the control room. */
async function lindnerFromScenario(page: Page): Promise<string> {
  const response = await page.request.post('/api/tenants', {
    data: {
      tenantName: 'Schraubenwerk Lindner GmbH',
      mailDomainLabel: `lindner-s${uniqueLabel().slice(4)}`,
      operatingMode: 'simulation',
      displayName: 'Petra Lang',
      loginName: 'petra.lang',
      password: PASSWORD,
      scenario: 'schraubenhersteller',
      // Task_28: the rule firm and the firm where nobody acts run with it.
      comparison: true,
    },
  });
  expect(response.status()).toBe(201);
  return '/control-room';
}

/**
 * Task_21: the machines of the run make one hour of an order, like the
 * design's running day: two machines run, the third stands with a fault (state
 * "normal"), or all stand without wire (state "notaus"); both put the figure below
 * its target like the design.
 */
async function produceOneHour(page: Page, how: 'fault' | 'no_material') {
  const machines = await (await page.request.get('/api/machines')).json();
  let wireBefore = 0;
  if (how === 'no_material') {
    const purchasing = await (await page.request.get('/api/purchasing')).json();
    const wire = purchasing.stock.find((item: { key: string }) => item.key === 'draht-2mm');
    wireBefore = wire.quantity;
    const issued = await page.request.post(`/api/stock/${wire.id}/movements`, {
      data: { quantity: wire.quantity },
    });
    expect(issued.ok(), await issued.text()).toBe(true);
  }
  for (const machine of machines.machines) {
    const placed = await page.request.post('/api/production-orders', {
      data: { machineId: machine.id, productKind: 'normschrauben', quantity: 100_000 },
    });
    expect(placed.ok(), await placed.text()).toBe(true);
  }
  if (how === 'fault') {
    const third = machines.machines.find((machine: { key: string }) => machine.key === 'presse-3');
    const reported = await page.request.post('/api/machine-faults', {
      data: { machineId: third.id, description: 'Stempel gebrochen, Maschine steht.' },
    });
    expect(reported.ok(), await reported.text()).toBe(true);
  }
  expect((await page.request.post('/api/simulation/step')).ok()).toBe(true);
  if (how === 'no_material') {
    // The wire comes back by an inventory count: the stock tile looks like the design's again.
    const after = await (await page.request.get('/api/purchasing')).json();
    const wire = after.stock.find((item: { key: string }) => item.key === 'draht-2mm');
    const counted = await page.request.post(`/api/stock/${wire.id}/movements`, {
      data: { kind: 'correction', quantity: wireBefore, reason: 'Inventur: Draht im Nebenlager' },
    });
    expect(counted.ok(), await counted.text()).toBe(true);
  }
}

/** Task_17 to 28: every tile of the control room is built (Task_28: agents and the comparison). */
const CONTROL_ROOM = {
  design: 'leitstand.html',
  // Task_18: the balance and its change differ from the design's run (day 14);
  // the tile's layout is compared, its figures are hidden on both sides.
  hide: [
    '.nav-item .count',
    '[data-tile="agentenkosten"] .meter-fill',
    '[data-tile="kontostand"] .kpi-value',
    '[data-tile="kontostand"] .kpi-delta',
    // Task_19: the design's stock is of day 14; the app's run is at its first step.
    '[data-tile="lager"] tbody td',
    // Task_20: the customers of the app's run asked on day 0, the design's on day 14.
    '[data-tile="auftragsbestand"] .kpi-value',
    '[data-tile="auftragsbestand"] .kpi-delta',
    // Task_26: the counts and the turnover of the order book are the run's.
    '[data-tile="auftragsbestand"] .mini-facts dd',
    // Task_21: the machines of the scenario have other names than the design's,
    // and the figure of the first hour is not the design's of day 14.
    '[data-tile="maschinen"] tbody td',
    '[data-tile="oee"] .kpi-value',
    // Task_28: the counts of the agents are the run's (the scenario has eight, the design seven).
    '[data-tile="agenten"] .actor-count .num',
    '[data-tile="agenten"] .source-tag',
    // Task_28: the figures of the three firms are the run's, not the design's of day 14.
    '[data-tile="vergleich"] td.num',
  ].join(', '),
  // Built here: clock, balance, agent costs and the event stream. The content of
  // the design's running company (costs, events) has no counterpart in a new run.
  designRemove: [
    '.tiles > .tile:not([data-tile="uhr"], [data-tile="kontostand"], [data-tile="agentenkosten"], [data-tile="auftragsbestand"], [data-tile="lager"], [data-tile="maschinen"], [data-tile="oee"], [data-tile="agenten"], [data-tile="ereignisstrom"], [data-tile="vergleich"])',
    '[data-tile="agentenkosten"] .mini-facts',
    '[data-tile="agentenkosten"] .source-tag',
    '[data-tile="ereignisstrom"] .stream > li',
  ].join(', '),
  // Addition (docs/design.md): the tile for a new run.
  // Task_20 (addition, docs/design.md): the order requests of the order book; Task_26
  // brings the design's offers, orders and turnover, so the rest is compared again.
  remove:
    '[data-tile="lauf"], [data-tile="ereignisstrom"] .stream > li, [data-tile="auftragsbestand"] .mini-facts > :is(dt, dd):nth-of-type(2)',
};

/**
 * Task_21: the texts of the design's machine table (the scenario names its
 * machines differently); the cells are hidden, but their width sets the columns.
 */
const MACHINE_NAMES = {
  '[data-tile="maschinen"] tbody td:first-child .stack > span:first-child': 'Gewindewalze 2',
};
const DESIGN_MACHINES = {
  ...MACHINE_NAMES,
  '[data-tile="maschinen"] .actor-role': 'seit 09:42 · Jonas Krüger',
  '[data-tile="maschinen"] td.num': '412 Stk./h',
  '[data-tile="maschinen"] .badge > span': 'Störung',
};

/** Task_28: day and leader of the design's comparison (day 14). */
const DESIGN_COMPARISON = {
  '[data-tile="vergleich"] thead th:first-child': 'Kennzahl, Tag 14',
  '[data-tile="vergleich"] .source-tag':
    'Alle drei mit Startwert 4711. Regel-Firma liegt beim Kontostand vorn.',
};

/** The costs of the design's run; the app's new run has spent nothing. */
const DESIGN_COSTS = {
  '[data-tile="agentenkosten"] .meter-value': '4,82 € von 20,00 €',
  '[data-tile="agentenkosten"] .meter-foot': 'Uhr hält bei 20,00 € an',
};

SCREENS.push(
  {
    ...CONTROL_ROOM,
    name: 'control-room-empty',
    state: 'leer',
    prepare: lindnerFromScenario,
    // Task_28: the scenario company has its agents from the start; the design's
    // empty company none. Only the head of the tile "Tätigkeit der Agenten" is compared.
    designRemove: `${CONTROL_ROOM.designRemove}, [data-tile="agenten"] > :not(.tile-head)`,
    remove: `${CONTROL_ROOM.remove}, [data-tile="agenten"] > :not(.tile-head)`,
    freeze: {
      '[data-tile="agentenkosten"] .meter-value': '0,00 € von 20,00 €',
      ...MACHINE_NAMES,
    },
  },
  {
    ...CONTROL_ROOM,
    name: 'control-room-running',
    state: 'normal',
    prepare: async (page) => {
      const url = await lindnerFromScenario(page);
      // Task_18: one step opens the bank account (the tile shows a balance).
      expect((await page.request.post('/api/simulation/step')).ok()).toBe(true);
      await produceOneHour(page, 'fault');
      // Slow tempo, then back to the tempo of the design: no step before the picture.
      expect(
        (await page.request.post('/api/simulation/start', { data: { tempo: 'slow' } })).ok(),
      ).toBe(true);
      expect(
        (await page.request.post('/api/simulation/tempo', { data: { tempo: 'normal' } })).ok(),
      ).toBe(true);
      return url;
    },
    freeze: {
      '.clock-value': 'Tag 14 · Di 10:26',
      ...DESIGN_COSTS,
      ...DESIGN_MACHINES,
      ...DESIGN_COMPARISON,
    },
  },
  {
    ...CONTROL_ROOM,
    name: 'control-room-stop',
    state: 'notaus',
    prepare: async (page) => {
      const url = await lindnerFromScenario(page);
      expect((await page.request.post('/api/simulation/step')).ok()).toBe(true);
      await produceOneHour(page, 'no_material');
      expect(
        (await page.request.post('/api/agent-stops', { data: { targetType: 'tenant' } })).ok(),
      ).toBe(true);
      return url;
    },
    freeze: {
      '.clock-value': 'Tag 14 · 10:31',
      '.alert-title': 'Not-Aus aktiv seit 10:31',
      ...DESIGN_COSTS,
      ...DESIGN_MACHINES,
      ...DESIGN_COMPARISON,
    },
  },
);

const VOLATILE = '.event-time';

/**
 * The design traces the Lucide icons by hand, the app uses the originals from
 * lucide-react: a few hundred pixels differ (measured 08.12.2026: login and signup
 * 0, start page 143 to 244). Anything larger is a real deviation.
 */
const TOLERANCE = { maxDiffPixels: 400 };

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
}

/** Replaces text that depends on the day with the text of the design (see `freeze`). */
async function freeze(page: Page, texts: Record<string, string> | undefined) {
  for (const [selector, text] of Object.entries(texts ?? {})) {
    const count = await page.locator(selector).evaluateAll((elements, value) => {
      for (const element of elements) element.textContent = value;
      return elements.length;
    }, text);
    // A selector that no longer matches would silently stop freezing the date.
    expect(count, `freeze: nothing matches ${selector}`).toBeGreaterThan(0);
  }
}

/** Hides volatile text; the boxes keep their size, so the layout stays comparable. */
async function hide(page: Page, selector: string | undefined) {
  if (selector)
    await page.addStyleTag({ content: `${selector} { visibility: hidden !important; }` });
}

for (const screen of SCREENS) {
  for (const theme of THEMES) {
    const file = (projectName: string) => `${screen.name}-${theme}-${projectName}.png`;

    test(`design reference: ${screen.name} ${theme}`, async ({ page }, testInfo) => {
      await page.goto(`${DESIGN_URL}/screens/${screen.design}?theme=${theme}#${screen.state}`);
      // The design pages load no font file; give them the font of the app.
      await page.addStyleTag({
        content:
          "@font-face { font-family: 'Inter'; font-weight: 100 900; src: url('/fonts/inter/InterVariable.woff2') format('woff2'); }",
      });
      await settle(page);
      await hide(page, screen.hide);
      if (screen.designRemove) {
        await page.addStyleTag({ content: `${screen.designRemove} { display: none !important; }` });
      }
      await expect(page).toHaveScreenshot(file(testInfo.project.name), {
        fullPage: true,
        mask: [page.locator(VOLATILE)],
      });
    });

    test(`app matches the design: ${screen.name} ${theme}`, async ({ page }, testInfo) => {
      await page.addInitScript((value) => localStorage.setItem('i4-theme', value), theme);
      await page.goto(await screen.prepare(page));
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      if (screen.act) await screen.act(page);
      await freeze(page, screen.freeze);
      await settle(page);
      await hide(page, screen.hide);
      if (screen.remove) {
        await page.addStyleTag({ content: `${screen.remove} { display: none !important; }` });
      }
      await expect(page).toHaveScreenshot(file(testInfo.project.name), {
        fullPage: true,
        mask: [page.locator(VOLATILE)],
        ...TOLERANCE,
      });
    });
  }
}
