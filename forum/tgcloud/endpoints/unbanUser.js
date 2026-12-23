import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { userSanctions, users } from '../schema.js';
import { getPositiveId, getUserId, requireInputObject, requireRole, writeAudit } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  await requireRole(actorId, ['owner', 'admin', 'moderator']);
  const targetId = getPositiveId(input, 'userId');
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (!reason) throw new EndpointError('Укажите причину разблокировки.', { code: 'SANCTION_REASON_REQUIRED' });

  const account = await db.select().from(users).where(eq(users.id, targetId)).get();
  if (!account) throw new EndpointError('Пользователь не найден.', { code: 'USER_NOT_FOUND' });
  await db.update(users).set({ state: 'active' }).where(eq(users.id, targetId)).run();
  await db.run(
    `INSERT INTO forum_user_sanctions (user_id, type, reason, created_by)
     VALUES (:userId, 'unblock', :reason, :actorId)`,
    { ':userId': targetId, ':reason': reason, ':actorId': actorId },
  );
  await writeAudit(actorId, targetId, 'user', 'unban_user', reason, account.state, 'active');
  return { userId: targetId, blocked: false };
}
