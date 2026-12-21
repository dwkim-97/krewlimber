import request from 'supertest';
import {afterEach, expect, it, vi} from 'vitest';
import {openDatabase} from '../server/db';
import {createApp} from '../server/app';
import {createAccount} from '../server/auth';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it('serves live pages to approved members without importing places or leaking keys', async () => {
  vi.stubEnv('KAKAO_REST_API_KEY', 'server-only-key');
  const upstream = vi.fn<typeof fetch>().mockImplementation(
    async () =>
      new Response(
        JSON.stringify({
          meta: {total_count: 100, pageable_count: 45, is_end: false},
          documents: [
            {
              id: '1234',
              place_name: '새 암장',
              address_name: '경기 성남시',
              road_address_name: '경기 성남시 판교로',
              category_name: '클라이밍',
              x: '127.1',
              y: '37.4',
            },
            {
              id: '1235',
              place_name: '다른 지역',
              address_name: '부산',
              road_address_name: '',
              category_name: '클라이밍',
              x: '129.1',
              y: '35.2',
            },
            {
              id: '1236',
              place_name: '용품점',
              address_name: '서울 강남구',
              road_address_name: '',
              category_name: '스포츠용품',
              x: '127',
              y: '37',
            },
            {
              id: '1237',
              place_name: '강남 암장',
              address_name: '서울특별시 강남구 역삼동',
              road_address_name: '',
              category_name: '암벽등반',
              x: '127',
              y: '37',
            },
            {
              id: '1238',
              place_name: '강동 암장',
              address_name: '서울 강동구',
              road_address_name: '',
              category_name: '클라이밍',
              x: '127',
              y: '37',
            },
            {
              id: '1239',
              place_name: '수원 암장',
              address_name: '경기도 수원시',
              road_address_name: '',
              category_name: '클라이밍',
              x: '127',
              y: '37',
            },
          ],
        })
      )
  );
  vi.stubGlobal('fetch', upstream);
  const db = openDatabase(':memory:');
  const origin = 'http://localhost:4173';
  try {
    const app = createApp({db, origin, secureCookies: false, trustProxy: false, kakao: null});
    const actor = request.agent(app);
    const before = db.prepare('SELECT COUNT(*) AS total FROM gyms').get()!.total;
    await request(app).get('/api/gyms/discover?region=서울').expect(401);
    await createAccount(db, {
      username: 'member',
      nickname: '회원',
      password: 'testpass',
      role: 'member',
      status: 'pending',
    });
    await actor
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({username: 'member', password: 'testpass'})
      .expect(200);
    await actor.get('/api/gyms/discover?region=서울').expect(403);
    db.prepare("UPDATE users SET status='approved' WHERE username='member'").run();
    const settings = await actor.get('/api/gyms/discovery').expect(200);
    expect(settings.body.regions).toHaveLength(58);
    expect(settings.body.configured).toBe(true);
    expect(JSON.stringify(settings.body)).not.toContain('server-only-key');
    await actor.get('/api/gyms/discover?region=부산').expect(400);
    await actor.get('/api/gyms/discover?region=서울&page=4').expect(400);
    expect(upstream).not.toHaveBeenCalled();
    const results = await actor.get('/api/gyms/discover?region=경기%20성남시&page=2').expect(200);
    expect(results.headers['cache-control']).toBe('no-store');
    expect(results.body).toMatchObject({page: 2, isEnd: false, limitReached: true});
    expect(results.body.places.map((p: {id: string}) => p.id)).toEqual(['1234']);
    expect(upstream).toHaveBeenCalledTimes(1);
    const url = new URL(String(upstream.mock.calls[0][0]));
    expect(url.searchParams.get('query')).toBe('경기 성남시 클라이밍');
    await actor
      .get('/api/gyms/discover?region=서울&page=3')
      .expect(200)
      .expect(res => {
        expect(res.body.isEnd).toBe(true);
        expect(res.body.places.map((p: {id: string}) => p.id)).toEqual(['1237', '1238']);
      });
    await actor
      .get('/api/gyms/discover')
      .query({region: '서울 강남구'})
      .expect(200)
      .expect(res => {
        expect(res.body.places.map((p: {id: string}) => p.id)).toEqual(['1237']);
      });
    await actor
      .get('/api/gyms/discover')
      .query({region: '경기 수원시'})
      .expect(200)
      .expect(res => {
        expect(res.body.places.map((p: {id: string}) => p.id)).toEqual(['1239']);
      });
    expect(db.prepare('SELECT COUNT(*) AS total FROM gyms').get()!.total).toBe(before);
    expect(JSON.stringify(results.body)).not.toContain('server-only-key');
  } finally {
    db.close();
  }
});
