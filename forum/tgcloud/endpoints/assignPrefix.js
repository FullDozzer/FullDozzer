import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { prefixes, userPrefixes } from '../schema.js';
import { getPositiveId, getRole, getUserId, requireInputObject, requireRole, writeAudit } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  await requireRole(actorId, ['owner', 'admin', 'moderator']);
  const targetId = getPositiveId(input, 'userId');
  const prefixId = getPositiveId(input, 'prefixId');
  const actorRole = await getRole(actorId);
  const targetRole = await getRole(targetId);

  if (targetId === actorId) {
    throw new EndpointError('Нельзя назначать префикс самому себе.', { code: 'SELF_PREFIX_CHANGE' });
  }
  if (actorRole === 'moderator' && ['owner', 'admin'].includes(targetRole)) {
    throw new EndpointError('Модератор не может управлять префиксом этой роли.', { code: 'PREFIX_LIMITED' });
  }
  const prefix = await db.select().from(prefixes).where(eq(prefixes.id, prefixId)).get();
  if (!prefix || !prefix.active) throw new EndpointError('Префикс недоступен.', { code: 'PREFIX_NOT_FOUND' });

  await db.run(
    `INSERT OR IGNORE INTO forum_user_prefixes (user_id, prefix_id, granted_by)
     VALUES (:userId, :prefixId, :actorId)`,
    { ':userId': targetId, ':prefixId': prefixId, ':actorId': actorId },
  );
  await writeAudit(actorId, targetId, 'user', 'assign_prefix', input.reason || null, null, prefix.name);
  return { userId: targetId, prefixId, name: prefix.name };
}
