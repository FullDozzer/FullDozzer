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
}).deprecated('Legacy registration data is no longer used by the anonymous forum');

export const users = table('forum_users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  telegramId: integer('telegram_id').notNull(),
  state: text('state').notNull().default('active'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  telegramUnique: uniqueIndex('uq_forum_users_telegram').on(t.telegramId),
  telegramIdx: index('idx_forum_users_telegram').on(t.telegramId),
}));

export const publicProfiles = table('forum_public_profiles', {
  userId: integer('user_id').primaryKey(),
  username: text('username').notNull(),
  displayName: text('display_name').notNull(),
  avatarUrl: text('avatar_url'),
  bio: text('bio'),
  profileVisibility: text('profile_visibility').notNull().default('public'),
  followMode: text('follow_mode').notNull().default('open'),
  followersVisibility: text('followers_visibility').notNull().default('public'),
  followingVisibility: text('following_visibility').notNull().default('public'),
  theme: text('theme').notNull().default('system'),
  notificationsFollows: integer('notifications_follows').notNull().default(1),
  notificationsReplies: integer('notifications_replies').notNull().default(1),
  notificationsMentions: integer('notifications_mentions').notNull().default(1),
  notificationsReactions: integer('notifications_reactions').notNull().default(1),
  collegeGroupId: integer('college_group_id'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  usernameUnique: uniqueIndex('uq_forum_public_profiles_username').on(t.username),
  usernameIdx: index('idx_forum_public_profiles_username').on(t.username),
}));

export const follows = table('forum_follows', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  followerId: integer('follower_id').notNull(),
  followeeId: integer('followee_id').notNull(),
  status: text('status').notNull().default('following'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  uniqueFollow: uniqueIndex('uq_forum_follow_pair').on(t.followerId, t.followeeId),
  followerIdx: index('idx_forum_follows_follower').on(t.followerId, t.status),
  followeeIdx: index('idx_forum_follows_followee').on(t.followeeId, t.status),
}));

export const blocks = table('forum_blocks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  blockerId: integer('blocker_id').notNull(),
  blockedId: integer('blocked_id').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  uniqueBlock: uniqueIndex('uq_forum_block_pair').on(t.blockerId, t.blockedId),
  blockerIdx: index('idx_forum_blocks_blocker').on(t.blockerId),
  blockedIdx: index('idx_forum_blocks_blocked').on(t.blockedId),
}));

export const roleAssignments = table('forum_role_assignments', {
  userId: integer('user_id').primaryKey(),
  role: text('role').notNull().default('member'),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
});

export const prefixes = table('forum_prefixes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  color: text('color').notNull().default('#5d7cf2'),
  icon: text('icon'),
  sortOrder: integer('sort_order').notNull().default(0),
  active: integer('active').notNull().default(1),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  nameUnique: uniqueIndex('uq_forum_prefix_name').on(t.name),
  sortIdx: index('idx_forum_prefix_sort').on(t.sortOrder),
}));

export const userPrefixes = table('forum_user_prefixes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  prefixId: integer('prefix_id').notNull(),
  grantedBy: integer('granted_by').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  uniqueAssignment: uniqueIndex('uq_forum_user_prefix').on(t.userId, t.prefixId),
  userIdx: index('idx_forum_user_prefixes_user').on(t.userId),
}));

export const userSanctions = table('forum_user_sanctions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  type: text('type').notNull(),
  reason: text('reason').notNull(),
  createdBy: integer('created_by').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  userIdx: index('idx_forum_user_sanctions_user').on(t.userId),
  createdIdx: index('idx_forum_user_sanctions_created').on(t.createdAt),
}));

export const moderationLog = table('forum_moderation_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  actorId: integer('actor_id').notNull(),
  targetId: integer('target_id'),
  targetType: text('target_type'),
  action: text('action').notNull(),
  reason: text('reason'),
  previousValue: text('previous_value'),
  newValue: text('new_value'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  createdIdx: index('idx_forum_moderation_log_created').on(t.createdAt),
  actorIdx: index('idx_forum_moderation_log_actor').on(t.actorId),
}));

export const sections = table('forum_sections', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  description: text('description'),
  sortOrder: integer('sort_order').notNull().default(0),
  active: integer('active').notNull().default(1),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  nameUnique: uniqueIndex('uq_forum_section_name').on(t.name),
  sortIdx: index('idx_forum_sections_sort').on(t.sortOrder),
}));

export const posts = table('forum_posts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  authorId: integer('author_id').notNull(),
  body: text('body').notNull(),
  requestKey: text('request_key'),
  section: text('section'),
  postType: text('post_type').notNull().default('post'),
  pinnedAt: integer('pinned_at', { mode: 'timestamp' }),
  views: integer('views').notNull().default(0),
  mediaType: text('media_type').default('none'),
  mediaUrl: text('media_url'),
  deletedAt: integer('deleted_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  createdIdx: index('idx_forum_posts_created').on(t.createdAt),
  authorIdx: index('idx_forum_posts_author').on(t.authorId),
  sectionIdx: index('idx_forum_posts_section').on(t.section),
  uniqueRequest: uniqueIndex('uq_forum_post_author_request').on(t.authorId, t.requestKey),
}));

