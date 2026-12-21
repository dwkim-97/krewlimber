import {randomBytes, randomUUID} from 'node:crypto';
import request from 'supertest';
import {expect, it} from 'vitest';
import {createApp} from '../server/app';
import {hashToken} from '../server/auth';
import {openDatabase} from '../server/db';
import {openPostgresTestDatabase} from './postgres-test-db';
import {getAchievements, getTitleBoard} from '../server/progression';
import {SIMILAR_MEETUP_WARNING} from '../src/consts/meetups';

it.each(['sqlite', 'postgres'])(
  'runs meetups, attendance and record-derived progression (%s)',
  async backend => {
    const db = backend === 'postgres' ? await openPostgresTestDatabase() : openDatabase(':memory:');
    const origin = 'http://localhost:4173';
    const imageUrl = '/api/market/images/' + 'a'.repeat(64) + '.webp';
    const app = createApp({
      db,
      origin,
      secureCookies: false,
      trustProxy: false,
      imageStorage: {
        put: async () => {},
        get: async () => Buffer.from('image'),
      },
    });
    async function account(name: string) {
      const id = randomUUID(),
        token = randomBytes(32).toString('hex');
      await db
        .prepare('INSERT INTO users(id,username,passwordHash,nickname,role,status,createdAt) VALUES(?,?,?,?,?,?,?)')
        .run(id, name, 'unused', name, 'member', 'approved', new Date().toISOString());
      await db
        .prepare('INSERT INTO sessions(tokenHash,userId,expiresAt) VALUES(?,?,?)')
        .run(hashToken(token), id, Date.now() + 60000);
      return {id, cookie: `krew_session=${token}`};
    }
    try {
      const host = await account('host'),
        member = await account('member'),
        absent = await account('absent'),
        outsider = await account('outsider');
      const gymId = 'gym-theclimb-gangnam';
      await db
        .prepare('INSERT INTO gymGrades(id,gymId,name,color,createdAt,sortOrder) VALUES(?,?,?,?,?,?)')
        .run('meetup-red', gymId, '빨강', '#ff0000', '2026-01-01', 1);
      const input = {
        title: '함께 오르기',
        description: '가볍게 운동해요',
        gymId,
        gymName: '',
        category: 'bouldering',
        scheduledOn: '2026-01-01',
        requestId: randomUUID(),
        allowDuplicate: false,
      };
      const created = await request(app)
        .post('/api/meetups')
        .set('Cookie', host.cookie)
        .set('Origin', origin)
        .send(input);
      expect(created.status).toBe(201);
      const id = created.body.meetup.id;
      await db.prepare('INSERT INTO meetupUploads(meetupId,imageUrl) VALUES(?,?)').run(id, imageUrl);
      expect(created.body.meetup.participants).toHaveLength(1);
      expect(
        (await request(app).post('/api/meetups').set('Cookie', host.cookie).set('Origin', origin).send(input)).body
          .meetup.id
      ).toBe(id);
      const duplicate = {...input, requestId: randomUUID()};
      const warning = await request(app)
        .post('/api/meetups')
        .set('Cookie', member.cookie)
        .set('Origin', origin)
        .send(duplicate);
      expect(warning.status).toBe(409);
      expect(warning.body.error).toBe(SIMILAR_MEETUP_WARNING);
      expect(
        (
          await request(app)
            .post('/api/meetups')
            .set('Cookie', member.cookie)
            .set('Origin', origin)
            .send({...duplicate, allowDuplicate: true})
        ).status
      ).toBe(201);
      for (const person of [member, absent])
        expect(
          (
            await request(app)
              .put(`/api/meetups/${id}/participation`)
              .set('Cookie', person.cookie)
              .set('Origin', origin)
          ).status
        ).toBe(200);
      const completion = {
        attendance: [
          {userId: host.id, attended: true},
          {userId: member.id, attended: true},
          {userId: absent.id, attended: false},
        ],
        photos: [imageUrl],
      };
      expect(
        (
          await request(app)
            .post(`/api/meetups/${id}/finish`)
            .set('Cookie', member.cookie)
            .set('Origin', origin)
            .send(completion)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/meetups/${id}/finish`)
            .set('Cookie', host.cookie)
            .set('Origin', origin)
            .send({...completion, attendance: completion.attendance.slice(1)})
        ).status
      ).toBe(409);
      const finish = () =>
        request(app)
          .post(`/api/meetups/${id}/finish`)
          .set('Cookie', host.cookie)
          .set('Origin', origin)
          .send(completion);
      expect((await finish()).status).toBe(200);
      expect((await finish()).status).toBe(200);
      for (const person of [absent, outsider])
        expect(
          (
            await request(app)
              .put(`/api/meetups/${id}/result`)
              .set('Cookie', person.cookie)
              .set('Origin', origin)
              .send({sends: [{gradeId: 'meetup-red', count: 999}]})
          ).status
        ).toBe(403);
      expect(
        (
          await request(app)
            .put(`/api/meetups/${id}/participation`)
            .set('Cookie', outsider.cookie)
            .set('Origin', origin)
        ).status
      ).toBe(409);
      const save = () =>
        request(app)
          .put(`/api/meetups/${id}/result`)
          .set('Cookie', member.cookie)
          .set('Origin', origin)
          .send({sends: [{gradeId: 'meetup-red', count: 50}]});
      expect((await save()).status).toBe(200);
      expect((await save()).status).toBe(200);
      const visits = (await request(app).get('/api/me/climbing').set('Cookie', member.cookie)).body.visits;
      expect(visits).toHaveLength(1);
      expect(visits[0].sends[0].count).toBe(50);
      expect(
        (
          await request(app)
            .delete(`/api/me/climbing/${visits[0].id}`)
            .set('Cookie', member.cookie)
            .set('Origin', origin)
        ).status
      ).toBe(409);
      await db
        .prepare('INSERT INTO activityStats(userId,quarter,metric,value) VALUES(?,?,?,?)')
        .run(member.id, '2026-Q1', 'red', 999);
      const collection = await getAchievements(db, member.id);
      expect(collection.achievements.find(a => a.id === 'theclimb-red-50')).toMatchObject({earned: true, progress: 50});
      const own = await request(app).get('/api/me/climbing-summary').set('Cookie', member.cookie);
      expect(own.body.inputs).toMatchObject({visits: 1, sends: 50, gyms: 1});
      const visitInput = {
        requestId: randomUUID(),
        gymId,
        visitedOn: '2026-01-01',
        sends: [{gradeId: 'meetup-red', count: 3}],
      };
      expect(
        (
          await request(app)
            .post('/api/me/climbing')
            .set('Cookie', member.cookie)
            .set('Origin', origin)
            .send(visitInput)
        ).status
      ).toBe(201);
      expect(
        (await request(app).get('/api/me/climbing-summary').set('Cookie', member.cookie)).body.inputs
      ).toMatchObject({visits: 1, sends: 53});
      const board = await getTitleBoard(db, '2026-Q1');
      expect(board.categories.find(c => c.id === 'red')!.standings[0]).toMatchObject({userId: member.id, value: 53});
      expect(board.categories.find(c => c.id === 'hosted')!.standings).toEqual([
        {userId: host.id, nickname: 'host', value: 1, rank: 1},
      ]);
      expect(
        board.categories
          .find(c => c.id === 'attended')!
          .standings.map(s => s.userId)
          .sort()
      ).toEqual([host.id, member.id].sort());
      expect(board.categories.find(c => c.id === 'participation')!.standings.every(s => s.value === 1)).toBe(true);
      const linked = visits[0];
      expect(linked).toMatchObject({meetupTitle: '함께 오르기', category: 'bouldering'});
      const edit = {requestId: linked.requestId, gymId, visitedOn: '2026-01-01', note: '수정 메모', sends: []};
      expect(
        (
          await request(app)
            .patch(`/api/me/climbing/${linked.id}`)
            .set('Cookie', member.cookie)
            .set('Origin', origin)
            .send({...edit, visitedOn: '2026-01-02'})
        ).status
      ).toBe(409);
      expect(
        (
          await request(app)
            .patch(`/api/me/climbing/${linked.id}`)
            .set('Cookie', outsider.cookie)
            .set('Origin', origin)
            .send(edit)
        ).status
      ).toBe(404);
      expect(
        (
          await request(app)
            .patch(`/api/me/climbing/${linked.id}`)
            .set('Cookie', member.cookie)
            .set('Origin', origin)
            .send(edit)
        ).status
      ).toBe(200);
      expect(
        (await request(app).get('/api/me/climbing-summary').set('Cookie', member.cookie)).body.inputs
      ).toMatchObject({visits: 1, sends: 3});
      expect((await request(app).get('/api/me')).body.user).toBeNull();
    } finally {
      await db.close();
    }
  },
  30000
);
