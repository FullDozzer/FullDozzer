import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { profiles, posts } from '../schema.js';

export default async function (input, ctx) {
  const userId = ctx.initData.user.id;
  const profile = await db.select().from(profiles)
    .where(eq(profiles.telegramId, userId))
    .get();

  if (!profile) throw new EndpointError('Сначала создайте профиль.', { code: 'PROFILE_REQUIRED' });

  const body = String(input.body ?? '').trim().slice(0, 5000);
  if (!body) throw new EndpointError('Текст публикации не может быть пустым.', { code: 'EMPTY_POST' });

  const result = await db.insert(posts).values({
    authorId: userId,
    body,
    mediaType: 'none',
  }).returning().run();

  return result.rows[0] ?? null;
}
