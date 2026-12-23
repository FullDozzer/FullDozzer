import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { publicProfiles } from '../schema.js';
import { enforceRateLimit, getUserId, requireInputObject } from '../lib/forum.js';

const DATA_URL_PATTERN = /^data:image\/(jpeg|png|webp);base64,([a-zA-Z0-9+/=\r\n]+)$/;

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  await enforceRateLimit('avatar-upload', userId, 10);
  const dataUrl = typeof input.dataUrl === 'string' ? input.dataUrl : '';
  const match = DATA_URL_PATTERN.exec(dataUrl);
  if (!match) {
    throw new EndpointError('Допустимые форматы аватара: JPEG, PNG или WebP.', { code: 'INVALID_AVATAR_FORMAT' });
  }
  if (dataUrl.length > 150_000) {
    throw new EndpointError('Аватар слишком большой после сжатия. Выберите фото поменьше.', { code: 'AVATAR_TOO_LARGE' });
  }
  await db.update(publicProfiles).set({ avatarUrl: dataUrl })
    .where(eq(publicProfiles.userId, userId)).run();
  return { avatarUrl: dataUrl };
}
