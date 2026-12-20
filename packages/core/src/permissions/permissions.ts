/**
 * Single permissions (Einzelrechte) of the application (Task_06). A permission
 * is named like an action, `<object>.<verb>`; every action of the catalog names
 * the one it needs, read routes declare theirs. A permission that is not in this
 * list cannot be held by anybody ("default deny"). Later tasks add their own.
 */
export const PERMISSIONS = [
  /** Create actors (humans and agents) in the org chart ("Einstellen"). */
  'actor.create',
  'actor.move',
  'actor.deactivate',
  'org_unit.create',
  /** Give permissions to other actors (only those one holds oneself). */
  'permission.grant',
  'permission.revoke',
  /** See the permissions of other actors. */
  'permission.read',
  /** Task_33: create roles and change their entries (they act on every actor of the role). */
  'role.manage',
  /** Read the audit trail (event log). */
  'audit.read',
  /** Change company settings; the action follows with the settings. */
  'tenant.update',
  /** Create tasks (Task_07); scope: the org unit the task belongs to. */
  'task.create',
  /** See tasks of others at their place; one's own tasks need no permission to be seen. */
  'task.read',
  /** Work on tasks assigned to oneself: accept, reject, start, document, complete. */
  'task.work',
  /** Cancel tasks at their place. */
  'task.cancel',
  /** Add task types with their assignment rule (data, not code). */
  'task_type.create',
  /** Add company goals that tasks refer to; Task_37: also move and close them. */
  'goal.create',
  /** Task_37: link the positions responsible for a goal, at their place. */
  'goal.assign',
  /** Task_38: change the shared arrangement of the org chart canvas (company-wide). */
  'canvas.arrange',
  /**
   * Decide approval requests (Task_08) of actors at its place: approve, reject,
   * ask for a revision. Humans only (enforced by the database).
   */
  'approval.decide',
  /** Mark further actions of the company as needing an approval (own classes). */
  'approval_rule.create',
  /** Approve a frame once (standing approval) for an actor at its place. Humans only. */
  'standing_approval.create',
  /** Revoke a standing approval at the place of its holder; works at once. */
  'standing_approval.revoke',
  /** Stand-in for spending money until Task_18/19 (class "money"). */
  'test_purchase.place',
  /**
   * Decide which AI model may see which data class, and the model names
   * (Task_09). Company-wide; agents need a human approval (class permissions).
   */
  'model_settings.update',
  /**
   * See model costs and operating budgets (Task_11) of the actors at its place;
   * the company cap and the totals of the company need it company-wide.
   */
  'cost.read',
  /**
   * Set the monthly operating budget of an agent at its place, or the company
   * cap (company-wide). Class money: below the top it needs an approval; an
   * agent never changes its own budget.
   */
  'operating_budget.set',
  /** Add an entry to the price list of AI models (company-wide; agents need an approval). */
  'model_price.set',
  /**
   * Define an agent at its place (Task_12): mission, tools, step limit,
   * schedule. Humans only; nobody defines himself.
   */
  'agent.configure',
  /** Stop agents at its place at once (emergency stop); company-wide stops all. Humans only. */
  'agent.stop',
  /** Let stopped agents work again. Humans only. */
  'agent.resume',
  /** Send an internal message to an actor of the company (Task_12). */
  'message.send',
  /** Read the messages sent to oneself. */
  'message.read',
  /** Write one's own core memory (agents, Task_12). */
  'agent_memory.write',
  /**
   * Ask the company knowledge in the chat and search it (Task_13). The answer
   * holds only what the asker may see through his other permissions.
   */
  'knowledge.search',
  /**
   * Set up the mailbox of the company (Task_14): collective addresses and the
   * categories the decision AI sorts their messages into. Company-wide.
   */
  'inbox.configure',
  /**
   * Change the settings of the decision AI (Task_14): thresholds of the anomaly
   * rules and the actions it rates. Company-wide; agents need an approval.
   */
  'decision_settings.update',
  /**
   * Task_15: create a time-limited helper (co-worker) for a part of one's own
   * task. Agents only; a helper never gets it (no helpers of helpers).
   */
  'helper.create',
  /**
   * Task_16: start a project at a place (its org unit or the company level), with
   * a lead and participants. Participants get their rights from taking part.
   */
  'project.create',
  /**
   * See project rooms, their boards and documents without taking part (e.g. the
   * head of a unit for the projects of the unit). Participants have it for their
   * project by taking part.
   */
  'project.read',
  /** Add and remove participants, change state and limits of a project (the lead has it). */
  'project.manage',
  /** Write into the room of a project (participants have it for their project). */
  'project.post',
  /** Create handoff documents, write versions and submit them (participants). */
  'document.write',
  /** Task_17: start, pause, step and tempo of the simulation clock; reset a run. */
  'simulation.control',
  /** Task_18: see the ledger, the open items and the statement of the bank. */
  'ledger.read',
  /** Task_18: pay an open item to a supplier (class money: approval or standing approval). */
  'payment.execute',
  /** Task_18: cancel a booking without bank movement by a reversal (humans only). */
  'ledger.correct',
  /** Task_19: see stock, suppliers, catalogs, orders and supplier invoices. */
  'stock.read',
  /** Task_19: take goods from stock (an issue never goes below zero). */
  'stock.move',
  /** Task_19: correct the stock with a reason (inventory; humans only). */
  'stock.correct',
  /** Task_19: order at a supplier (class money: approval or standing approval). */
  'purchase_order.place',
  /** Task_19: post the goods receipt against an order. */
  'goods_receipt.post',
  /** Task_19: enter a supplier invoice as structured fields; the system checks it. */
  'supplier_invoice.record',
  /** Task_19: clarify a flagged supplier invoice (humans only). */
  'supplier_invoice.resolve',
  /** Task_19: change the bank details of a supplier (always with an approval). */
  'supplier.manage',
  /** Task_19: write to a supplier over the known channel (agents with an approval). */
  'supplier_message.send',
  /** Task_20: estimates of market research (demand, price level, trend; never the truth). */
  'market.research',
  /** Task_20: set the price the company offers a product kind for. */
  'market_offer.set',
  /** Task_20: see the requests of customers (control room tile "order book"). */
  'customer_request.read',
  /** Task_25: see offers and orders. */
  'offer.read',
  /** Task_25: draft the offer for a customer request (the system sets price and date). */
  'offer.write',
  /** Task_25: send an offer to the customer (agents with an approval or a standing approval). */
  'offer.send',
  /** Task_25: ask for a price below the offer price (always the decision of a human). */
  'offer.discount',
  /** Task_21: machine data, OEE, faults and logbook of a machine (scope machine or unit). */
  'machine.read',
  /** Task_21: put a production order on a machine. */
  'production_order.create',
  /** Task_21: report a fault of a machine by hand (the machine stops until repaired). */
  'machine_fault.report',
  /** Task_21: ask for a maintenance of a machine (a task "Wartung"; planned stop). */
  'machine_maintenance.request',
  /** Task_22: hand in a product idea (a venture through the stages of product development). */
  'venture.create',
  /** Task_22: market research proposes a product by itself (a venture of origin "agent"). */
  'venture.propose',
  /** Task_22: see ventures, their stage and their reports. */
  'venture.read',
  /** Task_22: decide on a submitted report (approve, reject, ask for a revision). Humans only. */
  'venture.decide',
] as const;

