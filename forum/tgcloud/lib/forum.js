import { cache, db, EndpointError } from 'sdk';
import { and, count, eq, inArray, isNull } from 'sdk/db';
import {
  bookmarks, blocks, comments, follows, posts, publicProfiles, reactions,
  roleAssignments, users, moderationLog, notifications, prefixes, userPrefixes,
} from '../schema.js';

export const MAX_POST_LENGTH = 5000;
export const MAX_COMMENT_LENGTH = 3000;

export function requireInputObject(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new EndpointError('Некорректные данные запроса.', { code: 'INVALID_INPUT' });
  }
}

export async function getUserId(ctx) {
  const userId = ctx?.initData?.user?.id;
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    throw new EndpointError('Не удалось подтвердить пользователя Telegram.', { code: 'UNAUTHORIZED' });
  }

  let account = await db.select().from(users).where(eq(users.telegramId, userId)).get();
  if (!account) {
    await db.run(
      `INSERT OR IGNORE INTO forum_users (telegram_id, state) VALUES (:telegramId, 'active')`,
      { ':telegramId': userId },
    );
    account = await db.select().from(users).where(eq(users.telegramId, userId)).get();
  }
  if (!account) throw new Error('Не удалось создать внутренний аккаунт.');
  if (account.state === 'blocked') {
    throw new EndpointError('Аккаунт заблокирован.', { code: 'USER_BLOCKED' });
  }

  const profile = await db.select().from(publicProfiles)
    .where(eq(publicProfiles.userId, account.id))
    .get();
  if (!profile) {
    const username = `mellow_${account.id}`;
    await db.run(
      `INSERT OR IGNORE INTO forum_public_profiles
       (user_id, username, display_name, profile_visibility, followers_visibility, following_visibility, theme)
       VALUES (:userId, :username, :displayName, 'public', 'public', 'public', 'system')`,
      {
        ':userId': account.id,
        ':username': username,
        ':displayName': `Участник ${account.id}`,
      },
    );
  }

  const role = await db.select().from(roleAssignments)
    .where(eq(roleAssignments.userId, account.id))
    .get();
  if (!role) {
    await db.run(
      `INSERT OR IGNORE INTO forum_role_assignments (user_id, role) VALUES (:userId, 'member')`,
      { ':userId': account.id },
    );
  }

  if (userId !== account.id) {
    await db.run('UPDATE forum_posts SET author_id = :userId WHERE author_id = :telegramId',
      { ':userId': account.id, ':telegramId': userId });
    await db.run('UPDATE forum_comments SET author_id = :userId WHERE author_id = :telegramId',
      { ':userId': account.id, ':telegramId': userId });
    await db.run('UPDATE forum_reactions SET user_id = :userId WHERE user_id = :telegramId',
      { ':userId': account.id, ':telegramId': userId });
    await db.run('UPDATE forum_bookmarks SET user_id = :userId WHERE user_id = :telegramId',
      { ':userId': account.id, ':telegramId': userId });
    await db.run('UPDATE forum_reports SET reporter_id = :userId WHERE reporter_id = :telegramId',
      { ':userId': account.id, ':telegramId': userId });
  }

  return account.id;
}

export function getPositiveId(input, field, code = 'INVALID_ID') {
  const id = input?.[field];
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new EndpointError('Укажите корректный идентификатор.', { code });
  }
  return id;
}

export async function getRole(userId) {
  const assignment = await db.select().from(roleAssignments)
    .where(eq(roleAssignments.userId, userId))
    .get();
  return assignment?.role || 'member';
}

export async function requireRole(userId, allowedRoles) {
  const role = await getRole(userId);
  if (!allowedRoles.includes(role)) {
    throw new EndpointError('Недостаточно полномочий.', { code: 'FORBIDDEN' });
  }
  return role;
}

export async function getPrefixesForUsers(userIds) {
  const ids = [...new Set(userIds.filter((id) => Number.isSafeInteger(id) && id > 0))];
  if (ids.length === 0) return new Map();

  const assignments = await db.select().from(userPrefixes)
    .where(inArray(userPrefixes.userId, ids)).all();
  const prefixIds = [...new Set(assignments.map((assignment) => assignment.prefixId))];
  const availablePrefixes = prefixIds.length
    ? await db.select().from(prefixes)
      .where(and(inArray(prefixes.id, prefixIds), eq(prefixes.active, 1))).all()
    : [];
  const prefixById = new Map(availablePrefixes.map((prefix) => [prefix.id, {
    id: prefix.id,
    name: prefix.name,
    color: prefix.color,
    icon: prefix.icon,
    sortOrder: prefix.sortOrder,
  }]));
  const assignedByUser = new Map(ids.map((id) => [id, []]));

  for (const assignment of assignments) {
    if (assignment.expiresAt) {
      const expiresAt = assignment.expiresAt instanceof Date
        ? assignment.expiresAt.getTime()
        : Number(assignment.expiresAt) * 1000;
      if (expiresAt <= Date.now()) continue;
    }
    const prefix = prefixById.get(assignment.prefixId);
    if (prefix) {
      assignedByUser.get(assignment.userId)?.push({
        ...prefix,
        expiresAt: assignment.expiresAt || null,
      });
    }
  }

  for (const assigned of assignedByUser.values()) {
    assigned.sort((left, right) => left.sortOrder - right.sortOrder || left.id - right.id);
  }
  return assignedByUser;
}

