import { db } from 'sdk';
import { createNotification, getPositiveId, getUserId, requireInputObject, requirePost, requireUnblocked } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  const postId = getPositiveId(input, 'postId', 'INVALID_POST_ID');
  const post = await requirePost(postId);
  await requireUnblocked(userId, post.authorId);

  await db.run(
    `INSERT OR IGNORE INTO forum_reactions (post_id, user_id)
     SELECT :postId, :userId
     WHERE EXISTS (SELECT 1 FROM forum_posts WHERE id = :postId AND deleted_at IS NULL)`,
    { ':postId': postId, ':userId': userId },
  );
  await requirePost(postId);
  await createNotification({
    recipientId: post.authorId,
    actorId: userId,
    type: 'post_reaction',
    sourceKey: `reaction:${postId}:${userId}`,
    targetType: 'post',
    targetId: postId,
    title: 'Новая реакция на публикацию',
  });
  return { reacted: true };
}
