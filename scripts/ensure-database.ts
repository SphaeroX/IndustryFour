export interface DatabaseTools {
  /** Runs `docker compose <args>` and resolves with its exit code. */
  compose: (args: string[]) => Promise<number>;
  /** Whether the database port accepts connections from the host. */
  canConnect: () => Promise<boolean>;
}

/**
 * Starts the database container and makes sure the host can reach it. The health check
 * runs inside the container, so Compose also reports a container as healthy whose port is
 * not published on the host (e.g. after another checkout's container held the port).
 * Recreating it restores the port; the data lives in the volume and stays.
 */
export async function ensureDatabase({ compose, canConnect }: DatabaseTools): Promise<void> {
  await up(compose);
  if (await canConnect()) return;
  await up(compose, ['--force-recreate']);
  if (await canConnect()) return;
  throw new Error('The database container is healthy, but its port does not answer on the host.');
}

async function up(compose: DatabaseTools['compose'], extra: string[] = []): Promise<void> {
  const code = await compose(['up', '-d', '--wait', ...extra, 'db']);
  if (code !== 0) {
    throw new Error(
      `docker compose up failed (exit code ${code}). Is another container using the port? See: docker ps`,
    );
  }
}