export async function isBlockedBetween(firstUserId, secondUserId) {
  const [oneWay, reverse] = await Promise.all([
    db.select().from(blocks).where(
      and(eq(blocks.blockerId, firstUserId), eq(blocks.blockedId, secondUserId)),
    ).get(),
    db.select().from(blocks).where(
      and(eq(blocks.blockerId, secondUserId), eq(blocks.blockedId, firstUserId)),
    ).get(),
  ]);
  return Boolean(oneWay || reverse);
}

export async function requireUnblocked(firstUserId, secondUserId) {
  if (await isBlockedBetween(firstUserId, secondUserId)) {
    throw new EndpointError('Взаимодействие недоступно из-за блокировки.', { code: 'BLOCKED' });
  }
}

export async function isFollowing(followerId, followeeId) {
  const relation = await db.select().from(follows).where(
    and(eq(follows.followerId, followerId), eq(follows.followeeId, followeeId), eq(follows.status, 'following')),
  ).get();
  return Boolean(relation);
}

export async function createNotification({ recipientId, actorId = null, type, sourceKey, targetType = null, targetId = null, title, body = null }) {
  if (!recipientId || recipientId === actorId) return;
  const recipientProfile = await db.select({
    notificationsFollows: publicProfiles.notificationsFollows,
    notificationsReplies: publicProfiles.notificationsReplies,
    notificationsMentions: publicProfiles.notificationsMentions,
    notificationsReactions: publicProfiles.notificationsReactions,
  }).from(publicProfiles).where(eq(publicProfiles.userId, recipientId)).get();
  if (['new_follow', 'follow_request', 'follow_request_accepted'].includes(type)
    && recipientProfile?.notificationsFollows === 0) return;
  if (['comment_reply', 'comment'].includes(type)
    && recipientProfile?.notificationsReplies === 0) return;
  if (type === 'mention' && recipientProfile?.notificationsMentions === 0) return;
  if (type === 'post_reaction' && recipientProfile?.notificationsReactions === 0) return;
  await db.run(
    `INSERT OR IGNORE INTO forum_notifications
     (recipient_id, actor_id, type, source_key, target_type, target_id, title, body)
     VALUES (:recipientId, :actorId, :type, :sourceKey, :targetType, :targetId, :title, :body)`,
    {
      ':recipientId': recipientId,
      ':actorId': actorId,
      ':type': type,
      ':sourceKey': sourceKey,
      ':targetType': targetType,
      ':targetId': targetId,
      ':title': title,
      ':body': body,
    },
  );
}

export async function createMentionNotifications({ text, actorId, targetType, targetId }) {
  if (!text) return;
  const usernames = [...new Set((text.match(/@[a-zA-Z0-9_]{3,24}/g) || [])
    .map((mention) => mention.slice(1).toLowerCase()))].slice(0, 20);
  if (usernames.length === 0) return;
  for (const username of usernames) {
    const profile = await db.select({ userId: publicProfiles.userId })
      .from(publicProfiles)
      .where(eq(publicProfiles.username, username))
      .get();
    if (!profile || await isBlockedBetween(actorId, profile.userId)) continue;
    await createNotification({
      recipientId: profile.userId,
      actorId,
      type: 'mention',
      sourceKey: `mention:${targetType}:${targetId}:${profile.userId}`,
      targetType,
      targetId,
      title: 'Вас упомянули',
      body: text.slice(0, 300),
    });
  }
}

export async function writeAudit(actorId, targetId, targetType, action, reason, previousValue = null, newValue = null) {
  await db.run(
    `INSERT INTO forum_moderation_log
     (actor_id, target_id, target_type, action, reason, previous_value, new_value)
     VALUES (:actorId, :targetId, :targetType, :action, :reason, :previousValue, :newValue)`,
    {
      ':actorId': actorId,
      ':targetId': targetId,
      ':targetType': targetType,
      ':action': action,
      ':reason': reason,
      ':previousValue': previousValue,
      ':newValue': newValue,
    },
  );
}

export function getRequestKey(input) {
  const key = input?.requestKey;
  const validKey = typeof key === 'string'
    && (/^[a-f0-9]{32}$/i.test(key) || /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(key));
  if (!validKey) {
    throw new EndpointError('Некорректный ключ запроса.', { code: 'INVALID_REQUEST_KEY' });
  }
  return key;
}

export function getText(input, field, maxLength, codePrefix) {
  const value = typeof input?.[field] === 'string' ? input[field].trim() : '';
  if (!value) {
    throw new EndpointError('Текст не может быть пустым.', { code: `${codePrefix}_EMPTY` });
  }
  if (value.length > maxLength) {
    throw new EndpointError(`Текст не должен быть длиннее ${maxLength} символов.`, {
      code: `${codePrefix}_TOO_LONG`,
    });
  }
  return value;
}

