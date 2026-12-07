import crypto from "crypto";

// ---------------------------------------------------------------------------
// Password hashing — scrypt (Node built-in) + per-password salt.
// Stored format: scrypt$<saltHex>$<hashHex>
// Legacy format (old rows): scrypt:<saltHex>:<hashHex> — verified transparently.
// Raw passwords are never stored or logged.
// ---------------------------------------------------------------------------

const SCRYPT_KEYLEN = 64;
const SALT_BYTES = 16;

export const PASSWORD_HASH_PREFIX = "scrypt";

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(SALT_BYTES).toString("hex");
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString("hex");
  return `${PASSWORD_HASH_PREFIX}$${salt}$${derived}`;
}

function parseStoredHash(storedHash: string): { salt: string; keyHex: string } | null {
  if (!storedHash) return null;
  // New format: scrypt$salt$hash
  if (storedHash.startsWith(`${PASSWORD_HASH_PREFIX}$`)) {
    const parts = storedHash.split("$");
    if (parts.length !== 3 || parts[0] !== PASSWORD_HASH_PREFIX) return null;
    return { salt: parts[1], keyHex: parts[2] };
  }
  // Legacy format: scrypt:salt:hash
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== PASSWORD_HASH_PREFIX) return null;
  return { salt: parts[1], keyHex: parts[2] };
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parsed = parseStoredHash(storedHash);
  if (!parsed) return false;
  const stored = Buffer.from(parsed.keyHex, "hex");
  if (stored.length !== SCRYPT_KEYLEN) return false;
  const derived = crypto.scryptSync(password, parsed.salt, SCRYPT_KEYLEN);
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export function needsRehash(storedHash: string): boolean {
  return !storedHash.startsWith(`${PASSWORD_HASH_PREFIX}$`);
}

// Constant-cost dummy verification: keeps login timing indistinguishable when
// the e-mail does not exist (brute-force / user-enumeration hardening).
const DUMMY_HASH = hashPassword(crypto.randomBytes(16).toString("hex"));

export function fakeVerifyPassword(password: string): false {
  try {
    verifyPassword(password, DUMMY_HASH);
  } catch {
    /* ignore */
  }
  return false;
}
