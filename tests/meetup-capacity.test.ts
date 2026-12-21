import {randomBytes, randomUUID} from 'node:crypto';
import request from 'supertest';
import {expect, it} from 'vitest';
import {createApp} from '../server/app';
import {hashToken} from '../server/auth';
import {openDatabase} from '../server/db';
import {openPostgresTestDatabase} from './postgres-test-db';
import {MAX_MEETUP_PARTICIPANTS} from '../src/consts/meetups';
it.each(['sqlite', 'postgres'])(
  'finishes a roster larger than 16KB and caps new participants consistently (%s)',
  async backend => {
    const db = backend === 'postgres' ? await openPostgresTestDatabase() : openDatabase(':memory:');
    try {
      const origin = 'http://localhost:4173',
        token = randomBytes(32).toString('hex'),
        members: string[] = [];
      for (let i = 0; i <= MAX_MEETUP_PARTICIPANTS; i++) {
        const id = randomUUID();
        members.push(id);
        await db
          .prepare('INSERT INTO users(id,username,passwordHash,nickname,role,status,createdAt) VALUES(?,?,?,?,?,?,?)')
          .run(id, `member.${i}`, 'unused', `회원 ${i}`, 'member', 'approved', '2026-01-01');
      }
      const host = members[0],
        outsider = members.at(-1)!;
      for (const [id, value] of [
        [host, token],
        [outsider, 'f'.repeat(64)],
      ])
        await db
          .prepare('INSERT INTO sessions(tokenHash,userId,expiresAt) VALUES(?,?,?)')
          .run(hashToken(value), id, Date.now() + 60000);
      const cookie = `krew_session=${token}`,
        app = createApp({db, origin, secureCookies: false, trustProxy: false});
      const input = {
        title: '전체 모임',
        description: '',
        gymId: 'gym-theclimb-gangnam',
        gymName: '',
        scheduledOn: '2026-01-01',
        category: 'bouldering',
        requestId: randomUUID(),
        allowDuplicate: false,
      };
      const created = await request(app).post('/api/meetups').set('Cookie', cookie).set('Origin', origin).send(input);
      expect(created.status).toBe(201);
      const id = created.body.meetup.id;
      for (const userId of members.slice(1, MAX_MEETUP_PARTICIPANTS))
        await db
          .prepare('INSERT INTO meetupParticipants(meetupId,userId,joinedAt) VALUES(?,?,?)')
          .run(id, userId, '2026-01-01');
      const full = await request(app)
        .put(`/api/meetups/${id}/participation`)
        .set('Cookie', `krew_session=${'f'.repeat(64)}`)
        .set('Origin', origin);
      expect(full.status).toBe(400);
      expect(
        (await request(app).put(`/api/meetups/${id}/participation`).set('Cookie', cookie).set('Origin', origin)).status
      ).toBe(200);
      const imageUrl = '/api/market/images/' + 'a'.repeat(64) + '.webp';
      await db.prepare('INSERT INTO meetupUploads(meetupId,imageUrl) VALUES(?,?)').run(id, imageUrl);
      const inputFinish = {
        attendance: members.slice(0, MAX_MEETUP_PARTICIPANTS).map(userId => ({userId, attended: false})),
        photos: [imageUrl],
      };
      expect(Buffer.byteLength(JSON.stringify(inputFinish))).toBeGreaterThan(16 * 1024);
      const response = await request(app)
        .post(`/api/meetups/${id}/finish`)
        .set('Cookie', cookie)
        .set('Origin', origin)
        .send(inputFinish);
      expect(response.status).toBe(200);
      expect(response.body.meetup.status).toBe('finished');
    } finally {
      await db.close();
    }
  },
  30000
);
