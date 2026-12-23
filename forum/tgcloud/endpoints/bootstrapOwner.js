import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { roleAssignments } from '../schema.js';
import { getUserId, requireInputObject, writeAudit } from '../lib/forum.js';

const OWNER_TELEGRAM_ID = 8863049244;

export default async function (input, ctx) {
  requireInputObject(input);
  const telegramId = ctx?.initData?.user?.id;
  if (!Number.isSafeInteger(telegramId) || telegramId !== OWNER_TELEGRAM_ID) {
    throw new EndpointError('Bootstrap доступен только владельцу проекта.', { code: 'NOT_OWNER_BOOTSTRAP' });
  }

  const ownerId = await getUserId(ctx);
  const existingOwner = await db.select().from(roleAssignments)
    .where(eq(roleAssignments.role, 'owner'))
    .get();
  if (existingOwner) {
    if (existingOwner.userId === ownerId) return { ownerId, role: 'owner', alreadyAssigned: true };
    throw new EndpointError('Владелец проекта уже назначен.', { code: 'OWNER_ALREADY_SET' });
  }

  await db.run(
    `INSERT INTO forum_role_assignments (user_id, role)
     VALUES (:ownerId, 'owner')
     ON CONFLICT(user_id) DO UPDATE SET role = excluded.role, updated_at = unixepoch()`,
    { ':ownerId': ownerId },
  );
  await writeAudit(ownerId, ownerId, 'user', 'bootstrap_owner', 'Первоначальное назначение владельца.', null, 'owner');
  return { ownerId, role: 'owner', alreadyAssigned: false };
}
