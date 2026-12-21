import {randomBytes, randomUUID} from 'node:crypto';
import request from 'supertest';
import sharp from 'sharp';
import {expect, it} from 'vitest';
import {createApp} from '../server/app';
import {hashToken} from '../server/auth';
import {openDatabase} from '../server/db';
import {openPostgresTestDatabase} from './postgres-test-db';
import {getAchievements, getTitleBoard} from '../server/progression';

it.each(['sqlite', 'postgres'])(
  'protects uploads, direct gym input, completion and category conflicts (%s)',
  async backend => {
    const db = backend === 'postgres' ? await openPostgresTestDatabase() : openDatabase(':memory:');
    const origin = 'http://localhost:4173',
      images = new Map<string, Buffer>();
    const app = createApp({
      db,
      origin,
      secureCookies: false,
      trustProxy: false,
      imageStorage: {
        put: async (key, bytes) => {
          images.set(key, bytes);
        },
        get: async key => images.get(key)!,
      },
    });
    async function member(name: string, status: string) {
      const id = randomUUID(),
        token = randomBytes(32).toString('hex');
      await db
        .prepare('INSERT INTO users(id,username,passwordHash,nickname,role,status,createdAt) VALUES(?,?,?,?,?,?,?)')
        .run(id, name, 'unused', name, 'member', status, new Date().toISOString());
      await db
        .prepare('INSERT INTO sessions(tokenHash,userId,expiresAt) VALUES(?,?,?)')
        .run(hashToken(token), id, Date.now() + 60000);
      return {id, cookie: `krew_session=${token}`};
    }
    try {
      const host = await member('host', 'approved'),
        other = await member('other', 'approved'),
        pending = await member('pending', 'pending');
      const input = {
        title: '리드 번개',
        description: '',
        gymId: null,
        gymName: '새 리드 암장',
        scheduledOn: '2026-01-01',
        category: 'lead',
        requestId: randomUUID(),
        allowDuplicate: false,
      };
      expect((await request(app).get('/api/meetups')).status).toBe(401);
      expect((await request(app).get('/api/meetups').set('Cookie', pending.cookie)).status).toBe(403);
      const [a, b] = await Promise.all(
        [host, other].map(p =>
          request(app)
            .post('/api/meetups')
            .set('Cookie', p.cookie)
            .set('Origin', origin)
            .send({...input, requestId: randomUUID()})
        )
      );
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      const created = a.status === 201 ? a : b,
        owner = a.status === 201 ? host : other,
        guest = a.status === 201 ? other : host;
      const id = created.body.meetup.id,
        gymId = created.body.meetup.gymId;
      expect(created.body.meetup.gymName).toBe('새 리드 암장');
      expect((await db.prepare('SELECT COUNT(*) AS total FROM gyms WHERE name=?').get(input.gymName))!.total).toBe(1);
      expect(
        (
          await request(app)
            .post('/api/meetups')
            .set('Cookie', guest.cookie)
            .set('Origin', origin)
            .send({...input, category: 'bouldering', requestId: randomUUID()})
        ).status
      ).toBe(201);
      const upload = (cookie: string, type: string, body: Buffer) =>
        request(app)
          .post(`/api/meetups/${id}/images`)
          .set('Cookie', cookie)
          .set('Origin', origin)
          .set('Content-Type', type)
          .send(body);
      expect((await upload(guest.cookie, 'image/png', Buffer.from('bad'))).status).toBe(403);
      expect((await upload(owner.cookie, 'image/svg+xml', Buffer.from('<svg/>'))).status).toBe(415);
      expect((await upload(owner.cookie, 'image/png', Buffer.from('bad'))).status).toBe(400);
      const png = await sharp({create: {width: 10, height: 10, channels: 3, background: '#89a04b'}})
        .png()
        .toBuffer();
      const uploaded = await upload(owner.cookie, 'image/png', png);
      expect(uploaded.status).toBe(201);
      expect(images.size).toBe(1);
      for (let i = 1; i < 10; i++) {
        const next = await sharp({create: {width: 10, height: 10, channels: 3, background: {r: i * 20, g: 100, b: 50}}})
          .png()
          .toBuffer();
        expect((await upload(owner.cookie, 'image/png', next)).status).toBe(201);
      }
      const extra = await sharp({create: {width: 10, height: 10, channels: 3, background: '#ffffff'}})
        .png()
        .toBuffer();
      expect((await upload(owner.cookie, 'image/png', extra)).status).toBe(400);
      expect(images.size).toBe(10);
      expect((await upload(owner.cookie, 'image/png', png)).status).toBe(201);
      const ownDetail = await request(app).get(`/api/meetups/${id}`).set('Cookie', owner.cookie);
      expect(ownDetail.body.meetup.uploadedPhotos).toHaveLength(10);
      expect(
        (await request(app).get(`/api/meetups/${id}`).set('Cookie', guest.cookie)).body.meetup.uploadedPhotos
      ).toEqual([]);

      expect((await request(app).get(uploaded.body.imageUrl).set('Cookie', guest.cookie)).status).toBe(200);
      expect((await request(app).get(uploaded.body.imageUrl)).status).toBe(401);
      const completion = {attendance: [{userId: owner.id, attended: true}], photos: [uploaded.body.imageUrl]};
      expect(
        (
          await request(app)
            .post(`/api/meetups/${id}/finish`)
            .set('Cookie', owner.cookie)
            .set('Origin', origin)
            .send({...completion, photos: []})
        ).status
      ).toBe(400);
      const finish = () =>
        request(app)
          .post(`/api/meetups/${id}/finish`)
          .set('Cookie', owner.cookie)
          .set('Origin', origin)
          .send(completion);
      const responses = await Promise.all([finish(), finish()]);
      expect(responses.map(r => r.status)).toEqual([200, 200]);
      expect((await db.prepare('SELECT COUNT(*) AS total FROM climbingVisits WHERE meetupId=?').get(id))!.total).toBe(
        1
      );
      expect((await upload(owner.cookie, 'image/png', png)).status).toBe(409);
      expect(
        (
          await request(app)
            .post(`/api/meetups/${id}/finish`)
            .set('Cookie', owner.cookie)
            .set('Origin', origin)
            .send({...completion, attendance: [{userId: owner.id, attended: false}]})
        ).status
      ).toBe(409);
      expect(
        (
          await request(app)
            .put(`/api/meetups/${id}/result`)
            .set('Cookie', owner.cookie)
            .set('Origin', origin)
            .send({sends: [{gradeId: 'climb-purple', count: 50}]})
        ).status
      ).toBe(400);
      expect(
        (
          await request(app)
            .put(`/api/meetups/${id}/result`)
            .set('Cookie', owner.cookie)
            .set('Origin', origin)
            .send({sends: []})
        ).status
      ).toBe(200);
      const future = await request(app)
        .post('/api/meetups')
        .set('Cookie', owner.cookie)
        .set('Origin', origin)
        .send({...input, gymId, gymName: '', scheduledOn: '2099-01-01', requestId: randomUUID()});
      await db
        .prepare('INSERT INTO meetupUploads(meetupId,imageUrl) VALUES(?,?)')
        .run(future.body.meetup.id, uploaded.body.imageUrl);
      expect(
        (
          await request(app)
            .post(`/api/meetups/${future.body.meetup.id}/finish`)
            .set('Cookie', owner.cookie)
            .set('Origin', origin)
            .send(completion)
        ).status
      ).toBe(400);
    } finally {
      await db.close();
    }
  },
  30000
);