export type PermissionName = (typeof PERMISSIONS)[number];

export const PERMISSION_NAME_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

export function isPermissionName(value: string): value is PermissionName {
  return (PERMISSIONS as readonly string[]).includes(value);
}

/**
 * Permissions nobody holds: founding a company (`tenant.create`) is allowed
 * exactly while the company does not exist yet (see the authorizer of the server).
 */
export const BOOTSTRAP_PERMISSIONS = ['tenant.create'] as const;

/**
 * Permissions of the system itself (Task_07): assigning tasks by their rule and
 * moving them on after an expired deadline; passing an approval request one
 * level up after its deadline (Task_08); recording model calls (Task_09). Only the system (`kind: 'system'`)
 * runs them; no human or agent can hold them, so nobody can steer the
 * assignment past its rule.
 */
export const SYSTEM_PERMISSIONS = [
  'task.dispatch',
  'approval.dispatch',
  /** Recording a call to an AI model with its figures (Task_09, model layer). */
  'model_call.record',
  /** Giving placeholders to protected items of a conversation (Task_10). */
  'placeholder_map.extend',
  /** Reserving the upper bound of a model call against the budgets (Task_11). */
  'model_cost.reserve',
  /** Booking the cost of a model call and settling its reservation (Task_11). */
  'model_cost.book',
  /** Waking agents and running their runs: start, steps, end, takeover (Task_12). */
  'agent.dispatch',
  /** Storing the answer of the chat to a question (Task_13). */
  'chat.record',
  /**
   * Task_14: taking in a message from outside through the inbound interface
   * (in version 1 only the simulation feeds it). Nobody else holds it.
   */
  'message.receive',
  /**
   * Task_14: routing a message to a collective address: storing its
   * classification and creating the task by the rule of its type. The system
   * has no `task.create`; this permission creates only tasks of a category of
   * the collective address (or a general one for a human), with the same checks.
   */
  'message.dispatch',
  /** Task_14: recording an anomaly the system found and reporting it to a human. */
  'anomaly.report',
  /** Task_17: creating a simulation run and moving its clock step by step. */
  'simulation.dispatch',
  /**
   * Task_18: the rules that book (opening, invoices of Tasks 19/24, receipts,
   * payroll, fees, agent costs); no model and no person books directly.
   */
  'ledger.post',
  /** Task_19: the simulated suppliers (setup, daily use, deliveries, invoices, events). */
  'purchasing.post',
  /** Task_20: the simulated market (setup, customer requests, their settlement). */
  'market.post',
  /** Task_21: the simulated machines (setup, machine data, faults, repair, maintenance). */
  'production.post',
  /** Task_22: the system moves ventures on (setup, start of the project after the lead accepted). */
  'venture.post',
] as const;

/**
 * Permissions only a human may hold (Task_08): deciding for others and approving
 * a frame. The database refuses them for agents (trigger on actor_permissions).
 */
export const HUMAN_ONLY_PERMISSIONS = [
  'approval.decide',
  'standing_approval.create',
  /** Task_12: an agent never defines, stops or resumes agents. */
  'agent.configure',
  'agent.stop',
  'agent.resume',
  /** Task_17: the clock of the simulated world is steered by humans only. */
  'simulation.control',
  /** Task_18: correcting the books is a human decision. */
  'ledger.correct',
  /** Task_19: correcting the stock and clarifying a flagged invoice are human decisions. */
  'stock.correct',
  'supplier_invoice.resolve',
] as const;
