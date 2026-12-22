import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 12;

export async function hashPassword(plain) {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

export async function verifyPassword(plain, hash) {
  if (!plain || !hash) {
    return false;
  }
  return bcrypt.compare(plain, hash);
}

// For sign-in: always runs one bcrypt compare, against a fixed hash when the
// account doesn't exist, so a wrong handle and a wrong password take as long.
const DUMMY_HASH = '$2a$12$nBF4SAZ/N.D9GuI/HekE2uituzBQ8cdieTCoFqoAgCmMzJLCnH2by';
export async function verifyPasswordOrDummy(plain, hash) {
  const ok = await bcrypt.compare(String(plain || ''), hash || DUMMY_HASH).catch(() => false);
  return Boolean(hash) && ok;
}
