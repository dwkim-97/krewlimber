import request from 'supertest';
import {createApp} from '../server/app';
import {expect, it} from 'vitest';
import {createAccount, verifyPassword} from '../server/auth';
import {openDatabase} from '../server/db';
import {assertDemoDatabase, DEMO_PASSWORD, seedDemoUsers} from '../server/demo-fixtures';
import {currentQuarter, getAchievements, getTitleBoard} from '../server/progression';

it('refuses production and ordinary member database paths', () => {
  expect(() => assertDemoDatabase('/private/tmp/krewlimber-preview.ABC123/test.sqlite', 'production')).toThrow();
  expect(() => assertDemoDatabase('/Users/aiden/Sites/krewlimber/data/krewlimber.sqlite', 'development')).toThrow();
});
it('seeds varied demo cases idempotently without replacing existing admin credentials or sessions', async () => {
  const db = openDatabase(':memory:');
  try {
    const admin = await createAccount(db, {
      username: 'test.admin',
      nickname: '기존 관리자',
      password: 'an existing private password',
      role: 'admin',
      status: 'approved',
    });
    await db
      .prepare('INSERT INTO sessions(tokenHash,userId,expiresAt) VALUES(?,?,?)')
      .run('existing', admin.id, Date.now() + 60000);
    const rookieAccount = await createAccount(db, {
      username: 'test.rookie',
      nickname: '기존 신규 회원',
      password: DEMO_PASSWORD,
      role: 'member',
      status: 'approved',
    });
    await db.prepare('UPDATE users SET id=? WHERE id=?').run('00000000-0000-0000-0000-000000000000', rookieAccount.id);
    await seedDemoUsers(db);
    await seedDemoUsers(db);
    expect(await db.prepare('SELECT count(*) AS n FROM users').get()).toMatchObject({n: 10});
    expect(await db.prepare('SELECT userId FROM sessions WHERE tokenHash=?').get('existing')).toMatchObject({
      userId: admin.id,
    });
    const row = (await db.prepare('SELECT passwordHash FROM users WHERE id=?').get(admin.id)) as {passwordHash: string};
    expect(await verifyPassword('an existing private password', row.passwordHash)).toBe(true);
    const board = await getTitleBoard(db, currentQuarter(new Date()));
    expect(board.categories.find(x => x.id === 'participation')!.standings[0].nickname).toBe('에이든 · 테스트');
    expect(board.categories.find(x => x.id === 'purple')!.standings.filter(x => x.rank === 1)).toHaveLength(2);
    const rookie = (await db.prepare("SELECT id FROM users WHERE username='test.rookie'").get()) as {id: string};
    expect((await getAchievements(db, rookie.id)).achievements.some(x => x.earned)).toBe(false);
    const agent = request.agent(
      createApp({db, origin: 'http://localhost:4173', secureCookies: false, trustProxy: false})
    );
    await agent
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:4173')
      .send({username: 'test.aiden', password: DEMO_PASSWORD});
    const visits = (await agent.get('/api/me/climbing')).body.visits as {id: string; meetupId: string | null}[];
    expect(visits.every(v => !v.id.includes('/'))).toBe(true);
    const linked = visits.find(v => v.meetupId)!;
    expect(linked.meetupId!.includes('/')).toBe(false);
    expect((await agent.get(`/api/meetups/${linked.meetupId}`)).status).toBe(200);
    expect(
      (
        await agent
          .put(`/api/meetups/${linked.meetupId}/result`)
          .set('Origin', 'http://localhost:4173')
          .send({sends: []})
      ).status
    ).toBe(200);
  } finally {
    db.close();
  }
}, 15000);
