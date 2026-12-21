import {expect, it} from 'vitest';
import request from 'supertest';
import {openDatabase} from '../server/db';
import {openPostgresTestDatabase} from './postgres-test-db';
import {createApp} from '../server/app';
import {createAccount} from '../server/auth';
const origin = 'http://localhost:4173',
  token = 'test-only-kyubey-token-01234567890123456789';
it.each(['sqlite', 'postgres'])(
  'links verified accounts and atomically replaces personal sends (%s)',
  async backend => {
    const db = backend === 'sqlite' ? openDatabase(':memory:') : await openPostgresTestDatabase();
    try {
      const user = await createAccount(db, {
        username: 'bot.member',
        nickname: '봇회원',
        password: 'testpass',
        role: 'member',
        status: 'approved',
      });
      const app = createApp({db, origin, secureCookies: false, trustProxy: false, kyubey: {token, topics: ['room1']}});
      const member = request.agent(app);
      await member.post('/api/auth/login').set('Origin', origin).send({username: 'bot.member', password: 'testpass'});
      const post = (body: object, key = token) =>
        request(app).post('/api/integrations/kyubey').set('Authorization', `Bearer ${key}`).send(body);
      const payload = (eventId: string, text: string, command = '완등') => ({
        eventId,
        command,
        text,
        topic: 'room1',
        sender: 'krew-123',
      });
      expect((await post(payload('bad', '2026-01-01 암장 회색1개'), 'wrong')).status).toBe(401);
      expect((await post({...payload('room', 'test'), topic: 'other'})).status).toBe(403);
      expect((await post(payload('unlinked', '2026-01-01 암장 회색1개'))).status).toBe(403);
      const issued = await member.post('/api/me/kyubey/link-code').set('Origin', origin);
      expect(issued.status).toBe(201);
      const linked = await post(payload('link1', issued.body.code, '연결'));
      expect(linked.status).toBe(200);
      expect((await member.get('/api/me/kyubey')).body.linked).toBe(true);
      expect((await post(payload('link2', issued.body.code, '연결'))).status).toBe(400);
      const created = await member
        .post('/api/gyms')
        .set('Origin', origin)
        .send({
          name: '더클라임 테스트점',
          brandName: '더클라임',
          branchName: '테스트점',
          grades: [
            {name: '보라', color: '#8844aa'},
            {name: '핑크', color: '#ee99bb'},
          ],
        });
      expect(created.status).toBe(201);
      const first = await post(payload('send1', '2026-01-01 더클라임테스트점 보라1개 핑크2개'));
      expect(first.status).toBe(200);
      let visits = (await member.get('/api/me/climbing')).body.visits;
      expect(visits).toHaveLength(1);
      expect(visits[0].sends.map((s: {count: number}) => s.count).sort()).toEqual([1, 2]);
      expect((await post(payload('send2', '2026-01-01 더클라임테스트점 보라3개'))).status).toBe(200);
      visits = (await member.get('/api/me/climbing')).body.visits;
      expect(visits).toHaveLength(1);
      expect(visits[0].sends).toHaveLength(1);
      expect(visits[0].sends[0]).toMatchObject({name: '보라', count: 3});
      expect((await post(payload('send1', '2026-01-01 더클라임테스트점 보라1개 핑크2개'))).status).toBe(200);
      expect((await post(payload('send2', '2026-01-01 더클라임테스트점 보라99개'))).status).toBe(409);
      for (const text of [
        '2026-02-30 더클라임테스트점 보라1개',
        '2999-01-01 더클라임테스트점 보라1개',
        '2026-01-01 더클라임테스트점 빨강1개',
        '2026-01-01 더클라임테스트점 보라0개',
        '2026-01-01 없는암장 보라1개',
      ])
        expect((await post(payload(crypto.randomUUID(), text))).status).toBe(400);
      expect(
        (await member.get('/api/me/climbing')).body.visits.find(
          (v: {visitedOn: string}) => v.visitedOn === '2026-01-01'
        ).sends[0].count
      ).toBe(3);
      const concurrent = await Promise.all([
        post(payload('concurrent-same', '2026-01-02 더클라임테스트점 보라2개')),
        post(payload('concurrent-same', '2026-01-02 더클라임테스트점 보라2개')),
      ]);
      expect(concurrent.map(r => r.status)).toEqual([200, 200]);
      expect(
        (await member.get('/api/me/climbing')).body.visits.filter(
          (v: {visitedOn: string}) => v.visitedOn === '2026-01-02'
        )
      ).toHaveLength(1);
      await db.exec(
        backend === 'sqlite'
          ? "CREATE TRIGGER kyubey_fail BEFORE INSERT ON visitSends WHEN NEW.count=17 BEGIN SELECT RAISE(ABORT,'test failure'); END;"
          : "CREATE FUNCTION kyubey_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.count=17 THEN RAISE EXCEPTION 'test failure'; END IF; RETURN NEW; END; $$; CREATE TRIGGER kyubey_fail BEFORE INSERT ON visitSends FOR EACH ROW EXECUTE FUNCTION kyubey_fail();"
      );
      expect((await post(payload('rollback', '2026-01-01 더클라임테스트점 보라17개'))).status).toBe(500);
      expect(
        (await member.get('/api/me/climbing')).body.visits.find(
          (v: {visitedOn: string}) => v.visitedOn === '2026-01-01'
        ).sends[0].count
      ).toBe(3);
      await db.exec(
        backend === 'sqlite'
          ? 'DROP TRIGGER kyubey_fail;'
          : 'DROP TRIGGER kyubey_fail ON visitSends; DROP FUNCTION kyubey_fail();'
      );
      await db
        .prepare(
          'INSERT INTO meetups(id,creatorId,title,description,category,gymId,scheduledOn,status,requestId,intentHash,createdAt) VALUES(?,?,?,?,?,?,?,?,?,?,?)'
        )
        .run(
          'protected-meetup',
          user.id,
          '번개',
          '테스트',
          'bouldering',
          created.body.gym.id,
          '2026-01-03',
          'finished',
          crypto.randomUUID(),
          'test',
          '2026-01-01'
        );
      await db
        .prepare(
          'INSERT INTO climbingVisits(id,userId,gymId,visitedOn,note,requestId,createdAt,updatedAt,meetupId) VALUES(?,?,?,?,?,?,?,?,?)'
        )
        .run(
          'protected-visit',
          user.id,
          created.body.gym.id,
          '2026-01-03',
          '',
          crypto.randomUUID(),
          '2026-01-01',
          '2026-01-01',
          'protected-meetup'
        );
      await db
        .prepare('INSERT INTO visitSends(visitId,gradeId,count) VALUES(?,?,?)')
        .run('protected-visit', created.body.gym.grades[0].id, 7);
      expect((await post(payload('protected', '2026-01-03 더클라임테스트점 보라1개'))).status).toBe(409);
      expect((await db.prepare('SELECT count FROM visitSends WHERE visitId=?').get('protected-visit'))!.count).toBe(7);
      const mine = await post(payload('my-status', '2026-01-01', '내현황'));
      expect(mine.status).toBe(200);
      expect(mine.body.stats).toMatchObject({visits: 1, sends: 3, members: 1});
      expect(mine.body.message).toContain('bot.member');
      const otherUser = await createAccount(db, {
        username: 'other.member',
        nickname: '다른회원',
        password: 'testpass',
        role: 'member',
        status: 'approved',
      });
      await db
        .prepare(
          'INSERT INTO climbingVisits(id,userId,gymId,visitedOn,note,requestId,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?)'
        )
        .run(
          'other-visit',
          otherUser.id,
          created.body.gym.id,
          '2026-01-01',
          '',
          crypto.randomUUID(),
          '2026-01-01',
          '2026-01-01'
        );
      await db
        .prepare('INSERT INTO visitSends(visitId,gradeId,count) VALUES(?,?,?)')
        .run('other-visit', created.body.gym.grades[0].id, 5);
      const overall = await post(payload('overall-status', '2026-01-01', '전체현황'));
      expect(overall.status).toBe(200);
      expect(overall.body.stats).toMatchObject({visits: 2, sends: 8, members: 2});
      expect(overall.body.message).toContain('other.member');
      expect((await post(payload('my-status-after', '2026-01-01', '내현황'))).body.stats.sends).toBe(3);
      // Persist only a hash for one-time connection codes.
      const rotated = await member.post('/api/me/kyubey/link-code').set('Origin', origin);
      const storedCode = await db.prepare('SELECT codeHash FROM kyubeyLinkCodes WHERE userId=?').get(user.id);
      expect(storedCode!.codeHash).not.toBe(rotated.body.code);
      await db.prepare('UPDATE kyubeyLinkCodes SET expiresAt=0 WHERE userId=?').run(user.id);
      expect((await post(payload('expired', rotated.body.code, '연결'))).status).toBe(400);
      expect((await request(app).post('/api/me/kyubey/link-code')).status).toBe(403);
      expect((await post(payload('repeat-grade', '2026-01-01 더클라임테스트점 보라1개 보라2개'))).status).toBe(400);
      // Ambiguous catalog names must not pick an arbitrary branch.
      await db
        .prepare('INSERT INTO gyms(id,name,address,createdAt) VALUES(?,?,?,?)')
        .run('ambiguous', '더클라임테스트점', '다른 주소', '2026-01-01');
      expect((await post(payload('ambiguous', '2026-01-01 더클라임테스트점 보라1개'))).status).toBe(400);
      await db.prepare('DELETE FROM gyms WHERE id=?').run('ambiguous');
      await db.prepare("UPDATE users SET status='suspended' WHERE id=?").run(user.id);
      expect((await post(payload('suspended', '2026-01-01 더클라임테스트점 보라4개'))).status).toBe(403);
      await db.prepare("UPDATE users SET status='approved' WHERE id=?").run(user.id);
      expect((await member.delete('/api/me/kyubey').set('Origin', origin)).status).toBe(200);
      expect((await post(payload('unlinked-again', '2026-01-01 더클라임테스트점 보라4개'))).status).toBe(403);
    } finally {
      await db.close();
    }
  },
  30000
);
