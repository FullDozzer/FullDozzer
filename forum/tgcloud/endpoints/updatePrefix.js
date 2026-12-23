import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { prefixes } from '../schema.js';
import {
  getPositiveId,
  getUserId,
  requireInputObject,
  requireRole,
  writeAudit,
} from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  await requireRole(actorId, ['owner', 'admin']);
  const prefixId = getPositiveId(input, 'prefixId');
  const current = await db.select().from(prefixes).where(eq(prefixes.id, prefixId)).get();
  if (!current) throw new EndpointError('Префикс не найден.', { code: 'PREFIX_NOT_FOUND' });

  const name = typeof input.name === 'string' ? input.name.trim().toUpperCase() : '';
  const color = typeof input.color === 'string' ? input.color.trim() : '';
  const icon = input.icon == null ? null : typeof input.icon === 'string' ? input.icon.trim() : '';
  const sortOrder = input.sortOrder;
  if (name.length < 2 || name.length > 24) {
    throw new EndpointError('Название префикса должно содержать от 2 до 24 символов.', { code: 'INVALID_PREFIX' });
  }
  if (!/^#[0-9a-f]{6}$/i.test(color)) {
    throw new EndpointError('Укажите корректный HEX-цвет.', { code: 'INVALID_COLOR' });
  }
  if (icon !== null && icon.length > 12) {
    throw new EndpointError('Иконка префикса не должна быть длиннее 12 символов.', { code: 'INVALID_PREFIX_ICON' });
  }
  if (!Number.isSafeInteger(sortOrder) || sortOrder < 0 || sortOrder > 9999) {
    throw new EndpointError('Порядок префикса должен быть от 0 до 9999.', { code: 'INVALID_PREFIX_ORDER' });
  }
  if (typeof input.active !== 'boolean') {
    throw new EndpointError('Укажите, активен ли префикс.', { code: 'INVALID_PREFIX_STATUS' });
  }

  const duplicate = await db.select().from(prefixes).where(eq(prefixes.name, name)).get();
  if (duplicate && duplicate.id !== prefixId) {
    throw new EndpointError('Префикс уже существует.', { code: 'PREFIX_EXISTS' });
  }

  await db.update(prefixes).set({
    name,
    color,
    icon: icon || null,
    sortOrder,
    active: input.active ? 1 : 0,
  }).where(eq(prefixes.id, prefixId)).run();
  await writeAudit(
    actorId,
    prefixId,
    'prefix',
    'update_prefix',
    typeof input.reason === 'string' ? input.reason.trim() || null : null,
    current.name,
    name,
  );

  return { id: prefixId, name, color, icon: icon || null, sortOrder, active: input.active };
}
