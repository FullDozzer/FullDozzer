import { db, EndpointError } from 'sdk';
import { and, eq, isNull } from 'sdk/db';
import { posts } from '../schema.js';
import {
  getPositiveId,
  getText,
  getUserId,
  hydratePosts,
  MAX_POST_LENGTH,
  requireInputObject,
  requirePost,
} from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  const postId = getPositiveId(input, 'postId', 'INVALID_POST_ID');
  const body = getText(input, 'body', MAX_POST_LENGTH, 'POST');
  const section = input.section == null ? null : input.section;

  if (section !== null && typeof section !== 'string') {
    throw new EndpointError('Название раздела должно быть текстом.', { code: 'INVALID_SECTION' });
  }
  const normalizedSection = section?.trim() || null;
  if (normalizedSection?.length > 40) {
    throw new EndpointError('Название раздела не должно быть длиннее 40 символов.', { code: 'SECTION_TOO_LONG' });
  }

  const existing = await requirePost(postId);
  if (existing.authorId !== userId) {
    throw new EndpointError('Можно редактировать только свою публикацию.', { code: 'NOT_OWNER' });
  }

  await db.update(posts)
    .set({ body, section: normalizedSection })
    .where(and(eq(posts.id, postId), eq(posts.authorId, userId), isNull(posts.deletedAt)))
    .run();
  const updated = await requirePost(postId);
  const [publicPost] = await hydratePosts([updated], userId);
  return publicPost;
}
