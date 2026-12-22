import { db } from 'sdk';
import { eq } from 'sdk/db';
import { profiles } from '../schema.js';

export default async function (_input, ctx) {
  const user = ctx.initData.user;
  const profile = await db.select().from(profiles)
    .where(eq(profiles.telegramId, user.id))
    .get();

  if (profile) return { registered: true, profile };

  return {
    registered: false,
    telegram: {
      id: user.id,
      username: user.username ?? null,
      firstName: user.first_name ?? '',
      lastName: user.last_name ?? '',
      photoUrl: user.photo_url ?? null,
    },
  };
}
