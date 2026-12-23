import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { blocks, follows, publicProfiles } from '../schema.js';
import { createNotification, enforceRateLimit, getPositiveId, getUserId, requireInputObject } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const followerId = await getUserId(ctx);
  const followeeId = getPositiveId(input, 'userId');
  if (followerId === followeeId) throw new EndpointError('Нельзя подписаться на себя.', { code: 'SELF_FOLLOW' });

  await enforceRateLimit('follow', followerId, 30);
  const blocked = await db.select().from(blocks).where(
    and(eq(blocks.blockerId, followeeId), eq(blocks.blockedId, followerId)),
  ).get();
  const reverseBlocked = await db.select().from(blocks).where(
    and(eq(blocks.blockerId, followerId), eq(blocks.blockedId, followeeId)),
  ).get();
  if (blocked || reverseBlocked) throw new EndpointError('Подписка недоступна из-за блокировки.', { code: 'BLOCKED' });

  const profile = await db.select().from(publicProfiles).where(eq(publicProfiles.userId, followeeId)).get();
  if (!profile) throw new EndpointError('Пользователь не найден.', { code: 'USER_NOT_FOUND' });
  const status = profile.followMode === 'open' ? 'following' : 'pending';
  if (profile.followMode === 'closed') throw new EndpointError('Профиль принимает только закрытые подписки.', { code: 'FOLLOW_CLOSED' });

  await db.run(
    `INSERT INTO forum_follows (follower_id, followee_id, status)
     VALUES (:followerId, :followeeId, :status)
     ON CONFLICT(follower_id, followee_id) DO UPDATE SET status = excluded.status, updated_at = unixepoch()`,
    { ':followerId': followerId, ':followeeId': followeeId, ':status': status },
  );
  await createNotification({
    recipientId: followeeId,
    actorId: followerId,
    type: status === 'pending' ? 'follow_request' : 'new_follow',
    sourceKey: `follow:${followerId}:${followeeId}`,
    targetType: 'profile',
    targetId: followerId,
    title: status === 'pending' ? 'Новый запрос на подписку' : 'Новая подписка',
  });
  return { status };
}
