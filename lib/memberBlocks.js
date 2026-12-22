// Who has blocked whom, of two members. Both may have blocked the other, so
// it looks at both rows: `byMe` is your own block (what Unblock is for), `any`
// that neither can message the other. Nobody's told that they've been blocked.
// Blocks are only read here: they're changed by the chat server
// (lib/chatBlocks.js), which keeps them in mind for every open connection.
export async function blocksBetween(prisma, me, other) {
  const rows = await prisma.userBlock.findMany({
    where: {
      OR: [
        { blockerId: me, blockedId: other },
        { blockerId: other, blockedId: me }
      ]
    },
    select: { blockerId: true }
  });
  return { byMe: rows.some((row) => row.blockerId === me), any: rows.length > 0 };
}

export const NO_BLOCKS = { byMe: false, any: false };
