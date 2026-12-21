import {randomUUID} from 'node:crypto';
import type {Database} from './database';
import type {ActivityCounts} from '../src/types';
import {clearUnearnedFeaturedAchievement} from './progression';
export async function seedDemoActivity(db: Database, userId: string, quarter: string, counts: ActivityCounts) {
  const [year, part] = quarter.split('-Q'),
    month = String((Number(part) - 1) * 3 + 1).padStart(2, '0');
  const gymId = 'gym-theclimb-gangnam';
  const recordPrefix = `demo-record-${userId}-${quarter}-`;
  await db
    .prepare('DELETE FROM climbingVisits WHERE userId=? AND id LIKE ? AND meetupId IS NULL')
    .run(userId, recordPrefix + '%');
  const n = Math.min(90, Math.max(counts.participation, counts.red + counts.pink + counts.purple > 0 ? 1 : 0));
  let first = '';
  for (let index = 0; index < n; index++) {
    const id = recordPrefix + index;
    if (index === 0) first = id;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, index + 1)).toISOString().slice(0, 10);
    await db
      .prepare(
        'INSERT INTO climbingVisits(id,userId,gymId,visitedOn,note,requestId,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?)'
      )
      .run(id, userId, gymId, date, '', randomUUID(), date, date);
  }
  for (const name of ['red', 'pink', 'purple'] as const) {
    if (!counts[name]) continue;
    const gradeId = `fixture-${name}`;
    await db
      .prepare(
        'INSERT INTO gymGrades(id,gymId,name,color,createdAt,sortOrder) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING'
      )
      .run(gradeId, gymId, name, {red: '#d85c5b', pink: '#de88b0', purple: '#8b63b5'}[name], `${year}-${month}-01`, 1);
    await db.prepare('INSERT INTO visitSends(visitId,gradeId,count) VALUES(?,?,?)').run(first, gradeId, counts[name]);
  }

  const prefix = `demo-meetup-${userId}-${quarter}-`;
  await db
    .prepare('DELETE FROM climbingVisits WHERE meetupId IN (SELECT id FROM meetups WHERE id LIKE ?)')
    .run(prefix + '%');
  await db.prepare('DELETE FROM meetups WHERE id LIKE ?').run(prefix + '%');
  const other = await db.prepare('SELECT id FROM users WHERE id<>? ORDER BY id LIMIT 1').get(userId);
  for (let i = 0; i < Math.max(counts.hosted, counts.attended); i++) {
    const id = prefix + i;
    const creatorId = i < counts.hosted ? userId : String(other?.id ?? userId);
    await db
      .prepare(
        "INSERT INTO meetups(id,creatorId,title,description,category,gymId,scheduledOn,status,requestId,intentHash,createdAt) VALUES(?,?,?,'','bouldering',?,?,'finished',?,'',?)"
      )
      .run(id, creatorId, '데모 번개', gymId, `${year}-${month}-01`, randomUUID(), `${year}-${month}-01`);
    if (creatorId !== userId || i >= counts.attended)
      await db
        .prepare('INSERT INTO meetupParticipants(meetupId,userId,attended,joinedAt) VALUES(?,?,0,?)')
        .run(id, creatorId, `${year}-${month}-01`);
    if (i < counts.attended) {
      await db
        .prepare('INSERT INTO meetupParticipants(meetupId,userId,attended,joinedAt) VALUES(?,?,1,?)')
        .run(id, userId, `${year}-${month}-01`);
      const date = `${year}-${month}-01`;
      await db
        .prepare(
          'INSERT INTO climbingVisits(id,userId,gymId,visitedOn,note,requestId,createdAt,updatedAt,meetupId) VALUES(?,?,?,?,?,?,?,?,?)'
        )
        .run(randomUUID(), userId, gymId, date, '', randomUUID(), date, date, id);
    }
  }
  await clearUnearnedFeaturedAchievement(db, userId);
}
