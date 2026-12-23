import { db } from 'sdk';
import { eq } from 'sdk/db';
import { publicProfiles } from '../schema.js';
import { getUserId, requireInputObject } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  await db.update(publicProfiles).set({ avatarUrl: null })
    .where(eq(publicProfiles.userId, userId)).run();
  return { deleted: true };
}
