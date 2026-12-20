/**
 * Content of the demo company (Nacharbeit Demo-Firma, docs/architecture.md,
 * "Demo-Firma"): data only, no logic. `demo-tenant.ts` builds it step by step
 * through the regular actions. With Task_17 this content is to come from the
 * scenario "Schraubenhersteller" (anchor in Roadmap/Tasks/Task_17.md).
 *
 * All names, companies and addresses are invented. Keys (`key`, `unit`,
 * `supervisor`, ...) only connect the entries of this file.
 */

/** Mail domain label of the demo: its company is the one with `demo.sim`. */
export const DEMO_LABEL = 'demo';

export type DemoTaskState = 'assigned' | 'accepted' | 'in_progress' | 'completed';

export interface DemoHuman {
  key: string;
  displayName: string;
  roleTitle: string;
  loginName: string;
  unit: string;
  supervisor: string;
  roleTemplate: string;
}

export interface DemoAgent {
  key: string;
  templateCode: string;
  displayName: string;
  unit: string;
  supervisor: string;
  mission: string;
  budgetMinor: number;
}

export interface DemoTask {
  title: string;
  description: string;
  creator: string;
  assignee: string;
  goal: string;
  state: DemoTaskState;
  documentation?: string;
}

export interface DemoPurchase {
  by: string;
  amountMinor: number;
  counterparty: string;
  purpose: string;
  /** How it is decided: inside the standing approval, approved by the top, or still open. */
  decision: 'standing' | 'approved' | 'pending';
}

/**
 * Content added after the first version of the demo (Nachprüfung der Demo-Firma).
 * A finished demo never runs its build steps again; a supplement is applied on
 * the next start to a demo that lacks it, exactly once. Each item is found again
 * by something nobody can change afterwards (a sent message stays as it is), so
 * it never runs twice and never touches what the people did in the demo.
 * Supplements are only ever appended, never edited.
 */
export interface DemoSupplement {
  id: string;
  /** Internal messages sent with `message.send` by the demo person `from`. */
  messages: { from: string; to: string; body: string }[];
}

export interface DemoContent {
  tenantName: string;
  operatingMode: 'simulation';
  ceo: { key: string; displayName: string; loginName: string; unit: string };
  /** In build order: a parent unit comes before its children. */
  units: { key: string; name: string; parent?: string }[];
  humans: DemoHuman[];
  logins: { key: string; label: string }[];
  modelSettings: { claudeCeiling: string; localCeiling: string; testCeiling: string };
  companyBudgetMinor: number;
  agents: DemoAgent[];
  goals: { key: string; title: string }[];
  tasks: DemoTask[];
  standingApproval: {
    grantor: string;
    grantee: string;
    purpose: string;
    counterparty: string;
    currency: string;
    maxPerUseMinor: number;
    maxPerPeriodMinor: number;
    period: string;
    validForDays: number;
  };
  purchases: DemoPurchase[];
  mailGroup: {
    name: string;
    localPart: string;
    unit: string;
    goal: string;
    creator: string;
    categories: { code: string; name: string; description: string }[];
    messages: { from: string; body: string }[];
  };
  project: {
    name: string;
    objective: string;
    goal: string;
    lead: string;
    unit: string;
    creator: string;
    participants: string[];
    messages: { author: string; body: string }[];
    boardTasks: DemoTask[];
    document: {
      typeCode: string;
      title: string;
      author: string;
      /** Fields of every version in order; the last one is submitted. */
      versions: Record<string, unknown>[];
    };
  };
  supplements: DemoSupplement[];
}

