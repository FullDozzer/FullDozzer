import { db, EndpointError } from 'sdk';
import { and, eq, isNull } from 'sdk/db';
import { comments } from '../schema.js';
import { getPositiveId, getUserId, requireInputObject, requirePost } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  const commentId = getPositiveId(input, 'commentId', 'INVALID_COMMENT_ID');
  const comment = await db.select().from(comments)
    .where(eq(comments.id, commentId))
    .get();
  if (!comment) {
    throw new EndpointError('Комментарий не найден.', { code: 'COMMENT_NOT_FOUND' });
  }

  if (comment.authorId !== userId) {
    throw new EndpointError('Можно удалить только собственный комментарий.', { code: 'NOT_OWNER' });
  }

  if (comment.deletedAt) return { deleted: true };
  await requirePost(comment.postId);
  await db.update(comments)
    .set({ body: '', deletedAt: new Date() })
    .where(and(eq(comments.id, commentId), eq(comments.authorId, userId), isNull(comments.deletedAt)))
    .run();
  return { deleted: true };
}
