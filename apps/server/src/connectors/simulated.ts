import { simulatedBank } from '../bank/actions/simulated-bank.ts';
import {
  simulatedMessaging,
  simulatedSuppliers,
} from '../purchasing/actions/simulated-suppliers.ts';

/** The simulated outside world a server runs with (Tasks 18 and 19). */
export const SIMULATED_CONNECTORS = {
  bank: simulatedBank,
  suppliers: simulatedSuppliers,
  messaging: simulatedMessaging,
};
