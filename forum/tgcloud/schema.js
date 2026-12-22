import { table, integer, text, index, uniqueIndex, sql } from 'sdk/db';

export const profiles = table('forum_profiles', {
  telegramId: integer('telegram_id').primaryKey(),
  username: text('username'),
  displayName: text('display_name').notNull(),
  role: text('role').notNull().default('guest'),
  groupName: text('group_name'),
  bio: text('bio'),
  photoUrl: text('photo_url'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
});

export const posts = table('forum_posts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  authorId: integer('author_id').notNull(),
  body: text('body').notNull(),
  mediaType: text('media_type').default('none'),
  mediaUrl: text('media_url'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  createdIdx: index('idx_forum_posts_created').on(t.createdAt),
  authorIdx: index('idx_forum_posts_author').on(t.authorId),
}));

export const reactions = table('forum_reactions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  postId: integer('post_id').notNull(),
  userId: integer('user_id').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  uniqueReaction: uniqueIndex('uq_forum_reaction_user_post').on(t.postId, t.userId),
}));

export const bookmarks = table('forum_bookmarks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  postId: integer('post_id').notNull(),
  userId: integer('user_id').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  uniqueBookmark: uniqueIndex('uq_forum_bookmark_user_post').on(t.postId, t.userId),
}));
