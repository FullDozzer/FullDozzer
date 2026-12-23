import { db, EndpointError } from 'sdk';
import { and, eq, isNull } from 'sdk/db';
import { bookmarks, comments, posts, reactions } from '../schema.js';
import { getPositiveId, getUserId, requireInputObject } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  const postId = getPositiveId(input, 'postId', 'INVALID_POST_ID');
  const post = await db.select().from(posts)
    .where(eq(posts.id, postId))
    .get();
  if (!post) {
    throw new EndpointError('Публикация не найдена.', { code: 'POST_NOT_FOUND' });
  }

  if (post.authorId !== userId) {
    throw new EndpointError('Можно удалить только свою публикацию.', { code: 'NOT_OWNER' });
  }

  if (!post.deletedAt) {
    await db.update(posts)
      .set({ body: '', section: null, mediaType: 'none', mediaUrl: null, deletedAt: new Date() })
      .where(and(eq(posts.id, postId), eq(posts.authorId, userId), isNull(posts.deletedAt)))
      .run();
  }
  await db.update(comments)
    .set({ body: '', deletedAt: new Date() })
    .where(and(eq(comments.postId, postId), isNull(comments.deletedAt)))
    .run();
  await db.delete(reactions).where(eq(reactions.postId, postId)).run();
  await db.delete(bookmarks).where(eq(bookmarks.postId, postId)).run();
  return { deleted: true };
}