export const DEMO_CONTENT: DemoContent = {
  tenantName: 'Demo-Schraubenwerk Musterstadt GmbH',
  operatingMode: 'simulation',
  ceo: {
    key: 'vogt',
    displayName: 'Katrin Vogt',
    loginName: 'geschaeftsfuehrung',
    unit: 'gf',
  },
  units: [
    { key: 'gf', name: 'Geschäftsführung' },
    { key: 'verwaltung', name: 'Verwaltung' },
    { key: 'vertrieb', name: 'Vertrieb' },
    { key: 'produktion', name: 'Produktion' },
    { key: 'instandhaltung', name: 'Instandhaltung', parent: 'produktion' },
  ],
  humans: [
    {
      key: 'albers',
      displayName: 'Jana Albers',
      roleTitle: 'Sachbearbeitung Einkauf',
      loginName: 'einkauf',
      unit: 'verwaltung',
      supervisor: 'vogt',
      roleTemplate: 'accounting',
    },
    {
      key: 'brandt',
      displayName: 'Michael Brandt',
      roleTitle: 'Produktionsleitung',
      loginName: 'michael.brandt',
      unit: 'produktion',
      supervisor: 'vogt',
      roleTemplate: 'manager',
    },
    {
      key: 'wendt',
      displayName: 'Tobias Wendt',
      roleTitle: 'Fertigungsleitung',
      loginName: 'tobias.wendt',
      unit: 'produktion',
      supervisor: 'brandt',
      roleTemplate: 'foreman',
    },
    {
      key: 'petersen',
      displayName: 'Ralf Petersen',
      roleTitle: 'Instandhaltung',
      loginName: 'ralf.petersen',
      unit: 'instandhaltung',
      supervisor: 'brandt',
      roleTemplate: 'maintenance',
    },
    {
      key: 'seidel',
      displayName: 'Laura Seidel',
      roleTitle: 'Vertriebsleitung',
      loginName: 'laura.seidel',
      unit: 'vertrieb',
      supervisor: 'vogt',
      roleTemplate: 'teamLead',
    },
  ],
  /** The accounts the login page offers (the top and one without boss rights). */
  logins: [
    { key: 'vogt', label: 'Geschäftsführung' },
    { key: 'albers', label: 'Einkauf' },
  ],
  /** Only the test model, up to "confidential": chat and agents answer for free. */
  modelSettings: { claudeCeiling: 'none', localCeiling: 'none', testCeiling: 'confidential' },
  /** Upper limit of all model costs of the company (US cent). */
  companyBudgetMinor: 20_000,
  agents: [
    {
      key: 'instandhaltung-agent',
      templateCode: 'maintenance',
      displayName: 'Instandhaltungs-Agent',
      unit: 'instandhaltung',
      supervisor: 'petersen',
      mission:
        'Du unterstützt die Instandhaltung der drei Gewinderollmaschinen und Pressen: ' +
        'Wartungspläne pflegen, Störungen auswerten, Ersatzteilbedarf melden.',
      budgetMinor: 1_500,
    },
    {
      key: 'vertrieb-agent',
      templateCode: 'sales',
      displayName: 'Vertriebs-Agent',
      unit: 'vertrieb',
      supervisor: 'seidel',
      mission:
        'Du bereitest Angebote für Schrauben nach Norm und Zeichnung vor und fasst ' +
        'Kundenanfragen für die Vertriebsleitung zusammen.',
      budgetMinor: 2_500,
    },
    {
      key: 'buchhaltung-agent',
      templateCode: 'accounting',
      displayName: 'Buchhaltungs-Agent',
      unit: 'verwaltung',
      supervisor: 'vogt',
      mission:
        'Du prüfst Eingangsrechnungen gegen Bestellungen und bereitest Zahlungsvorschläge ' +
        'vor. Geld gibt immer ein Mensch frei.',
      budgetMinor: 2_000,
    },
    {
      key: 'projekt-agent',
      templateCode: 'project-lead',
      displayName: 'Projekt-Agent',
      unit: 'produktion',
      supervisor: 'brandt',
      mission:
        'Du verfolgst Termine und offene Punkte der Kundenprojekte der Produktion und ' +
        'berichtest der Produktionsleitung über Stand und Risiken.',
      budgetMinor: 3_000,
    },
  ],
  goals: [
    { key: 'liefer', title: 'Lieferfähigkeit halten' },
    { key: 'ausschuss', title: 'Ausschussquote unter 1,5 % senken' },
  ],
  tasks: [
    {
      title: 'Angebot Sechskantschrauben M8 für Nordhafen Maschinenbau prüfen',
      description: '20.000 Stück M8x40, verzinkt, Liefertermin Ende Januar.',
      creator: 'vogt',
      assignee: 'seidel',
      goal: 'liefer',
      state: 'assigned',
    },
    {
      title: 'Lieferantenvergleich Walzdraht erstellen',
      description:
        'Drei Angebote für Walzdraht 10B21 gegenüberstellen: Preis, Lieferzeit, Zeugnisse.',
      creator: 'vogt',
      assignee: 'albers',
      goal: 'liefer',
      state: 'accepted',
    },
    {
      title: 'Wartungsplan Gewinderollmaschine 2 aktualisieren',
      description: 'Intervalle nach den Störungen im November anpassen.',
      creator: 'brandt',
      assignee: 'petersen',
      goal: 'ausschuss',
      state: 'in_progress',
    },
    {
      title: 'Prüfmittel der Endkontrolle kalibrieren',
      description: 'Messschieber und Gewindelehrdorne der Endkontrolle.',
      creator: 'brandt',
      assignee: 'wendt',
      goal: 'ausschuss',
      state: 'completed',
      documentation:
        'Zwölf Messschieber und zwei Gewindelehrdorne kalibriert, keine Abweichungen. ' +
        'Protokolle liegen im Prüfmittelordner der Endkontrolle.',
    },
    {
      title: 'Monatsbericht Ausschussquote November',
      description: 'Ausschuss je Maschine und Hauptursachen.',
      creator: 'vogt',
      assignee: 'brandt',
      goal: 'ausschuss',
      state: 'completed',
      documentation:
        'Ausschussquote November 1,8 %. Hauptursache: verschlissene Rollbacken an ' +
        'Gewinderollmaschine 2; Tausch ist eingeplant.',
    },
    {
      title: 'Schmierintervalle der Pressen auswerten',
      description: 'Verbrauch an Schmierstoff je Presse aus den letzten drei Monaten.',
      creator: 'brandt',
      assignee: 'instandhaltung-agent',
      goal: 'ausschuss',
      state: 'assigned',
    },
    {
      title: 'Kundenanfragen der Woche zusammenfassen',
      description: 'Kurze Übersicht für die Vertriebsleitung.',
      creator: 'seidel',
      assignee: 'vertrieb-agent',
      goal: 'liefer',
      state: 'assigned',
    },
  ],
  standingApproval: {
    grantor: 'vogt',
    grantee: 'albers',
    purpose: 'Verbrauchsmaterial Fertigung',
    counterparty: 'Werkzeughandel Nordstadt GmbH',
    currency: 'EUR',
    maxPerUseMinor: 50_000,
    maxPerPeriodMinor: 200_000,
    period: 'month',
    validForDays: 365,
  },
  purchases: [
    {
      by: 'albers',
      amountMinor: 32_000,
      counterparty: 'Werkzeughandel Nordstadt GmbH',
      purpose: 'Verbrauchsmaterial Fertigung',
      decision: 'standing',
    },
    {
      by: 'albers',
      amountMinor: 1_850_000,
      counterparty: 'Drahtwerk Ostfeld GmbH',
      purpose: 'Walzdraht 10 t für die Fertigung im Januar',
      decision: 'approved',
    },
    {
      by: 'albers',
      amountMinor: 640_000,
      counterparty: 'Messtechnik Birkenau GmbH',
      purpose: 'Gewindemessgerät für die Endkontrolle',
      decision: 'pending',
    },
  ],
  mailGroup: {
    name: 'Vertrieb',
    localPart: 'vertrieb',
    unit: 'vertrieb',
    goal: 'liefer',
    creator: 'vogt',
    categories: [
      { code: 'anfrage', name: 'Anfrage', description: 'Preis- und Lieferanfragen von Kunden' },
      {
        code: 'reklamation',
        name: 'Reklamation',
        description: 'Beschwerden über gelieferte Ware',
      },
    ],
    messages: [
      {
        from: 'einkauf@nordhafen-maschinenbau.example',
        body:
          'Guten Tag, wir benötigen 20.000 Sechskantschrauben M8x40, verzinkt, bis Ende ' +
          'Januar. Bitte senden Sie uns ein Angebot. Freundliche Grüße, Einkauf Nordhafen ' +
          'Maschinenbau',
      },
      {
        from: 'qualitaet@talbrueck-anlagen.example',
        body:
          'Guten Tag, in der Lieferung vom 2. Dezember waren bei etwa 300 Schrauben M10 die ' +
          'Gewinde beschädigt. Wir bitten um Klärung und Ersatz. Qualitätssicherung Talbrück ' +
          'Anlagenbau',
      },
    ],
  },
  project: {
    name: 'Erstbemusterung Schraube M10 für Talbrück Anlagenbau',
    objective:
      'Erstmuster der Sonderschraube M10 nach Kundenzeichnung fertigen, prüfen und mit ' +
      'Erstmusterprüfbericht bis Ende Januar freigeben lassen.',
    goal: 'liefer',
    lead: 'brandt',
    unit: 'produktion',
    creator: 'vogt',
    participants: ['wendt', 'seidel', 'projekt-agent'],
    messages: [
      {
        author: 'brandt',
        body:
          'Die Kundenzeichnung ist freigegeben. Die Musterteile laufen nächste Woche auf ' +
          'Gewinderollmaschine 1.',
      },
      {
        author: 'seidel',
        body: 'Der Kunde erwartet den Erstmusterprüfbericht bis zum 20. Januar.',
      },
    ],
    boardTasks: [
      {
        title: 'Musterteile für die Erstbemusterung fertigen',
        description: '50 Musterteile M10 nach Zeichnung, getrennt lagern.',
        creator: 'brandt',
        assignee: 'wendt',
        goal: 'liefer',
        state: 'accepted',
      },
    ],
    document: {
      typeCode: 'project-charter',
      title: 'Projektauftrag Erstbemusterung M10',
      author: 'brandt',
      versions: [
        {
          objective: 'Erstmuster der Sonderschraube M10 fertigen und freigeben lassen.',
          scope: 'Fertigung von 50 Musterteilen, Maß- und Gewindeprüfung, Prüfbericht.',
          dueOn: '2027-01-29',
        },
        {
          objective: 'Erstmuster der Sonderschraube M10 fertigen und freigeben lassen.',
          scope:
            'Fertigung von 50 Musterteilen, Maß- und Gewindeprüfung, Zugversuch, ' +
            'Erstmusterprüfbericht.',
          outOfScope: 'Serienfreigabe und Verpackungsvorschrift.',
          dueOn: '2027-01-29',
          budget: { amountMinor: 450_000, currency: 'EUR' },
          milestones: [
            { title: 'Musterteile gefertigt', dueOn: '2027-01-15' },
            { title: 'Prüfbericht beim Kunden', dueOn: '2027-01-20' },
          ],
        },
      ],
    },
  },
  supplements: [
    {
      // Nachprüfung der Demo-Firma, Befund 3: no demo account opens an empty mailbox.
      id: 'mailbox-1',
      messages: [
        {
          from: 'vogt',
          to: 'albers',
          body:
            'Hallo Jana, bitte vergleiche bis Freitag die Angebote für Walzdraht und schick ' +
            'mir deine Empfehlung. Danke, Katrin',
        },
        {
          from: 'albers',
          to: 'vogt',
          body:
            'Hallo Katrin, die Bestellung der Prüfmittel bei der Messtechnik Birkenau GmbH ' +
            '(6.400 €) wartet auf deine Freigabe. Ohne sie verschiebt sich die Kalibrierung ' +
            'um zwei Wochen. Viele Grüße, Jana',
        },
      ],
    },
  ],
};