export const reactions = table('forum_reactions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  postId: integer('post_id').notNull(),
  userId: integer('user_id').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  uniqueReaction: uniqueIndex('uq_forum_reaction_user_post').on(t.postId, t.userId),
  userIdx: index('idx_forum_reactions_user_post').on(t.userId, t.postId),
}));

export const bookmarks = table('forum_bookmarks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  postId: integer('post_id').notNull(),
  userId: integer('user_id').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  uniqueBookmark: uniqueIndex('uq_forum_bookmark_user_post').on(t.postId, t.userId),
  userCreatedIdx: index('idx_forum_bookmarks_user_created').on(t.userId, t.createdAt),
}));

export const comments = table('forum_comments', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  postId: integer('post_id').notNull(),
  authorId: integer('author_id').notNull(),
  parentId: integer('parent_id'),
  body: text('body').notNull(),
  requestKey: text('request_key').notNull(),
  deletedAt: integer('deleted_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  postCreatedIdx: index('idx_forum_comments_post_created').on(t.postId, t.createdAt, t.id),
  parentIdx: index('idx_forum_comments_parent').on(t.parentId),
  uniqueRequest: uniqueIndex('uq_forum_comment_author_request').on(t.authorId, t.requestKey),
}));

export const reports = table('forum_reports', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  reporterId: integer('reporter_id').notNull(),
  targetType: text('target_type').notNull(),
  targetId: integer('target_id').notNull(),
  reason: text('reason').notNull(),
  targetText: text('target_text').notNull(),
  status: text('status').notNull().default('pending'),
  resolution: text('resolution'),
  resolvedBy: integer('resolved_by'),
  resolvedReason: text('resolved_reason'),
  resolvedAt: integer('resolved_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  uniqueReport: uniqueIndex('uq_forum_report_user_target').on(t.reporterId, t.targetType, t.targetId),
  createdIdx: index('idx_forum_reports_created').on(t.createdAt),
  statusCreatedIdx: index('idx_forum_reports_status_created').on(t.status, t.createdAt),
}));

export const notifications = table('forum_notifications', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  recipientId: integer('recipient_id').notNull(),
  actorId: integer('actor_id'),
  type: text('type').notNull(),
  sourceKey: text('source_key').notNull(),
  targetType: text('target_type'),
  targetId: integer('target_id'),
  title: text('title').notNull(),
  body: text('body'),
  readAt: integer('read_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  uniqueEvent: uniqueIndex('uq_forum_notification_event').on(t.recipientId, t.type, t.sourceKey),
  recipientCreatedIdx: index('idx_forum_notifications_recipient_created').on(t.recipientId, t.createdAt),
  recipientUnreadIdx: index('idx_forum_notifications_recipient_unread').on(t.recipientId, t.readAt),
}));

export const hashtags = table('forum_hashtags', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  useCount: integer('use_count').notNull().default(0),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  nameUnique: uniqueIndex('uq_forum_hashtag_name').on(t.name),
  useCountIdx: index('idx_forum_hashtags_count').on(t.useCount),
}));

export const postHashtags = table('forum_post_hashtags', {
  postId: integer('post_id').notNull(),
  hashtagId: integer('hashtag_id').notNull(),
}, (t) => ({
  uniquePostHashtag: uniqueIndex('uq_forum_post_hashtag').on(t.postId, t.hashtagId),
  postIdx: index('idx_forum_post_hashtags_post').on(t.postId),
  hashtagIdx: index('idx_forum_post_hashtags_tag').on(t.hashtagId),
}));

export const pollOptions = table('forum_poll_options', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  postId: integer('post_id').notNull(),
  text: text('text').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
}, (t) => ({
  postIdx: index('idx_forum_poll_options_post').on(t.postId),
}));

export const pollVotes = table('forum_poll_votes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  postId: integer('post_id').notNull(),
  optionId: integer('option_id').notNull(),
  userId: integer('user_id').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  uniqueVote: uniqueIndex('uq_forum_poll_vote_user_post').on(t.postId, t.userId),
  postIdx: index('idx_forum_poll_votes_post').on(t.postId),
  optionIdx: index('idx_forum_poll_votes_option').on(t.optionId),
}));

export const studyMaterials = table('forum_study_materials', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  title: text('title').notNull(),
  category: text('category'),
  keywords: text('keywords').notNull().default(''),
  content: text('content').notNull(),
  status: text('status').notNull().default('pending'),
  authorId: integer('author_id').notNull(),
  reviewedBy: integer('reviewed_by'),
  reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  statusCreatedIdx: index('idx_forum_study_materials_status_created').on(t.status, t.createdAt),
  categoryIdx: index('idx_forum_study_materials_category').on(t.category),
}));
