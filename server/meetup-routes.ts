import {randomUUID} from 'node:crypto';
import express, {type Express} from 'express';
import {z} from 'zod';
import type {Database} from './database';
import {transaction} from './database';
import type {BoardAuthorization} from './board-auth';
import {clearUnearnedFeaturedAchievement} from './progression';
import {ApiError} from './errors';
import {localImageStorage, prepareImage, type ImageStorage} from './image-storage';
import {meetupDetail, meetupHash, meetupList, meetupRow, requireMeetupCreator, resolveMeetupGym} from './meetups';
import {MAX_MEETUP_PARTICIPANTS, MAX_MEETUP_PHOTOS, SIMILAR_MEETUP_WARNING} from '../src/consts/meetups';
import {climbingToday} from '../src/utils/climbing-date';
import type {KakaoIntegration} from './kakao';
import type {CalendarAction} from '../src/types/kakao';
const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(value => {
    const d = new Date(value + 'T00:00:00Z');
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
  }, '올바른 날짜를 입력해주세요.');
const meetupSendsSchema = z
  .array(z.object({gradeId: z.string().min(1).max(100), count: z.number().int().min(1).max(999)}).strict())
  .max(40)
  .refine(sends => new Set(sends.map(s => s.gradeId)).size === sends.length, '같은 난이도는 한 번만 입력해주세요.');
