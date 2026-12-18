import { simulatedBank } from '../bank/actions/simulated-bank.ts';
import { simulatedMarket } from '../market/simulated-market.ts';
import {
  simulatedMessaging,
  simulatedSuppliers,
} from '../purchasing/actions/simulated-suppliers.ts';

/** The simulated outside world a server runs with (Tasks 18 to 20). */
export const SIMULATED_CONNECTORS = {
  bank: simulatedBank,
  suppliers: simulatedSuppliers,
  messaging: simulatedMessaging,
  market: simulatedMarket,
};
