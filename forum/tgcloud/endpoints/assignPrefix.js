import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { prefixes, publicProfiles, userPrefixes } from '../schema.js';
import { getPositiveId, getRole, getUserId, requireInputObject, requireRole, writeAudit } from '../lib/forum.js';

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
  const expiresInDays = input.expiresInDays == null ? 0 : input.expiresInDays;

  if (targetId === actorId) {
    throw new EndpointError('Нельзя назначать префикс самому себе.', { code: 'SELF_PREFIX_CHANGE' });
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
  if (!prefix || !prefix.active) throw new EndpointError('Префикс недоступен.', { code: 'PREFIX_NOT_FOUND' });
  if (![0, 7, 30, 90, 365].includes(expiresInDays)) {
    throw new EndpointError('Срок префикса должен быть: без срока, 7, 30, 90 или 365 дней.', { code: 'INVALID_PREFIX_EXPIRY' });
  }

  const previous = await db.select().from(userPrefixes).where(
    and(eq(userPrefixes.userId, targetId), eq(userPrefixes.prefixId, prefixId)),
  ).get();
  const expiresAt = expiresInDays
    ? Math.floor(Date.now() / 1000) + expiresInDays * 24 * 60 * 60
    : null;
  await db.run(
    `INSERT INTO forum_user_prefixes (user_id, prefix_id, granted_by, expires_at)
     VALUES (:userId, :prefixId, :actorId, :expiresAt)
     ON CONFLICT(user_id, prefix_id) DO UPDATE SET
       granted_by = excluded.granted_by,
       expires_at = excluded.expires_at,
       created_at = unixepoch()`,
    {
      ':userId': targetId,
      ':prefixId': prefixId,
      ':actorId': actorId,
      ':expiresAt': expiresAt,
    },
  );
  await writeAudit(
    actorId,
    targetId,
    'user',
    'assign_prefix',
    typeof input.reason === 'string' ? input.reason.trim() || null : null,
    previous ? prefix.name : null,
    prefix.name,
  );
  return { userId: targetId, prefixId, name: prefix.name, expiresAt };
}
