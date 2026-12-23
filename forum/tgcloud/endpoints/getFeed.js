import { db, EndpointError } from 'sdk';
import { and, desc, eq, inArray, isNull } from 'sdk/db';
import { follows, posts, publicProfiles, blocks } from '../schema.js';
import { getUserId, hydratePosts, isFollowing, requireInputObject } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  const scope = input.scope ?? 'all';
  const limit = input.limit ?? 20;

  if (!['all', 'section', 'forYou', 'popular', 'hashtag', 'author'].includes(scope)) {
    throw new EndpointError('Неизвестный тип ленты.', { code: 'INVALID_SCOPE' });
  }
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
    throw new EndpointError('Количество публикаций должно быть от 1 до 50.', { code: 'INVALID_LIMIT' });
  }

  let filter = isNull(posts.deletedAt);
  if (scope === 'section') {
    if (typeof input.section !== 'string' || !input.section.trim() || input.section.trim().length > 40) {
      throw new EndpointError('Укажите корректный раздел.', { code: 'INVALID_SECTION' });
    }
    filter = and(filter, eq(posts.section, input.section.trim()));
  }
  if (scope === 'author') {
    if (!Number.isSafeInteger(input.userId) || input.userId <= 0) {
      throw new EndpointError('Укажите автора публикации.', { code: 'INVALID_AUTHOR' });
    }
    filter = and(filter, eq(posts.authorId, input.userId));
  }
  if (scope === 'forYou') {
    const following = await db.select({ followeeId: follows.followeeId })
      .from(follows)
      .where(and(eq(follows.followerId, userId), eq(follows.status, 'following')))
      .all();
    const authorIds = [...new Set(following.map((row) => row.followeeId))];
    if (authorIds.length === 0) return [];
    filter = and(filter, inArray(posts.authorId, authorIds));
  }
  if (scope === 'hashtag') {
    if (typeof input.hashtag !== 'string' || !/^#[a-zA-Z0-9_]{2,24}$/.test(input.hashtag.trim())) {
      throw new EndpointError('Укажите корректный хэштег.', { code: 'INVALID_HASHTAG' });
    }
  }

  const fetchLimit = scope === 'popular' ? Math.max(limit, 100) : limit;
  let rows = await db.select().from(posts)
    .where(filter)
    .orderBy(desc(posts.createdAt))
    .limit(fetchLimit)
    .all();
  if (rows.length > 0) {
    const authorIds = [...new Set(rows.map((post) => post.authorId))];
    const [profiles, blockedByMeRows, blockedMeRows] = await Promise.all([
      db.select({
        userId: publicProfiles.userId,
        profileVisibility: publicProfiles.profileVisibility,
      }).from(publicProfiles).where(inArray(publicProfiles.userId, authorIds)).all(),
      db.select().from(blocks).where(eq(blocks.blockerId, userId)).all(),
      db.select().from(blocks).where(eq(blocks.blockedId, userId)).all(),
    ]);
    const blockedIds = new Set([
      ...blockedByMeRows.map((row) => row.blockedId),
      ...blockedMeRows.map((row) => row.blockerId),
    ]);
    const profileByUserId = new Map(profiles.map((profile) => [profile.userId, profile]));
    const visibleRows = [];
    for (const row of rows) {
      if (blockedIds.has(row.authorId)) continue;
      const profile = profileByUserId.get(row.authorId);
      if (row.authorId !== userId) {
        if (profile?.profileVisibility === 'private') continue;
        if (profile?.profileVisibility === 'followers'
          && !(await isFollowing(userId, row.authorId))) continue;
      }
      visibleRows.push(row);
    }
    rows = visibleRows;
  }
  let hydrated = await hydratePosts(rows, userId);
  if (scope === 'hashtag') {
    const hashtag = input.hashtag.trim().slice(1).toLowerCase();
    hydrated = hydrated.filter((post) => new RegExp(`(^|[^a-zA-Z0-9_])#${hashtag}(?![a-zA-Z0-9_])`, 'i').test(post.body));
  }
  if (scope === 'popular') {
    hydrated.sort((first, second) =>
      (second.likes + second.comments * 2) - (first.likes + first.comments * 2)
      || new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime(),
    );
  } else {
    hydrated.sort((first, second) => new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime());
  }
  return hydrated.slice(0, limit);
}
