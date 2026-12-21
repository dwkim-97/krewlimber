import {randomUUID} from 'node:crypto';
import request from 'supertest';
import {expect, it} from 'vitest';
import {createAccount} from '../server/auth';
import {createApp} from '../server/app';
import {migrateClubGuide, CLUB_GUIDE_BODY, CLUB_GUIDE_TITLE} from '../server/club-guide';
import {openDatabase} from '../server/db';
import {openPostgresTestDatabase} from './postgres-test-db';

it.each(['sqlite', 'postgres'])(
  'persists the complete guide once and respects subsequent management (%s)',
  async backend => {
    const db = backend === 'postgres' ? await openPostgresTestDatabase() : openDatabase(':memory:');
    const origin = 'http://localhost:4173';
    try {
      await migrateClubGuide(db);
      expect(await db.prepare('SELECT id FROM contentMigrations').get()).toBeUndefined();
      await createAccount(db, {
        username: 'owner',
        nickname: '운영진',
        password: 'testpass',
        role: 'admin',
        status: 'approved',
      });
      await Promise.all([migrateClubGuide(db), migrateClubGuide(db)]);
      const guide = (await db.prepare('SELECT * FROM notices WHERE title=?').get(CLUB_GUIDE_TITLE))!;
      expect(guide.body).toBe(CLUB_GUIDE_BODY);
      expect(guide.pinned).toBe(1);
      expect(CLUB_GUIDE_BODY.length).toBeLessThanOrEqual(4000);
      for (const name of ['ed.el', 'ellie.00', 'eddie.joon', 'aiden.dw', 'grip.song'])
        expect(CLUB_GUIDE_BODY).toContain(name);
      for (const heading of ['포인트 적립·환급', '가입 안내', '회비', '함께 운동해요', '자주 묻는 질문', '운영진·문의'])
        expect(CLUB_GUIDE_BODY).toContain(`## ${heading}`);
      expect((await db.prepare('SELECT COUNT(*) AS total FROM notices').get())!.total).toBe(1);
      const app = createApp({db, origin, secureCookies: false, trustProxy: false});
      const admin = request.agent(app);
      expect(
        (await admin.post('/api/auth/login').set('Origin', origin).send({username: 'owner', password: 'testpass'}))
          .status
      ).toBe(200);
      for (let i = 0; i < 12; i++)
        await db
          .prepare('INSERT INTO notices(id,title,body,pinned,authorId,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)')
          .run(randomUUID(), `알림 ${i}`, CLUB_GUIDE_TITLE, 1, String(guide.authorId), '2099-01-01', '2099-01-01');
      expect((await request(app).get('/api/notices/guide')).status).toBe(401);
      expect((await admin.get('/api/notices/guide')).body).toEqual({noticeId: guide.id});
      await db.prepare('UPDATE notices SET body=?,pinned=0 WHERE id=?').run('운영진이 고친 안내', String(guide.id));
      await migrateClubGuide(db);
      expect(await db.prepare('SELECT body,pinned FROM notices WHERE id=?').get(String(guide.id))).toMatchObject({
        body: '운영진이 고친 안내',
        pinned: 0,
      });
      await db.prepare('DELETE FROM notices WHERE id=?').run(String(guide.id));
      await migrateClubGuide(db);
      expect(await db.prepare('SELECT id FROM notices WHERE id=?').get(String(guide.id))).toBeUndefined();
      expect((await admin.get('/api/notices/guide')).body).toEqual({noticeId: null});
    } finally {
      await db.close();
    }
  },
  30000
);

it.each(['sqlite', 'postgres'])(
  'upgrades an existing demo guide without changing its URL (%s)',
  async backend => {
    const db = backend === 'postgres' ? await openPostgresTestDatabase() : openDatabase(':memory:');
    try {
      const user = await createAccount(db, {
        username: 'owner',
        nickname: '운영진',
        password: 'testpass',
        role: 'admin',
        status: 'approved',
      });
      const body = `${CLUB_GUIDE_TITLE}\n\n크루가 함께 확인할 수 있도록 준비한 테스트 공지입니다.\n\n포인트 상품은 신청 시 포인트가 차감되며, 처리 전 취소하면 돌려받습니다. 모임과 수령 관련 내용은 운영진에게 문의해주세요.`;
      await db
        .prepare('INSERT INTO notices(id,title,body,pinned,authorId,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)')
        .run('legacy-guide', CLUB_GUIDE_TITLE, body, 0, user.id, '2026-01-01', '2026-01-01');
      await migrateClubGuide(db);
      expect(await db.prepare('SELECT id,body,pinned FROM notices WHERE title=?').get(CLUB_GUIDE_TITLE)).toMatchObject({
        id: 'legacy-guide',
        body: CLUB_GUIDE_BODY,
        pinned: 1,
      });
    } finally {
      await db.close();
    }
  },
  30000
);