it.each(['sqlite', 'postgres'])(
  'deduplicates daily visits, sums branch colors and ignores all legacy activity counters (%s)',
  async backend => {
    const db = backend === 'postgres' ? await openPostgresTestDatabase() : openDatabase(':memory:');
    try {
      const id = randomUUID();
      await db
        .prepare('INSERT INTO users(id,username,passwordHash,nickname,role,status,createdAt) VALUES(?,?,?,?,?,?,?)')
        .run(id, 'climber', 'unused', '클라이머', 'member', 'approved', '2026-01-01');
      for (const metric of ['participation', 'red', 'pink', 'purple', 'hosted', 'attended'])
        await db
          .prepare('INSERT INTO activityStats(userId,quarter,metric,value) VALUES(?,?,?,?)')
          .run(id, '2026-Q1', metric, 999);
      for (const [gymId, name, brand] of [
        ['branch-a', '더클라임 A', '더클라임'],
        ['branch-b', '더클라임 B', '더클라임'],
        ['other-brand', '클라이밍파크 A', '클라이밍파크'],
      ]) {
        await db
          .prepare('INSERT INTO gyms(id,name,brandName,branchName,address,createdAt) VALUES(?,?,?,?,?,?)')
          .run(gymId, name, brand, 'A', '', '2026-01-01');
        for (const [index, color] of (gymId === 'branch-b'
          ? ['빨강색', '핑크색', '퍼플']
          : ['red', '분홍', '보라색']
        ).entries())
          await db
            .prepare('INSERT INTO gymGrades(id,gymId,name,color,createdAt,sortOrder) VALUES(?,?,?,?,?,?)')
            .run(`${gymId}-${index}`, gymId, color, '#888888', '2026-01-01', index);
      }
      for (const [gymId, date, count] of [
        ['branch-a', '2026-03-31', 20],
        ['branch-a', '2026-03-31', 30],
        ['branch-b', '2026-03-31', 1],
        ['other-brand', '2026-03-31', 100],
        ['branch-a', '2026-04-01', 2],
      ] as const) {
        const visit = randomUUID();
        await db
          .prepare(
            'INSERT INTO climbingVisits(id,userId,gymId,visitedOn,requestId,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)'
          )
          .run(visit, id, gymId, date, randomUUID(), date, date);
        for (const index of [0, 1, 2])
          await db
            .prepare('INSERT INTO visitSends(visitId,gradeId,count) VALUES(?,?,?)')
            .run(visit, `${gymId}-${index}`, count);
      }
      const board = await getTitleBoard(db, '2026-Q1');
      expect(board.categories.find(c => c.id === 'participation')!.standings[0].value).toBe(3);
      for (const metric of ['red', 'pink', 'purple'])
        expect(board.categories.find(c => c.id === metric)!.standings[0].value).toBe(51);
      for (const metric of ['hosted', 'attended'])
        expect(board.categories.find(c => c.id === metric)!.standings).toEqual([]);
      const achievements = await getAchievements(db, id);
      for (const color of ['red', 'pink', 'purple'])
        expect(achievements.achievements.find(a => a.id === `theclimb-${color}-50`)).toMatchObject({
          earned: true,
          progress: 53,
        });
      expect(
        (await getTitleBoard(db, '2026-Q2')).categories.find(c => c.id === 'participation')!.standings[0].value
      ).toBe(1);
    } finally {
      await db.close();
    }
  },
  30000
);
