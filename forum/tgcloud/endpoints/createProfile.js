import { db, EndpointError } from 'sdk';
import { profiles } from '../schema.js';

export default async function (input, ctx) {
  const user = ctx.initData.user;
  const displayName = String(input.displayName ?? '').trim().slice(0, 60);
  const role = input.role === 'student' ? 'student' : 'guest';
  const groupName = role === 'student'
    ? String(input.groupName ?? '').trim().slice(0, 40)
    : null;

  if (!displayName) {
    throw new EndpointError('Укажите имя для профиля.', { code: 'NAME_REQUIRED' });
  }
  if (role === 'student' && !groupName) {
    throw new EndpointError('Выберите группу или зарегистрируйтесь как гость.', { code: 'GROUP_REQUIRED' });
  }

  await db.insert(profiles).values({
    telegramId: user.id,
    username: user.username ?? null,
    displayName,
    role,
    groupName,
    photoUrl: user.photo_url ?? null,
  }).onConflictDoUpdate({
    target: profiles.telegramId,
    set: { displayName, role, groupName, username: user.username ?? null, photoUrl: user.photo_url ?? null },
  }).run();

  return await db.select().from(profiles).where((await import('sdk/db')).eq(profiles.telegramId, user.id)).get();
}
