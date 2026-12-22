// What PATCH /api/v1/me writes for read receipts. Only what changes: switching
// them on (from off) records when, so the chat server keeps hiding reads from
// while they were off; the one-time note is marked seen once. Pure, no database.
export function readReceiptsUpdate(current, { readReceipts, readReceiptsNoteSeen }, now = new Date()) {
  const update = {};
  if (typeof readReceipts === 'boolean' && readReceipts !== current.readReceipts) {
    update.readReceipts = readReceipts;
    if (readReceipts) update.readReceiptsOnAt = now;
  }
  if (readReceiptsNoteSeen === true && !current.readReceiptsNoteSeenAt) update.readReceiptsNoteSeenAt = now;
  return update;
}
