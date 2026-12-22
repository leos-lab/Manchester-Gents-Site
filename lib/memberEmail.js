import prisma from './prisma';

// The member with this email address, whatever its capitals (addresses saved
// before they were lower-cased may have some), or null: { id, email }.
// Compared again here because a case-insensitive match in Postgres is a
// pattern, where the "_" in an address stands for any character.
export async function findMemberByEmail(email) {
  const wanted = email.toLowerCase();
  const rows = await prisma.user.findMany({ where: { email: { equals: wanted, mode: 'insensitive' } }, select: { id: true, email: true } });
  return rows.find((row) => row.email.toLowerCase() === wanted) || null;
}
