import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { posts, hashtags, postHashtags, pollOptions } from '../schema.js';
import {
  enforceRateLimit,
  getRequestKey,
  MAX_POST_LENGTH,
  getText,
  getUserId,
  hydratePosts,
  requireInputObject,
  createMentionNotifications,
} from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  const body = getText(input, 'body', MAX_POST_LENGTH, 'POST');
  const requestKey = getRequestKey(input);
  const section = input.section == null ? null : input.section;
  const postType = typeof input.postType === 'string' ? input.postType : 'post';
  const mediaUrl = typeof input.mediaUrl === 'string' ? input.mediaUrl : null;
  if (mediaUrl) {
    if (!/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/=\r\n]+$/.test(mediaUrl)
      || mediaUrl.length > 400_000) {
      throw new EndpointError('Изображение должно быть JPEG, PNG или WebP и пройти сжатие до 300 КБ.', { code: 'INVALID_MEDIA' });
    }
  }
  if (!['post', 'question', 'news', 'announcement', 'poll'].includes(postType)) {
    throw new EndpointError('Укажите допустимый тип публикации.', { code: 'INVALID_POST_TYPE' });
  }
  const pollInput = Array.isArray(input.pollOptions) ? input.pollOptions : [];
  if (postType === 'poll' && (pollInput.length < 2 || pollInput.length > 6)) {
    throw new EndpointError('Опрос должен содержать от 2 до 6 вариантов.', { code: 'INVALID_POLL_OPTIONS' });
  }
  const normalizedPollOptions = postType === 'poll'
    ? pollInput.map((option) => typeof option === 'string' ? option.trim() : '')
      .filter(Boolean)
      .slice(0, 6)
    : [];
  if (postType === 'poll' && (
    normalizedPollOptions.length !== pollInput.length
    || normalizedPollOptions.some((option) => option.length > 60)
  )) {
    throw new EndpointError('Варианты опроса должны быть непустыми и не длиннее 60 символов.', { code: 'INVALID_POLL_OPTIONS' });
  }

  if (section !== null && typeof section !== 'string') {
    throw new EndpointError('Название раздела должно быть текстом.', { code: 'INVALID_SECTION' });
  }
  const normalizedSection = section?.trim() || null;
  if (normalizedSection?.length > 40) {
    throw new EndpointError('Название раздела не должно быть длиннее 40 символов.', { code: 'SECTION_TOO_LONG' });
  }

  const previous = await db.select().from(posts)
    .where(and(eq(posts.authorId, userId), eq(posts.requestKey, requestKey)))
    .get();
  if (previous) {
    if (previous.body !== body || previous.section !== normalizedSection || previous.postType !== postType) {
      throw new EndpointError('Ключ запроса уже использован для другой публикации.', { code: 'REQUEST_KEY_REUSED' });
    }
    if (postType === 'poll') {
      const existingOptions = await db.select({ text: pollOptions.text })
        .from(pollOptions)
        .where(eq(pollOptions.postId, previous.id))
        .orderBy(pollOptions.sortOrder)
        .all();
      const existingTexts = existingOptions.map((option) => option.text);
      if (JSON.stringify(existingTexts) !== JSON.stringify(normalizedPollOptions)) {
        throw new EndpointError('Ключ запроса уже использован для другого опроса.', { code: 'REQUEST_KEY_REUSED' });
      }
    }
    const [publicPost] = await hydratePosts([previous], userId);
    return publicPost;
  }

  await enforceRateLimit('post', userId, 5);
  await db.run(
    `INSERT OR IGNORE INTO forum_posts (author_id, body, request_key, section, media_type, media_url, post_type)
     VALUES (:authorId, :body, :requestKey, :section, :mediaType, :mediaUrl, :postType)`,
    {
      ':authorId': userId,
      ':body': body,
      ':requestKey': requestKey,
      ':section': normalizedSection,
      ':postType': postType,
      ':mediaType': mediaUrl ? 'image' : 'none',
      ':mediaUrl': mediaUrl,
    },
  );

  const created = await db.select().from(posts)
    .where(and(eq(posts.authorId, userId), eq(posts.requestKey, requestKey)))
    .get();
  if (!created) throw new Error('Публикация не найдена после сохранения.');
  if (created.body !== body || created.section !== normalizedSection) {
    throw new EndpointError('Ключ запроса уже использован для другой публикации.', { code: 'REQUEST_KEY_REUSED' });
  }

  const tags = [...new Set(body.match(/#[a-zA-Z0-9_]{2,24}/g)?.map((tag) => tag.slice(1).toLowerCase()) || [])].slice(0, 10);
  for (const tag of tags) {
    await db.run(
      `INSERT INTO forum_hashtags (name, use_count)
       VALUES (:name, 1)
       ON CONFLICT(name) DO UPDATE SET use_count = use_count + 1, updated_at = unixepoch()`,
      { ':name': tag },
    );
    const hashtag = await db.select().from(hashtags).where(eq(hashtags.name, tag)).get();
    if (hashtag) {
      await db.run(
        `INSERT OR IGNORE INTO forum_post_hashtags (post_id, hashtag_id) VALUES (:postId, :hashtagId)`,
        { ':postId': created.id, ':hashtagId': hashtag.id },
      );
    }
  }

  if (postType === 'poll') {
    const normalizedOptions = pollInput
      .map((option) => typeof option === 'string' ? option.trim() : '')
      .filter(Boolean)
      .slice(0, 6);
    if (normalizedOptions.length !== pollInput.length || normalizedOptions.some((option) => option.length > 60)) {
      throw new EndpointError('Варианты опроса должны быть непустыми и не длиннее 60 символов.', { code: 'INVALID_POLL_OPTIONS' });
    }
    for (let index = 0; index < normalizedOptions.length; index += 1) {
      await db.run(
        `INSERT OR IGNORE INTO forum_poll_options (post_id, text, sort_order)
         VALUES (:postId, :text, :sortOrder)`,
        { ':postId': created.id, ':text': normalizedOptions[index], ':sortOrder': index },
      );
    }
  }

  const [publicPost] = await hydratePosts([created], userId);
  await createMentionNotifications({
    text: body,
    actorId: userId,
    targetType: 'post',
    targetId: created.id,
  });
  return publicPost;
}
