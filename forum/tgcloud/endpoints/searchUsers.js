import { db, EndpointError } from 'sdk';
import { asc, inArray, like, or } from 'sdk/db';
import { publicProfiles, roleAssignments } from '../schema.js';
import {
  getPrefixesForUsers,
  getUserId,
  requireInputObject,
  requireRole,
} from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  await requireRole(actorId, ['owner', 'admin', 'moderator']);
  const query = typeof input.query === 'string' ? input.query.trim().replace(/^@/, '') : '';
  if (query.length < 2 || query.length > 40) {
    throw new EndpointError('Введите от 2 до 40 символов для поиска.', { code: 'INVALID_SEARCH' });
  }

  const pattern = `%${query}%`;
  const matches = await db.select({
    userId: publicProfiles.userId,
    username: publicProfiles.username,
    displayName: publicProfiles.displayName,
  }).from(publicProfiles)
    .where(or(
      like(publicProfiles.username, pattern),
      like(publicProfiles.displayName, pattern),
    ))
    .orderBy(asc(publicProfiles.username))
    .limit(20)
    .all();
  if (matches.length === 0) return [];

  const userIds = matches.map((user) => user.userId);
  const [roles, prefixMap] = await Promise.all([
    db.select().from(roleAssignments)
      .where(inArray(roleAssignments.userId, userIds)).all(),
    getPrefixesForUsers(userIds),
  ]);
  const roleByUserId = new Map(roles.map((role) => [role.userId, role.role]));

  return matches.map((user) => ({
    ...user,
    role: roleByUserId.get(user.userId) || 'member',
    prefixes: prefixMap.get(user.userId) || [],
  }));
}
