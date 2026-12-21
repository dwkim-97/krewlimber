import {expect, it} from 'vitest';
import request from 'supertest';
import {openDatabase} from '../server/db';
import {createAccount} from '../server/auth';
import {createApp} from '../server/app';
it('keeps legacy level data inactive and removes levels from member APIs', async () => {
  const db = openDatabase(':memory:'),
    origin = 'http://localhost:4173';
  try {
    const user = await createAccount(db, {
      username: 'member',
      nickname: '회원',
      password: 'testpass',
      role: 'member',
      status: 'approved',
    });
    await db.prepare('UPDATE users SET level=11 WHERE id=?').run(user.id);
    const agent = request.agent(createApp({db, origin, secureCookies: false, trustProxy: false}));
    await agent.post('/api/auth/login').set('Origin', origin).send({username: 'member', password: 'testpass'});
    expect((await agent.get('/api/me')).body.user).not.toHaveProperty('level');
    expect((await agent.get('/api/members')).body.members[0]).not.toHaveProperty('level');
    const summary = await agent.get('/api/me/climbing-summary');
    expect(summary.status).toBe(200);
    expect(summary.body).not.toHaveProperty('level');
    expect((await agent.get('/api/me/level')).status).toBe(404);
    expect((await db.prepare('SELECT level FROM users WHERE id=?').get(user.id))!.level).toBe(11);
  } finally {
    db.close();
  }
});
