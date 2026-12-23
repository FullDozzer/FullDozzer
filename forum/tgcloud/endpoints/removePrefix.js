import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { prefixes, publicProfiles, userPrefixes } from '../schema.js';
import {
  getPositiveId,
  getRole,
  getUserId,
  requireInputObject,
  requireRole,
  writeAudit,
} from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  await requireRole(actorId, ['owner', 'admin', 'moderator']);
  const targetId = getPositiveId(input, 'userId');
  const prefixId = getPositiveId(input, 'prefixId');
  const actorRole = await getRole(actorId);
  const targetRole = await getRole(targetId);
  const targetProfile = await db.select().from(publicProfiles)
    .where(eq(publicProfiles.userId, targetId)).get();
  if (targetId === actorId) {
    throw new EndpointError('Нельзя изменять свои префиксы через панель.', { code: 'SELF_PREFIX_CHANGE' });
  }
  if (!targetProfile) {
    throw new EndpointError('Пользователь не найден.', { code: 'USER_NOT_FOUND' });
  }
  if (targetRole === 'owner'
    || actorRole === 'admin' && targetRole === 'admin'
    || actorRole === 'moderator' && targetRole !== 'member') {
    throw new EndpointError('Недостаточно полномочий для изменения префикса этой роли.', { code: 'PREFIX_LIMITED' });
  }
  const prefix = await db.select().from(prefixes).where(eq(prefixes.id, prefixId)).get();
  if (!prefix) throw new EndpointError('Префикс не найден.', { code: 'PREFIX_NOT_FOUND' });
  const assignment = await db.select().from(userPrefixes).where(
    and(eq(userPrefixes.userId, targetId), eq(userPrefixes.prefixId, prefixId)),
  ).get();
  if (!assignment) {
    throw new EndpointError('У пользователя нет этого префикса.', { code: 'PREFIX_NOT_ASSIGNED' });
  }
  await db.delete(userPrefixes).where(eq(userPrefixes.id, assignment.id)).run();
  await writeAudit(actorId, targetId, 'user', 'remove_prefix', input.reason || null, prefix.name, null);
  return { userId: targetId, prefixId };
}
