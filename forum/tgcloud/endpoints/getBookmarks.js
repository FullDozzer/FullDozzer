import { db } from 'sdk';
import { and, desc, eq, inArray, isNull } from 'sdk/db';
import { blocks, bookmarks, posts, publicProfiles } from '../schema.js';
import {
  getUserId,
  hydratePosts,
  isFollowing,
  requireInputObject,
} from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);

  const saved = await db.select().from(bookmarks)
    .where(eq(bookmarks.userId, userId))
    .orderBy(desc(bookmarks.createdAt))
    .limit(50)
    .all();
  if (saved.length === 0) return [];

  const postIds = saved.map((bookmark) => bookmark.postId);
  const rows = await db.select().from(posts)
    .where(and(inArray(posts.id, postIds), isNull(posts.deletedAt)))
    .all();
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
  for (const post of rows) {
    if (blockedIds.has(post.authorId)) continue;
    if (post.authorId !== userId) {
      const profile = profileByUserId.get(post.authorId);
      if (profile?.profileVisibility === 'private') continue;
      if (profile?.profileVisibility === 'followers'
        && !(await isFollowing(userId, post.authorId))) continue;
    }
    visibleRows.push(post);
  }
  const postsById = new Map(visibleRows.map((post) => [post.id, post]));
  const orderedPosts = postIds.map((postId) => postsById.get(postId)).filter(Boolean);
  return await hydratePosts(orderedPosts, userId);
}
