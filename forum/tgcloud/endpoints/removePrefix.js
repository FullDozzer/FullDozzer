import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { prefixes, userPrefixes } from '../schema.js';
import { getPositiveId, getUserId, requireInputObject, requireRole, writeAudit } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  await requireRole(actorId, ['owner', 'admin', 'moderator']);
  const targetId = getPositiveId(input, 'userId');
  const prefixId = getPositiveId(input, 'prefixId');
  const prefix = await db.select().from(prefixes).where(eq(prefixes.id, prefixId)).get();
  if (!prefix) throw new EndpointError('Префикс не найден.', { code: 'PREFIX_NOT_FOUND' });
  await db.delete(userPrefixes).where(and(eq(userPrefixes.userId, targetId), eq(userPrefixes.prefixId, prefixId))).run();
  await writeAudit(actorId, targetId, 'user', 'remove_prefix', input.reason || null, prefix.name, null);
  return { userId: targetId, prefixId };
}
