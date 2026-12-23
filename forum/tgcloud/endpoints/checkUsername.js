import { EndpointError, db } from 'sdk';
import { eq } from 'sdk/db';
import { publicProfiles } from '../schema.js';
import { getUserId, requireInputObject } from '../lib/forum.js';

const RESERVED = new Set(['admin', 'support', 'mellow', 'moderator', 'owner']);
const USERNAME_PATTERN = /^[a-zA-Z0-9_]+$/;

export default async function (input, ctx) {
  requireInputObject(input);
  await getUserId(ctx);

  const username = typeof input.username === 'string' ? input.username.trim().toLowerCase() : '';
  if (username.length < 3 || username.length > 24) {
    throw new EndpointError('Username должен содержать от 3 до 24 символов.', { code: 'INVALID_USERNAME' });
  }
  if (!USERNAME_PATTERN.test(username) || RESERVED.has(username)) {
    throw new EndpointError('Username содержит недопустимые символы или имя зарезервировано.', { code: 'INVALID_USERNAME' });
  }

  const existing = await db.select({ userId: publicProfiles.userId })
    .from(publicProfiles)
    .where(eq(publicProfiles.username, username))
    .get();
  return { available: !existing };
}
