import {createHash, randomUUID} from 'node:crypto';
import type {Database} from './database';
import {ApiError} from './errors';
import type {Meetup, MeetupDetail} from '../src/types/meetups';
import type {Visit} from '../src/types/climbing';
import {gymIdentity} from '../src/consts/gym-identity';
import {gymBrand} from '../src/consts/gym-brands';

export function meetupHash(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
export async function meetupRow(db: Database, id: string) {
  const row = await db.prepare('SELECT * FROM meetups WHERE id=?').get(id);
  if (!row) throw new ApiError(404, '번개를 찾을 수 없습니다.');
  return row;
}
export async function requireMeetupCreator(db: Database, id: string, userId: string) {
  const row = await meetupRow(db, id);
  if (row.creatorId !== userId) throw new ApiError(403, '생성자만 번개를 종료하거나 사진을 등록할 수 있습니다.');
  return row;
}
const select = `SELECT m.id,m.creatorId,u.nickname AS creatorName,m.title,m.description,m.category,m.gymId,g.name AS gymName,m.scheduledOn,m.status,m.createdAt,
 (SELECT COUNT(*) FROM meetupParticipants p WHERE p.meetupId=m.id) AS participantCount,
 EXISTS(SELECT 1 FROM meetupParticipants p WHERE p.meetupId=m.id AND p.userId=?) AS joined
 FROM meetups m JOIN users u ON u.id=m.creatorId JOIN gyms g ON g.id=m.gymId`;
export async function meetupList(db: Database, userId: string, page: number) {
  const total = Number((await db.prepare('SELECT COUNT(*) AS total FROM meetups').get())!.total),
    pageSize = 12;
  const current = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
  const rows = await db
    .prepare(`${select} ORDER BY m.scheduledOn DESC,m.createdAt DESC,m.id DESC LIMIT ? OFFSET ?`)
    .all(userId, pageSize, (current - 1) * pageSize);
  return {
    items: rows.map(row => ({
      ...row,
      joined: Boolean(row.joined),
      participantCount: Number(row.participantCount),
    })) as unknown as Meetup[],
    total,
    page: current,
    pageSize,
  };
}
export async function meetupDetail(db: Database, id: string, userId: string): Promise<MeetupDetail> {
  const row = await db.prepare(`${select} WHERE m.id=?`).get(userId, id);
  if (!row) throw new ApiError(404, '번개를 찾을 수 없습니다.');
  const participants = await db
    .prepare(
      'SELECT p.userId,u.nickname,p.attended FROM meetupParticipants p JOIN users u ON u.id=p.userId WHERE p.meetupId=? ORDER BY p.joinedAt,p.userId'
    )
    .all(id);
  const photos = await db.prepare('SELECT imageUrl FROM meetupPhotos WHERE meetupId=? ORDER BY sortOrder').all(id);
  const uploads =
    row.creatorId === userId
      ? await db.prepare('SELECT imageUrl FROM meetupUploads WHERE meetupId=? ORDER BY imageUrl').all(id)
      : [];
  const grades = await db
    .prepare('SELECT id,gymId,name,color FROM gymGrades WHERE gymId=? ORDER BY sortOrder,createdAt,id')
    .all(String(row.gymId));
  const own = await db
    .prepare(
      'SELECT v.*,g.name AS gymName FROM climbingVisits v JOIN gyms g ON g.id=v.gymId WHERE v.meetupId=? AND v.userId=?'
    )
    .get(id, userId);
  let myVisit: Visit | null = null;
  if (own) {
    const sends = await db
      .prepare(
        'SELECT s.gradeId,s.count,d.id,d.gymId,d.name,d.color FROM visitSends s JOIN gymGrades d ON d.id=s.gradeId WHERE s.visitId=? ORDER BY d.sortOrder,d.id'
      )
      .all(String(own.id));
    myVisit = {...own, sends, meetupTitle: String(row.title), category: row.category} as unknown as Visit;
  }
  return {
    ...row,
    joined: Boolean(row.joined),
    participantCount: Number(row.participantCount),
    participants: participants.map(p => ({...p, attended: p.attended === null ? null : Boolean(p.attended)})),
    photos: photos.map(p => String(p.imageUrl)),
    uploadedPhotos: uploads.map(p => String(p.imageUrl)),
    grades,
    myVisit,
  } as unknown as MeetupDetail;
}
export async function resolveMeetupGym(db: Database, gymId: string | null, gymName: string, actorId: string) {
  if (gymId) {
    if (!(await db.prepare('SELECT id FROM gyms WHERE id=?').get(gymId)))
      throw new ApiError(400, '등록된 암장을 선택해주세요.');
    return gymId;
  }
  const name = gymName.trim();
  if (!name) throw new ApiError(400, '암장을 선택하거나 이름을 입력해주세요.');
  const existing = await db.prepare('SELECT id FROM gyms WHERE lower(trim(name))=lower(?) ORDER BY id').all(name);
  if (existing.length > 1)
    throw new ApiError(400, '같은 이름의 암장이 여러 곳입니다. 등록된 암장에서 지점을 선택해주세요.');
  if (existing.length === 1) return String(existing[0].id);
  const id = randomUUID(),
    identity = gymIdentity({name});
  await db
    .prepare('INSERT INTO gyms(id,name,brandName,branchName,address,createdBy,createdAt) VALUES(?,?,?,?,?,?,?)')
    .run(id, name, identity.brandName, identity.branchName, '', actorId, new Date().toISOString());
  for (const [index, grade] of (gymBrand(identity.brandName)?.grades ?? []).entries())
    await db
      .prepare('INSERT INTO gymGrades(id,gymId,name,color,sortOrder,createdBy,createdAt) VALUES(?,?,?,?,?,?,?)')
      .run(randomUUID(), id, grade.name, grade.color, index, actorId, new Date().toISOString());
  return id;
}
