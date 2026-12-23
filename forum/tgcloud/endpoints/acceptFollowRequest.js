import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { follows } from '../schema.js';
import { getPositiveId, getUserId, requireInputObject } from '../lib/forum.js';
import { createNotification } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const followeeId = await getUserId(ctx);
  const followerId = getPositiveId(input, 'userId');
  const relation = await db.select().from(follows).where(
    and(eq(follows.followerId, followerId), eq(follows.followeeId, followeeId), eq(follows.status, 'pending')),
  ).get();
  if (!relation) throw new EndpointError('Запрос не найден.', { code: 'FOLLOW_REQUEST_NOT_FOUND' });
  await db.update(follows).set({ status: 'following', updatedAt: new Date() }).where(eq(follows.id, relation.id)).run();
  await createNotification({
    recipientId: followerId,
    actorId: followeeId,
    type: 'follow_request_accepted',
    sourceKey: `follow-accepted:${followeeId}:${followerId}`,
    targetType: 'profile',
    targetId: followeeId,
    title: 'Запрос на подписку принят',
  });
  return { status: 'following' };
}
