import { hash, verify } from '@node-rs/argon2';

// Argon2id with the library defaults (19 MiB memory, 2 iterations, 1 lane),
// which match the OWASP recommendation. Parameters are stored in the hash
// string, so they can be raised later without breaking existing hashes.

export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/**
 * Spends the same time as a real check, used when the address is unknown, so the
 * response time does not reveal whether an account exists.
 */
export async function verifyAgainstDummy(password: string): Promise<false> {
  dummyHash ??= hash('dummy password for unknown accounts');
  await verifyPassword(await dummyHash, password);
  return false;
}
