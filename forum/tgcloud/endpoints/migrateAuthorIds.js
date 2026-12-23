import { db, EndpointError } from 'sdk';
import { eq, inArray } from 'sdk/db';
import { users, publicProfiles, roleAssignments, posts, comments, reactions, bookmarks, reports } from '../schema.js';
import { getUserId, requireInputObject, requireRole, writeAudit } from '../lib/forum.js';

async function collectLegacyIds() {
  const [postRows, commentRows, reactionRows, bookmarkRows, reportRows] = await Promise.all([
    db.select({ userId: posts.authorId }).from(posts).all(),
    db.select({ userId: comments.authorId }).from(comments).all(),
    db.select({ userId: reactions.userId }).from(reactions).all(),
    db.select({ userId: bookmarks.userId }).from(bookmarks).all(),
    db.select({ userId: reports.reporterId }).from(reports).all(),
  ]);
  return [...new Set([
    ...postRows.map((row) => row.userId),
    ...commentRows.map((row) => row.userId),
    ...reactionRows.map((row) => row.userId),
    ...bookmarkRows.map((row) => row.userId),
    ...reportRows.map((row) => row.userId),
  ])].filter((id) => Number.isSafeInteger(id) && id > 0);
}

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  await requireRole(actorId, ['owner']);
  const apply = input.apply === true;

  const legacyIds = await collectLegacyIds();
  const allAccounts = await db.select().from(users).all();
  const internalAccountIds = new Set(allAccounts.map((account) => account.id));
  const filteredLegacyIds = legacyIds.filter((id) => !internalAccountIds.has(id));
  const legacyIdsToProcess = filteredLegacyIds;
  const accounts = legacyIds.length
    ? await db.select().from(users).where(inArray(users.telegramId, legacyIdsToProcess)).all()
    : [];
  const accountByTelegramId = new Map(accounts.map((account) => [account.telegramId, account]));
  const mappings = [];

  for (const telegramId of legacyIdsToProcess) {
    let account = accountByTelegramId.get(telegramId);
    if (!account) {
      if (apply) {
        await db.run(
          `INSERT OR IGNORE INTO forum_users (telegram_id, state) VALUES (:telegramId, 'active')`,
          { ':telegramId': telegramId },
        );
        account = await db.select().from(users).where(eq(users.telegramId, telegramId)).get();
      } else {
        mappings.push({ telegramId, newUserId: null, action: 'create_account' });
        continue;
      }
    }
    if (!account) throw new Error('Не удалось создать сопоставление автора.');

    if (apply) {
      const profile = await db.select().from(publicProfiles).where(eq(publicProfiles.userId, account.id)).get();
      if (!profile) {
        const username = `mellow_${account.id}`;
        await db.run(
          `INSERT OR IGNORE INTO forum_public_profiles
           (user_id, username, display_name, profile_visibility, followers_visibility, following_visibility, theme)
           VALUES (:userId, :username, :displayName, 'public', 'public', 'public', 'system')`,
          { ':userId': account.id, ':username': username, ':displayName': `Участник ${account.id}` },
        );
      }
      const role = await db.select().from(roleAssignments).where(eq(roleAssignments.userId, account.id)).get();
      if (!role) {
        await db.run(
          `INSERT OR IGNORE INTO forum_role_assignments (user_id, role) VALUES (:userId, 'member')`,
          { ':userId': account.id },
        );
      }
      await db.run('UPDATE forum_posts SET author_id = :userId WHERE author_id = :telegramId',
        { ':userId': account.id, ':telegramId': telegramId });
      await db.run('UPDATE forum_comments SET author_id = :userId WHERE author_id = :telegramId',
        { ':userId': account.id, ':telegramId': telegramId });
      await db.run('UPDATE forum_reactions SET user_id = :userId WHERE user_id = :telegramId',
        { ':userId': account.id, ':telegramId': telegramId });
      await db.run('UPDATE forum_bookmarks SET user_id = :userId WHERE user_id = :telegramId',
        { ':userId': account.id, ':telegramId': telegramId });
      await db.run('UPDATE forum_reports SET reporter_id = :userId WHERE reporter_id = :telegramId',
        { ':userId': account.id, ':telegramId': telegramId });
    }
    mappings.push({ telegramId, newUserId: account.id, action: apply ? 'migrated' : 'existing_account' });
  }

  if (apply) {
    await writeAudit(actorId, null, 'migration', 'migrate_author_ids', 'Сопоставление Telegram ID с внутренними user_id.', null, `${mappings.length} авторов`);
  }
  return { dryRun: !apply, destructive: false, mappings };
}
