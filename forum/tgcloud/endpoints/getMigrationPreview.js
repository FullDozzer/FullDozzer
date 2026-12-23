import { db } from 'sdk';
import { desc } from 'sdk/db';
import { posts, comments, users } from '../schema.js';
import { getUserId, requireInputObject, requireRole } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  await requireRole(actorId, ['owner', 'admin']);
  let legacyProfiles = 0;
  let legacyTablePresent = true;
  try {
    const legacyProfilesResult = await db.run('SELECT COUNT(*) AS total FROM forum_profiles');
    legacyProfiles = Number(legacyProfilesResult.rows?.[0]?.total || 0);
  } catch (error) {
    if (String(error?.message || '').includes('no such table')) {
      legacyTablePresent = false;
      legacyProfiles = 0;
    } else {
      throw error;
    }
  }

  const [accounts, postRows, commentRows] = await Promise.all([
    db.select().from(users).all(),
    db.select({ authorId: posts.authorId }).from(posts).all(),
    db.select({ authorId: comments.authorId }).from(comments).all(),
  ]);
  const telegramIds = new Set(accounts.map((account) => account.telegramId));
  const postIds = new Set(postRows.map((row) => row.authorId));
  const commentIds = new Set(commentRows.map((row) => row.authorId));
  const unmatchedPostAuthors = [...postIds].filter((id) => !telegramIds.has(id) && !accounts.some((account) => account.id === id)).slice(0, 100);
  const unmatchedCommentAuthors = [...commentIds].filter((id) => !telegramIds.has(id) && !accounts.some((account) => account.id === id)).slice(0, 100);
  return {
    dryRun: true,
    destructive: false,
    legacyProfiles,
    legacyTablePresent,
    internalAccounts: accounts.length,
    postsChecked: postRows.length,
    commentsChecked: commentRows.length,
    unmatchedPostAuthors,
    unmatchedCommentAuthors,
  };
}
