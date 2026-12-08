/** Returns the same connection URL pointing at another database. */
export function withDatabaseName(connectionUrl: string, databaseName: string): string {
  const url = new URL(connectionUrl);
  url.pathname = `/${databaseName}`;
  return url.toString();
}

export function databaseNameOf(connectionUrl: string): string {
  return decodeURIComponent(new URL(connectionUrl).pathname.replace(/^\//, ''));
}

export function userOf(connectionUrl: string): string {
  return decodeURIComponent(new URL(connectionUrl).username);
}

export function passwordOf(connectionUrl: string): string {
  return decodeURIComponent(new URL(connectionUrl).password);
}
