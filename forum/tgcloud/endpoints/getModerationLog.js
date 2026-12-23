import { db } from 'sdk';
import { desc } from 'sdk/db';
import { moderationLog } from '../schema.js';
import { getUserId, requireInputObject, requireRole } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  await requireRole(actorId, ['owner', 'admin']);
  const limit = Number.isSafeInteger(input.limit) ? Math.min(100, Math.max(1, input.limit)) : 50;
  return await db.select().from(moderationLog).orderBy(desc(moderationLog.createdAt)).limit(limit).all();
}