export async function enforceRateLimit(action, userId, limit) {
  const countForHour = await cache.incr(`rate:${action}:${userId}`, 1, { ttl: 3600 });
  if (countForHour > limit) {
    throw new EndpointError('Слишком много запросов. Попробуйте позже.', { code: 'RATE_LIMITED' });
  }
}

export async function requirePost(postId) {
  const post = await db.select().from(posts)
    .where(and(eq(posts.id, postId), isNull(posts.deletedAt)))
    .get();
  if (!post) {
    throw new EndpointError('Публикация не найдена.', { code: 'POST_NOT_FOUND' });
  }
  return post;
}

export async function requireComment(commentId) {
  const comment = await db.select().from(comments)
    .where(and(eq(comments.id, commentId), isNull(comments.deletedAt)))
    .get();
  if (!comment) {
    throw new EndpointError('Комментарий не найден.', { code: 'COMMENT_NOT_FOUND' });
  }
  return comment;
}

export async function hydratePosts(rows, viewerId) {
  if (rows.length === 0) return [];
  const postIds = rows.map((post) => post.id);
  const authorIds = [...new Set(rows.map((post) => post.authorId))];
  const [reactionCounts, commentCounts, ownReactions, ownBookmarks, profiles, userPrefixMap] = await Promise.all([
    db.select({ postId: reactions.postId, total: count() })
      .from(reactions)
      .where(inArray(reactions.postId, postIds))
      .groupBy(reactions.postId)
      .all(),
    db.select({ postId: comments.postId, total: count() })
      .from(comments)
      .where(and(inArray(comments.postId, postIds), isNull(comments.deletedAt)))
      .groupBy(comments.postId)
      .all(),
    db.select({ postId: reactions.postId })
      .from(reactions)
      .where(and(eq(reactions.userId, viewerId), inArray(reactions.postId, postIds)))
      .all(),
    db.select({ postId: bookmarks.postId })
      .from(bookmarks)
      .where(and(eq(bookmarks.userId, viewerId), inArray(bookmarks.postId, postIds)))
      .all(),
    db.select({
      userId: publicProfiles.userId,
      username: publicProfiles.username,
      displayName: publicProfiles.displayName,
      avatarUrl: publicProfiles.avatarUrl,
    }).from(publicProfiles).where(inArray(publicProfiles.userId, authorIds)).all(),
    getPrefixesForUsers(authorIds),
  ]);
  const reactionCountByPostId = new Map(reactionCounts.map((row) => [row.postId, Number(row.total)]));
  const commentCountByPostId = new Map(commentCounts.map((row) => [row.postId, Number(row.total)]));
  const reactedPostIds = new Set(ownReactions.map((row) => row.postId));
  const bookmarkedPostIds = new Set(ownBookmarks.map((row) => row.postId));
  const profileByUserId = new Map(profiles.map((profile) => [profile.userId, profile]));

  return rows.map((post) => ({
    id: post.id,
    authorId: post.authorId,
    body: post.body,
    section: post.section,
    postType: post.postType || 'post',
    pinnedAt: post.pinnedAt || null,
    views: post.views || 0,
    mediaType: post.mediaType || 'none',
    mediaUrl: post.mediaUrl || null,
    createdAt: post.createdAt,
    author: profileByUserId.get(post.authorId)?.displayName || 'Участник',
    username: profileByUserId.get(post.authorId)?.username || null,
    avatarUrl: profileByUserId.get(post.authorId)?.avatarUrl || null,
    prefixes: userPrefixMap.get(post.authorId) || [],
    isMine: post.authorId === viewerId,
    likes: reactionCountByPostId.get(post.id) ?? 0,
    comments: commentCountByPostId.get(post.id) ?? 0,
    likedByMe: reactedPostIds.has(post.id),
    bookmarkedByMe: bookmarkedPostIds.has(post.id),
  }));
}

export async function hydrateComments(rows, viewerId) {
  if (rows.length === 0) return [];
  const authorIds = [...new Set(rows.map((comment) => comment.authorId))];
  const [profiles, userPrefixMap] = await Promise.all([
    db.select({
    userId: publicProfiles.userId,
    username: publicProfiles.username,
    displayName: publicProfiles.displayName,
    avatarUrl: publicProfiles.avatarUrl,
    }).from(publicProfiles).where(inArray(publicProfiles.userId, authorIds)).all(),
    getPrefixesForUsers(authorIds),
  ]);
  const profileByUserId = new Map(profiles.map((profile) => [profile.userId, profile]));
  return rows.map((comment) => ({
    id: comment.id,
    authorId: comment.authorId,
    postId: comment.postId,
    parentId: comment.parentId,
    body: comment.body,
    createdAt: comment.createdAt,
    author: profileByUserId.get(comment.authorId)?.displayName || 'Участник',
    username: profileByUserId.get(comment.authorId)?.username || null,
    avatarUrl: profileByUserId.get(comment.authorId)?.avatarUrl || null,
    prefixes: userPrefixMap.get(comment.authorId) || [],
    isMine: comment.authorId === viewerId,
    replies: [],
  }));
}
