import { db } from 'sdk';
import { asc } from 'sdk/db';
import { prefixes } from '../schema.js';
import { getUserId } from '../lib/forum.js';

export default async function (_input, ctx) {
  await getUserId(ctx);
  const rows = await db.select().from(prefixes)
    .orderBy(asc(prefixes.sortOrder), asc(prefixes.id)).all();
  return rows.map((row) => ({ ...row, active: Boolean(row.active) }));
}
