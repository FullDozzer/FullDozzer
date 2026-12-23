import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { follows } from '../schema.js';
import { getPositiveId, getUserId, requireInputObject } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const followeeId = await getUserId(ctx);
  const followerId = getPositiveId(input, 'userId');
  const relation = await db.select().from(follows).where(
    and(eq(follows.followerId, followerId), eq(follows.followeeId, followeeId), eq(follows.status, 'pending')),
  ).get();
  if (!relation) throw new EndpointError('Запрос не найден.', { code: 'FOLLOW_REQUEST_NOT_FOUND' });
  await db.delete(follows).where(eq(follows.id, relation.id)).run();
  return { status: 'none' };
}
