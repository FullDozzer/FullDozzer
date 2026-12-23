import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { comments } from '../schema.js';
import {
  enforceRateLimit,
  MAX_COMMENT_LENGTH,
  getRequestKey,
  getPositiveId,
  getText,
  getUserId,
  hydrateComments,
  requireComment,
  requireInputObject,
  requirePost,
  requireUnblocked,
  createNotification,
  createMentionNotifications,
} from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  const postId = getPositiveId(input, 'postId', 'INVALID_POST_ID');
  const body = getText(input, 'body', MAX_COMMENT_LENGTH, 'COMMENT');
  const requestKey = getRequestKey(input);
  const post = await requirePost(postId);
  await requireUnblocked(userId, post.authorId);

  let parentId = null;
  if (input.parentId != null) {
    parentId = getPositiveId(input, 'parentId', 'INVALID_PARENT_ID');
    const parent = await requireComment(parentId);
    await requireUnblocked(userId, parent.authorId);
    if (parent.postId !== postId || parent.parentId !== null) {
      throw new EndpointError('Можно отвечать только на комментарий этой публикации.', { code: 'INVALID_PARENT' });
    }
  }

  const previous = await db.select().from(comments)
    .where(and(eq(comments.authorId, userId), eq(comments.requestKey, requestKey)))
    .get();
  if (previous) {
    if (previous.deletedAt) {
      throw new EndpointError('Комментарий уже удалён.', { code: 'COMMENT_DELETED' });
    }
    if (previous.postId !== postId || previous.parentId !== parentId || previous.body !== body) {
      throw new EndpointError('Ключ запроса уже использован для другого комментария.', { code: 'REQUEST_KEY_REUSED' });
    }
    return (await hydrateComments([previous], userId))[0];
  }

  await enforceRateLimit('comment', userId, 20);
  await db.run(
    `
    INSERT OR IGNORE INTO forum_comments (post_id, author_id, parent_id, body, request_key)
    SELECT :postId, :authorId, :parentId, :body, :requestKey
    WHERE EXISTS (
      SELECT 1 FROM forum_posts
      WHERE id = :postId AND deleted_at IS NULL
    )
    AND (
      :parentId IS NULL
      OR EXISTS (
        SELECT 1 FROM forum_comments
        WHERE id = :parentId
          AND post_id = :postId
          AND parent_id IS NULL
          AND deleted_at IS NULL
      )
    )`,
    {
      ':postId': postId,
      ':authorId': userId,
      ':parentId': parentId,
      ':body': body,
      ':requestKey': requestKey,
    },
  );

  const created = await db.select().from(comments)
    .where(and(eq(comments.authorId, userId), eq(comments.requestKey, requestKey)))
    .get();
  if (!created) {
    await requirePost(postId);
    if (parentId !== null) {
      await requireComment(parentId);
      throw new EndpointError('Можно отвечать только на комментарий этой публикации.', { code: 'INVALID_PARENT' });
    }
    throw new Error('Комментарий не найден после сохранения.');
  }

  if (created.deletedAt) {
    throw new EndpointError('Комментарий уже удалён.', { code: 'COMMENT_DELETED' });
  }
  if (created.postId !== postId || created.parentId !== parentId || created.body !== body) {
    throw new EndpointError('Ключ запроса уже использован для другого комментария.', { code: 'REQUEST_KEY_REUSED' });
  }

  if (parentId != null) {
    const parent = await requireComment(parentId);
    await createNotification({
      recipientId: parent.authorId,
      actorId: userId,
      type: 'comment_reply',
      sourceKey: `comment:${created.id}`,
      targetType: 'post',
      targetId: postId,
      title: 'Ответ на ваш комментарий',
      body: created.body,
    });
  } else {
    await createNotification({
      recipientId: post.authorId,
      actorId: userId,
      type: 'comment',
      sourceKey: `comment:${created.id}`,
      targetType: 'post',
      targetId: postId,
      title: 'Новый комментарий',
      body: created.body,
    });
  }
  await createMentionNotifications({
    text: created.body,
    actorId: userId,
    targetType: 'post',
    targetId: postId,
  });

  return (await hydrateComments([created], userId))[0];
}
