import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { publicProfiles, roleAssignments } from '../schema.js';
import { getPositiveId, getRole, getUserId, requireInputObject, requireRole, writeAudit } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  await requireRole(actorId, ['owner', 'admin']);
  const targetId = getPositiveId(input, 'userId');
  const role = typeof input.role === 'string' ? input.role : '';
  const targetProfile = await db.select().from(publicProfiles)
    .where(eq(publicProfiles.userId, targetId)).get();
  if (!targetProfile) {
    throw new EndpointError('Пользователь не найден.', { code: 'USER_NOT_FOUND' });
  }

  if (targetId === actorId) {
    throw new EndpointError('Нельзя назначать роль самому себе.', { code: 'SELF_ROLE_CHANGE' });
  }
  if (!['member', 'moderator', 'admin'].includes(role)) {
    throw new EndpointError('Недопустимая роль.', { code: 'INVALID_ROLE' });
  }

  const actorRole = await getRole(actorId);
  const targetRole = await getRole(targetId);
  if (targetRole === 'owner') {
    throw new EndpointError('Роль владельца нельзя изменять.', { code: 'OWNER_PROTECTED' });
  }
  if (actorRole === 'admin' && (targetRole === 'admin' || role === 'admin')) {
    throw new EndpointError('Назначать и изменять роль администратора может только владелец.', { code: 'ROLE_LIMITED' });
  }

  await db.run(
    `INSERT INTO forum_role_assignments (user_id, role)
     VALUES (:targetId, :role)
     ON CONFLICT(user_id) DO UPDATE SET role = excluded.role, updated_at = unixepoch()`,
    { ':targetId': targetId, ':role': role },
  );
  await writeAudit(actorId, targetId, 'user', 'assign_role', input.reason || null, targetRole, role);
  return { userId: targetId, role };
}
