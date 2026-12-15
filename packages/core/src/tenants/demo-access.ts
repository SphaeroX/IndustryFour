/**
 * Nacharbeit Demo-Firma: what the login page may know of the demo company
 * (`GET /api/demo-access`, only while the demo is on and built). The password
 * is null in production: there it is never shown.
 */
export interface DemoAccessView {
  accounts: DemoAccountView[];
  password: string | null;
}

export interface DemoAccountView {
  email: string;
  /** Role of the account in the demo company, e.g. "Geschäftsführung". */
  label: string;
}
