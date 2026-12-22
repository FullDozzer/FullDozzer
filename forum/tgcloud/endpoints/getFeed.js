import { db } from 'sdk';
import { desc } from 'sdk/db';
import { posts, profiles, reactions } from '../schema.js';

export default async function (input, ctx) {
  const limit = Math.min(Math.max(Number(input.limit) || 20, 1), 50);
  const rows = await db.select().from(posts)
    .orderBy(desc(posts.createdAt))
    .limit(limit)
    .all();

  const allProfiles = await db.select().from(profiles).all();
  const allReactions = await db.select().from(reactions).all();
  const profileById = new Map(allProfiles.map((profile) => [profile.telegramId, profile]));
  const reactionCounts = new Map();
  const reactedByMe = new Set();

  for (const reaction of allReactions) {
    reactionCounts.set(reaction.postId, (reactionCounts.get(reaction.postId) ?? 0) + 1);
    if (reaction.userId === ctx.initData.user.id) reactedByMe.add(reaction.postId);
  }

  return rows.map((post) => ({
    ...post,
    author: profileById.get(post.authorId) ?? { displayName: 'Удалённый пользователь', role: 'guest' },
    likes: reactionCounts.get(post.id) ?? 0,
    likedByMe: reactedByMe.has(post.id),
  }));
}