export function registerMeetupRoutes(
  app: Express,
  db: Database,
  auth: BoardAuthorization,
  uploadsDir: string,
  calendar: KakaoIntegration,
  imageStorage: ImageStorage = localImageStorage(uploadsDir)
) {
  app.get('/api/meetups', async (req, res) => {
    const user = await auth.member(req);
    res.json(
      await meetupList(
        db,
        user.id,
        z.coerce
          .number()
          .int()
          .min(1)
          .parse(req.query.page ?? 1)
      )
    );
  });
  app.get('/api/meetups/:id', async (req, res) =>
    res.json({meetup: await meetupDetail(db, String(req.params.id), (await auth.member(req)).id)})
  );
  app.post('/api/meetups', async (req, res) => {
    const user = await auth.member(req);
    const input = z
      .object({
        title: z.string().trim().min(1).max(100),
        description: z.string().trim().max(2000),
        gymId: z.string().min(1).max(100).nullable(),
        gymName: z.string().trim().max(100),
        category: z.enum(['bouldering', 'lead']),
        scheduledOn: calendarDate,
        requestId: z.string().uuid(),
        allowDuplicate: z.boolean(),
      })
      .strict()
      .parse(req.body);
    const intentHash = meetupHash({
      title: input.title,
      description: input.description,
      gymId: input.gymId,
      gymName: input.gymName,
      category: input.category,
      scheduledOn: input.scheduledOn,
    });
    let created = false;
    const id = await transaction(db, async () => {
      await auth.member(req);
      const previous = await db
        .prepare('SELECT id,intentHash FROM meetups WHERE creatorId=? AND requestId=?')
        .get(user.id, input.requestId);
      if (previous) {
        if (previous.intentHash !== intentHash)
          throw new ApiError(409, '이미 처리된 생성 요청입니다. 목록을 확인해주세요.');
        return String(previous.id);
      }
      if (
        !input.allowDuplicate &&
        (await db
          .prepare('SELECT id FROM meetups WHERE scheduledOn=? AND category=? LIMIT 1')
          .get(input.scheduledOn, input.category))
      )
        throw new ApiError(409, SIMILAR_MEETUP_WARNING);
      const gymId = await resolveMeetupGym(db, input.gymId, input.gymName, user.id),
        id = randomUUID(),
        now = new Date().toISOString();
      await db
        .prepare(
          'INSERT INTO meetups(id,creatorId,title,description,category,gymId,scheduledOn,requestId,intentHash,createdAt) VALUES(?,?,?,?,?,?,?,?,?,?)'
        )
        .run(
          id,
          user.id,
          input.title,
          input.description,
          input.category,
          gymId,
          input.scheduledOn,
          input.requestId,
          intentHash,
          now
        );
      await db.prepare('INSERT INTO meetupParticipants(meetupId,userId,joinedAt) VALUES(?,?,?)').run(id, user.id, now);
      await auth.audit(user.id, id, 'meetup.create', {...input, gymId});
      created = true;
      return id;
    });
    res.status(created ? 201 : 200).json({meetup: await meetupDetail(db, id, user.id)});
  });
  for (const method of ['put', 'delete'] as const)
    app[method]('/api/meetups/:id/participation', async (req, res) => {
      const user = await auth.member(req),
        id = String(req.params.id);
      const addToCalendar =
        method === 'put' &&
        z
          .object({addToCalendar: z.boolean().default(false)})
          .strict()
          .parse(req.body ?? {}).addToCalendar;
      await transaction(db, async () => {
        await auth.member(req);
        const row = await meetupRow(db, id);
        if (row.status !== 'open') throw new ApiError(409, '종료된 번개의 참여자는 변경할 수 없습니다.');
        if (method === 'delete' && row.creatorId === user.id)
          throw new ApiError(400, '생성자는 참여를 취소할 수 없습니다.');
        if (method === 'put') {
          const current = await db.prepare('SELECT userId FROM meetupParticipants WHERE meetupId=?').all(id);
          if (!current.some(p => p.userId === user.id) && current.length >= MAX_MEETUP_PARTICIPANTS)
            throw new ApiError(400, `참여자는 최대 ${MAX_MEETUP_PARTICIPANTS}명까지 가능합니다.`);
        }
        if (method === 'put')
          await db
            .prepare(
              'INSERT INTO meetupParticipants(meetupId,userId,joinedAt) VALUES(?,?,?) ON CONFLICT(meetupId,userId) DO NOTHING'
            )
            .run(id, user.id, new Date().toISOString());
        else await db.prepare('DELETE FROM meetupParticipants WHERE meetupId=? AND userId=?').run(id, user.id);
      });
      let calendarResult: CalendarAction | null = null;
      if (method === 'delete' || addToCalendar) {
        try {
          calendarResult = await calendar[method === 'delete' ? 'remove' : 'add'](id, user.id);
        } catch {
          calendarResult = {
            status: 'failed',
            message: '참여 상태는 저장했지만 톡캘린더 처리를 완료하지 못했어요. 등록 상태를 확인해주세요.',
          };
        }
      }
      res.json({meetup: await meetupDetail(db, id, user.id), calendar: calendarResult});
    });
  const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
  app.post(
    '/api/meetups/:id/images',
    async (req, _res, next) => {
      const user = await auth.member(req),
        row = await requireMeetupCreator(db, String(req.params.id), user.id);
      if (row.status !== 'open') throw new ApiError(409, '종료된 번개에는 사진을 추가할 수 없습니다.');
      if (!imageTypes.includes(req.get('Content-Type')?.split(';')[0] ?? ''))
        throw new ApiError(415, 'JPG, PNG, WebP 이미지를 선택해주세요.');
      next();
    },
    express.raw({type: imageTypes, limit: 4 * 1024 * 1024, inflate: false}),
    async (req, res) => {
      const user = await auth.member(req),
        id = String(req.params.id),
        image = await prepareImage(req.body),
        imageUrl = `/api/market/images/${image.filename}`;
      await transaction(db, async () => {
        await auth.member(req);
        const row = await requireMeetupCreator(db, id, user.id);
        if (row.status !== 'open') throw new ApiError(409, '이미 종료된 번개입니다.');
        const uploads = await db.prepare('SELECT imageUrl FROM meetupUploads WHERE meetupId=?').all(id);
        if (uploads.some(upload => upload.imageUrl === imageUrl)) return;
        if (uploads.length >= MAX_MEETUP_PHOTOS)
          throw new ApiError(
            400,
            `사진은 번개당 최대 ${MAX_MEETUP_PHOTOS}장까지 업로드할 수 있어요. 업로드한 사진에서 선택해주세요.`
          );
        await imageStorage.put(image.filename, image.bytes);

        await db
          .prepare('INSERT INTO meetupUploads(meetupId,imageUrl) VALUES(?,?) ON CONFLICT(meetupId,imageUrl) DO NOTHING')
          .run(id, imageUrl);
      });
      res.status(201).json({imageUrl});
    }
  );
  app.post('/api/meetups/:id/finish', async (req, res) => {
    const user = await auth.member(req),
      id = String(req.params.id);
    const input = z
      .object({
        attendance: z
          .array(z.object({userId: z.string().uuid(), attended: z.boolean()}).strict())
          .min(1)
          .max(MAX_MEETUP_PARTICIPANTS)
          .refine(rows => new Set(rows.map(r => r.userId)).size === rows.length),
        photos: z
          .array(z.string().regex(/^\/api\/market\/images\/[a-f0-9]{64}\.webp$/))
          .min(1)
          .max(MAX_MEETUP_PHOTOS)
          .refine(rows => new Set(rows).size === rows.length),
      })
      .strict()
      .parse(req.body);
    const completionHash = meetupHash({
      attendance: [...input.attendance].sort((a, b) => a.userId.localeCompare(b.userId)),
      photos: input.photos,
    });
    await transaction(db, async () => {
      await auth.member(req);
      const row = await requireMeetupCreator(db, id, user.id);
      if (row.status === 'finished') {
        if (row.completionHash !== completionHash) throw new ApiError(409, '이미 종료 확정된 번개입니다.');
        return;
      }
      if (String(row.scheduledOn) > climbingToday()) throw new ApiError(400, '번개 날짜가 되어야 종료할 수 있습니다.');
      const roster = await db.prepare('SELECT userId FROM meetupParticipants WHERE meetupId=?').all(id);
      if (
        roster.length !== input.attendance.length ||
        roster.some(p => !input.attendance.some(a => a.userId === p.userId))
      )
        throw new ApiError(409, '참여자가 변경되었습니다. 새로고침 후 참석 여부를 확인해주세요.');
      const uploads = await db.prepare('SELECT imageUrl FROM meetupUploads WHERE meetupId=?').all(id);
      if (input.photos.some(url => !uploads.some(upload => upload.imageUrl === url)))
        throw new ApiError(400, '이 번개에 업로드한 사진을 선택해주세요.');
      const now = new Date().toISOString();
      for (const attendee of input.attendance) {
        await db
          .prepare('UPDATE meetupParticipants SET attended=? WHERE meetupId=? AND userId=?')
          .run(Number(attendee.attended), id, attendee.userId);
        if (attendee.attended)
          await db
            .prepare(
              'INSERT INTO climbingVisits(id,userId,gymId,visitedOn,note,requestId,createdAt,updatedAt,meetupId) VALUES(?,?,?,?,?,?,?,?,?)'
            )
            .run(
              randomUUID(),
              attendee.userId,
              String(row.gymId),
              String(row.scheduledOn),
              '',
              randomUUID(),
              now,
              now,
              id
            );
      }
      for (const [index, url] of input.photos.entries())
        await db.prepare('INSERT INTO meetupPhotos(meetupId,imageUrl,sortOrder) VALUES(?,?,?)').run(id, url, index);
      await db
        .prepare("UPDATE meetups SET status='finished',completionHash=?,finishedAt=? WHERE id=?")
        .run(completionHash, now, id);
      await auth.audit(user.id, id, 'meetup.finish', input);
    });
    res.json({meetup: await meetupDetail(db, id, user.id)});
  });
  app.put('/api/meetups/:id/result', async (req, res) => {
    const user = await auth.member(req),
      id = String(req.params.id),
      {sends} = z.object({sends: meetupSendsSchema}).strict().parse(req.body);
    await transaction(db, async () => {
      await auth.member(req);
      const row = await meetupRow(db, id),
        p = await db.prepare('SELECT attended FROM meetupParticipants WHERE meetupId=? AND userId=?').get(id, user.id);
      if (row.status !== 'finished' || Number(p?.attended) !== 1)
        throw new ApiError(403, '종료 후 참석이 확인된 회원만 완등 기록을 입력할 수 있습니다.');
      const grades = await db.prepare('SELECT id FROM gymGrades WHERE gymId=?').all(String(row.gymId));
      if (sends.some(s => !grades.some(g => g.id === s.gradeId)))
        throw new ApiError(400, '이 번개 암장의 난이도만 기록할 수 있습니다.');
      const visit = await db.prepare('SELECT id FROM climbingVisits WHERE meetupId=? AND userId=?').get(id, user.id);
      if (!visit) throw new ApiError(409, '참석 기록을 찾을 수 없습니다. 운영진에게 문의해주세요.');
      await db.prepare('DELETE FROM visitSends WHERE visitId=?').run(String(visit.id));
      for (const send of sends)
        await db
          .prepare('INSERT INTO visitSends(visitId,gradeId,count) VALUES(?,?,?)')
          .run(String(visit.id), send.gradeId, send.count);
      await db
        .prepare('UPDATE climbingVisits SET updatedAt=? WHERE id=?')
        .run(new Date().toISOString(), String(visit.id));
      await clearUnearnedFeaturedAchievement(db, user.id);
      await auth.audit(user.id, String(visit.id), 'meetup.result', sends);
    });
    res.json({meetup: await meetupDetail(db, id, user.id)});
  });
}
