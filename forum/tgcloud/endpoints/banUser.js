import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { roleAssignments, userSanctions, users } from '../schema.js';
import { getPositiveId, getRole, getUserId, requireInputObject, requireRole, writeAudit } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  await requireRole(actorId, ['owner', 'admin', 'moderator']);
  const targetId = getPositiveId(input, 'userId');
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (!reason) throw new EndpointError('Укажите причину блокировки.', { code: 'SANCTION_REASON_REQUIRED' });
  if (targetId === actorId) throw new EndpointError('Нельзя заблокировать себя.', { code: 'SELF_BAN' });

  const actorRole = await getRole(actorId);
  const targetRole = await getRole(targetId);
  if (targetRole === 'owner') throw new EndpointError('Владельца нельзя заблокировать.', { code: 'OWNER_PROTECTED' });
  if (actorRole === 'moderator' && ['admin', 'owner'].includes(targetRole)) {
    throw new EndpointError('Модератор не может заблокировать эту роль.', { code: 'SANCTION_LIMITED' });
  }

  await db.update(users).set({ state: 'blocked' }).where(eq(users.id, targetId)).run();
  await db.run(
    `INSERT INTO forum_user_sanctions (user_id, type, reason, created_by)
     VALUES (:userId, 'block', :reason, :actorId)`,
    { ':userId': targetId, ':reason': reason, ':actorId': actorId },
  );
  await writeAudit(actorId, targetId, 'user', 'ban_user', reason, 'active', 'blocked');
  return { userId: targetId, blocked: true };
}
