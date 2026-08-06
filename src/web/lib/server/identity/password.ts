import "server-only";
import argon2 from "argon2";

// Same hashing path for adult passwords and child PINs — only the input
// length/alphabet differs, and that's validated by the zod schemas before
// this is ever called.
export function hashCredential(plain: string): Promise<string> {
  return argon2.hash(plain, { type: argon2.argon2id });
}

export async function verifyCredential(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plain);
  } catch {
    // Malformed hash or verify-time error — treat as "does not match" rather
    // than surfacing a 500 for what is, from the caller's perspective, just
    // a failed login.
    return false;
  }
}
