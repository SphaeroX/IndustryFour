import type { AgentActivityTileView } from '../agents/agent-runtime.ts';
import type { BankBalanceTileView } from '../ledger/views.ts';
import type { OrderBookTileView, SalesBookTileView } from '../market/views.ts';
import type { MachinesTileView, OeeTileView } from '../production/views.ts';
import type { StockTileView } from '../purchasing/views.ts';
import type { ComparisonView } from './comparison.ts';
import type { ScenarioMoney, ScenarioText } from './scenario.ts';
import type { SimulationClockState, SimulationHaltReason, SimulationTempo } from './sim-clock.ts';

/** A scenario a company can start from (Task_17, signup page). */
export interface SimulationScenarioView {
  code: string;
  name: ScenarioText;
  summary: ScenarioText;
  seed: string;
  startAt: string;
  capital: ScenarioMoney;
}

/** The simulation clock of the company as the control room shows it (Task_17). */
export type SimulationView =
  | { simulated: false }
  | {
      simulated: true;
      state: SimulationClockState;
      haltReason: SimulationHaltReason | null;
      tick: number;
      /** Simulation time (ISO, UTC). */
      simTime: string;
      /** "Tag k": calendar days since the start in the company's time zone. */
      day: number;
      timeZone: string;
      tempo: SimulationTempo;
      seed: string;
      runNumber: number;
      previousTenantId: string | null;
      scenario: { code: string; name: ScenarioText | null; capital: ScenarioMoney | null };
      /**
       * The active emergency stop of the whole company (when, on the company's
       * clock, and by whom); the clock waits for it. Null: none.
       */
      emergencyStop: { since: string; byName: string | null } | null;
      /** Real model costs of the run against the upper limit of this month (micro-USD). */
      cap: { limitMicros: number; spentMicros: number } | null;
      /**
       * Real model costs of the whole run (micro-USD): measured, estimated,
       * booked today on the company's clock, number of calls. Not play money.
       */
      costs: {
        measuredMicros: number;
        estimatedMicros: number;
        todayMicros: number;
        calls: number;
      };
      /**
       * Task_18: balance of the simulated bank (play money) for the tile
       * "Kontostand"; null before the account is opened or for a viewer without
       * `ledger.read`.
       */
      bank: BankBalanceTileView | null;
      /** Task_19: the tile "Lager"; null before the first step or without `stock.read`. */
      stock: StockTileView | null;
      /** Task_20: the tile "Auftragsbestand"; null before the first step or without `customer_request.read`. */
      orderBook: OrderBookTileView | null;
      /** Task_26: offers, orders and turnover of the tile "Auftragsbestand". */
      salesBook: SalesBookTileView | null;
      /** Task_21: the tiles "Maschinen" and "Gesamtanlageneffektivität"; null without visible machines. */
      machines: MachinesTileView | null;
      oee: OeeTileView | null;
      /** Task_28: the tile "Tätigkeit der Agenten" (agents of the company by status). */
      agents: AgentActivityTileView;
      /**
       * Task_28: the tile "Vergleichsfirma": this company, the rule firm and the
       * firm where nobody acts on the same day; null without comparison firms.
       */
      comparison: ComparisonView | null;
    };
