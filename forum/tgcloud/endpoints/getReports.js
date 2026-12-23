import { db } from 'sdk';
import { desc, eq } from 'sdk/db';
import { reports } from '../schema.js';
import { getUserId, requireInputObject, requireRole } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  await requireRole(actorId, ['owner', 'admin', 'moderator']);
  const status = typeof input.status === 'string' ? input.status : 'all';
  const limit = Number.isSafeInteger(input.limit) ? Math.min(50, Math.max(1, input.limit)) : 30;
  let query = db.select().from(reports).orderBy(desc(reports.createdAt)).limit(limit);
  if (status !== 'all') {
    query = db.select().from(reports).where(eq(reports.status, status)).orderBy(desc(reports.createdAt)).limit(limit);
  }
  const rows = await query.all();
  return rows;
}
