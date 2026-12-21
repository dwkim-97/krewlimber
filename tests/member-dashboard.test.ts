import {randomUUID} from 'node:crypto';
import request from 'supertest';
import {expect, it} from 'vitest';
import {createApp} from '../server/app';
import {createAccount} from '../server/auth';
import {openDatabase} from '../server/db';
import {seedDemoActivity} from '../server/demo-records';
import {openPostgresTestDatabase} from './postgres-test-db';

it.each(['sqlite', 'postgres'])(
  'shares only approved member summaries from recorded sends and net grants (%s)',
  async backend => {
    const db = backend === 'postgres' ? await openPostgresTestDatabase() : openDatabase(':memory:');
    const origin = 'http://localhost:4173';
    try {
      const account = (username: string, status: 'approved' | 'pending') =>
        createAccount(db, {
          username,
          nickname: username,
          password: 'testpass',
          role: 'member',
          status,
          company: '카카오',
        });
      const viewer = await account('dashboard.viewer', 'approved');
      const target = await account('dashboard.target', 'approved');
      const pending = await account('dashboard.pending', 'pending');
      await seedDemoActivity(
        db,
        target.id,
        '2026-Q4',
        {participation: 1, hosted: 0, attended: 0, red: 50, pink: 3, purple: 7},
        viewer.id
      );
      await seedDemoActivity(
        db,
        viewer.id,
        '2026-Q4',
        {participation: 1, hosted: 0, attended: 0, red: 999, pink: 0, purple: 0},
        viewer.id
      );
      for (const [id, name, brandName, gradeName, count] of [
        ['another-climb', '더클라임 홍대점', '더클라임', '빨강', 2],
        ['son', '손상원클라이밍 강남점', '손상원클라이밍', '초록', 5],
        ['park', '클라이밍파크 성수점', '클라이밍파크', '분홍', 4],
      ] as const) {
        await db
          .prepare('INSERT INTO gyms(id,name,brandName,address,createdAt) VALUES(?,?,?,?,?)')
          .run(id, name, brandName, '', '2026-12-21');
        await db
          .prepare('INSERT INTO gymGrades(id,gymId,name,color,createdAt) VALUES(?,?,?,?,?)')
          .run(id, id, gradeName, '#123456', '2026-12-21');
        await db
          .prepare(
            'INSERT INTO climbingVisits(id,userId,gymId,visitedOn,note,requestId,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?)'
          )
          .run(id, target.id, id, '2026-12-21', 'private note', randomUUID(), '2026-12-21', '2026-12-21');
        await db.prepare('INSERT INTO visitSends(visitId,gradeId,count) VALUES(?,?,?)').run(id, id, count);
      }
      await db
        .prepare(
          'INSERT INTO marketProducts(id,name,description,category,points,stock,active,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?,?)'
        )
        .run('product', '기존 상품', '', 'gear', 300, 1, 1, '2026-12-21', '2026-12-21');
      await db
        .prepare(
          'INSERT INTO marketOrders(id,userId,productId,productName,points,quantity,total,status,requestId,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?,?,?,?)'
        )
        .run(
          'order',
          target.id,
          'product',
          '기존 상품',
          300,
          1,
          300,
          'completed',
          randomUUID(),
          '2026-12-21',
          '2026-12-21'
        );
      for (const amount of [1500, -100])
        await db
          .prepare('INSERT INTO pointLedger(userId,amount,reason,actorId,kind,createdAt) VALUES(?,?,?,?,?,?)')
          .run(target.id, amount, 'private reason', viewer.id, 'grant', '2026-12-21');
      await db
        .prepare('INSERT INTO pointLedger(userId,amount,reason,actorId,orderId,kind,createdAt) VALUES(?,?,?,?,?,?,?)')
        .run(target.id, -300, 'private purchase', viewer.id, 'order', 'purchase', '2026-12-21');
      const app = createApp({db, origin, secureCookies: false, trustProxy: false});
      const agent = request.agent(app);
      const endpoint = `/api/members/${target.id}/dashboard`;
      await request(app).get(endpoint).expect(401);
      await agent
        .post('/api/auth/login')
        .set('Origin', origin)
        .send({username: 'dashboard.pending', password: 'testpass'})
        .expect(200);
      await agent.get(endpoint).expect(403);
      await agent
        .post('/api/auth/login')
        .set('Origin', origin)
        .send({username: 'dashboard.viewer', password: 'testpass'})
        .expect(200);
      const members = (await agent.get('/api/members').expect(200)).body.members;
      const member = members.find((m: {id: string}) => m.id === target.id);
      expect(member).toMatchObject({rating: 0, company: '카카오', points: 1100});
      for (const field of ['bio', 'location', 'gym', 'passwordHash']) expect(member).not.toHaveProperty(field);
      const detail = (await agent.get(endpoint).expect(200)).body;
      expect(detail.pointsEarned).toBe(1400);
      expect(detail.achievements.find((a: {id: string}) => a.id === 'theclimb-red-50')).toMatchObject({
        earned: true,
        progress: 52,
      });
      expect(detail.gyms.map((g: {name: string}) => g.name)).toEqual(['더클라임', '손상원클라이밍', '클라이밍파크']);
      expect(detail.gyms[0].colors.find((c: {id: string}) => c.id === 'red')).toMatchObject({name: '빨강', count: 52});
      expect(detail.gyms[1]).toMatchObject({total: 5, colors: [{id: 'green', count: 5}]});
      expect(detail.gyms[2]).toMatchObject({total: 4, colors: [{id: 'pink', count: 4}]});
      expect(JSON.stringify(detail)).not.toContain('private');
      await agent.get(`/api/members/${pending.id}/dashboard`).expect(404);
      await agent.get(`/api/members/${randomUUID()}/dashboard`).expect(404);
      await db.prepare("UPDATE users SET status='suspended' WHERE id=?").run(target.id);
      await agent.get(endpoint).expect(404);
    } finally {
      await db.close();
    }
  },
  30000
);

