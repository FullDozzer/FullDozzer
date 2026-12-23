import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { prefixes } from '../schema.js';
import { getUserId, requireInputObject, requireRole, writeAudit } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  await requireRole(actorId, ['owner', 'admin']);
  const name = typeof input.name === 'string' ? input.name.trim().toUpperCase() : '';
  const color = typeof input.color === 'string' ? input.color.trim() : '#5d7cf2';
  const icon = typeof input.icon === 'string' ? input.icon.trim() : null;
  const sortOrder = Number.isSafeInteger(input.sortOrder) ? input.sortOrder : 0;
  if (name.length < 2 || name.length > 24) {
    throw new EndpointError('Название префикса должно содержать от 2 до 24 символов.', { code: 'INVALID_PREFIX' });
  }
  if (!/^#[0-9a-f]{6}$/i.test(color)) {
    throw new EndpointError('Укажите корректный HEX-цвет.', { code: 'INVALID_COLOR' });
  }

  const existing = await db.select().from(prefixes).where(eq(prefixes.name, name)).get();
  if (existing) throw new EndpointError('Префикс уже существует.', { code: 'PREFIX_EXISTS' });

  const result = await db.run(
    `INSERT INTO forum_prefixes (name, color, icon, sort_order, active)
     VALUES (:name, :color, :icon, :sortOrder, 1)`,
    { ':name': name, ':color': color, ':icon': icon, ':sortOrder': sortOrder },
  );
  const prefixId = result.lastInsertRowid;
  await writeAudit(actorId, prefixId, 'prefix', 'create_prefix', input.reason || null, null, name);
  return { id: prefixId, name, color, icon, sortOrder, active: true };
}