it.each(['sqlite', 'postgres'])(
  'requires a listed company for signup and profile saves while preserving legacy users (%s)',
  async backend => {
    const db = backend === 'postgres' ? await openPostgresTestDatabase() : openDatabase(':memory:');
    const origin = 'http://localhost:4173';
    try {
      const legacy = await createAccount(db, {
        username: 'legacy.company',
        nickname: '기존회원',
        password: 'testpass',
        role: 'member',
        status: 'approved',
      });
      expect(legacy.company).toBe('');
      const app = createApp({db, origin, secureCookies: false, trustProxy: false});
      const agent = request.agent(app);
      await agent
        .post('/api/auth/login')
        .set('Origin', origin)
        .send({username: legacy.username, password: 'testpass'})
        .expect(200);
      const profile = {nickname: '기존회원', grade: '입문'};
      for (const company of [undefined, '', '없는 회사']) {
        await agent
          .patch('/api/me')
          .set('Origin', origin)
          .send({...profile, company})
          .expect(400);
        await request(app)
          .post('/api/auth/signup')
          .set('Origin', origin)
          .send({username: 'new.company', fullName: '홍길동', nickname: '새회원', password: 'testpass', company})
          .expect(400);
      }
      const saved = (
        await agent
          .patch('/api/me')
          .set('Origin', origin)
          .send({...profile, company: '카카오엔터프라이즈'})
          .expect(200)
      ).body.user;
      expect(saved.company).toBe('카카오엔터프라이즈');
      for (const field of ['bio', 'location', 'gym']) expect(saved).not.toHaveProperty(field);
      expect(
        (
          await request(app)
            .post('/api/auth/signup')
            .set('Origin', origin)
            .send({
              username: 'new.company',
              fullName: '홍길동',
              nickname: '새회원',
              password: 'testpass',
              company: '카카오',
            })
            .expect(201)
        ).body.user.company
      ).toBe('카카오');
    } finally {
      await db.close();
    }
  },
  30000
);
