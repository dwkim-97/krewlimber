import {randomBytes, randomUUID} from 'node:crypto';
import request from 'supertest';
import {expect, it, vi} from 'vitest';
import {createApp} from '../server/app';
import {hashToken} from '../server/auth';
import {openDatabase} from '../server/db';
import {openPostgresTestDatabase} from './postgres-test-db';
import {decryptKakaoTokens, encryptKakaoTokens, kakaoConfiguration, type KakaoConfig} from '../server/kakao-client';

const origin = 'http://localhost:4173';
const config: KakaoConfig = {
  clientId: 'test-key',
  clientSecret: 'test-secret',
  encryptionKey: 'ab'.repeat(32),
  calendarEnabled: true,
};
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {status});

async function setup(backend: string, kakao: KakaoConfig | null) {
  const db = backend === 'postgres' ? await openPostgresTestDatabase() : openDatabase(':memory:');
  const remote = {
    id: 123456,
    calendar: true,
    create: 'ok',
    expired: false,
    refresh: false,
    createGate: null as Promise<void> | null,
  };
  const provider = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/oauth/token')) {
      const body = new URLSearchParams(String(init?.body));
      if (body.get('grant_type') === 'refresh_token') {
        remote.refresh = true;
        return json({access_token: 'refreshed-access', expires_in: 21600});
      }
      return json({
        access_token: 'private-access',
        refresh_token: 'private-refresh',
        expires_in: remote.expired ? 1 : 21600,
      });
    }
    if (url.endsWith('/v2/user/me')) return json({id: remote.id});
    if (url.includes('/v2/user/scopes'))
      return json({scopes: [{id: 'talk_calendar', using: true, agreed: remote.calendar}]});
    if (url.endsWith('/calendar/create/event')) {
      if (remote.createGate) await remote.createGate;
      if (remote.create === 'timeout') throw new TypeError('network disconnected');
      if (remote.create === 'denied') return json({code: -402}, 403);
      if (remote.create === 'quota') return json({code: -10}, 400);
      if (remote.create === 'internal-timeout') return json({code: -603}, 400);
      return json({event_id: 'kakao-event-1'});
    }
    if (url.includes('/calendar/delete/event?')) return json({event_id: 'kakao-event-1'});
    throw new Error(`Unexpected provider endpoint ${url}`);
  });
  const app = createApp({db, origin, secureCookies: false, trustProxy: false, kakao, kakaoRequest: provider});
  async function member(status: string) {
    const id = randomUUID(),
      token = randomBytes(32).toString('hex');
    await db
      .prepare('INSERT INTO users(id,username,passwordHash,nickname,role,status,createdAt) VALUES(?,?,?,?,?,?,?)')
      .run(id, id, 'unused', '클라이머', 'member', status, new Date().toISOString());
    await db
      .prepare('INSERT INTO sessions(tokenHash,userId,expiresAt) VALUES(?,?,?)')
      .run(hashToken(token), id, Date.now() + 60000);
    return {id, cookie: `krew_session=${token}`};
  }
  const host = await member('approved'),
    person = await member('approved');
  const created = await request(app).post('/api/meetups').set('Origin', origin).set('Cookie', host.cookie).send({
    title: '강남 번개',
    description: '같이 올라요',
    gymId: 'gym-theclimb-gangnam',
    gymName: '',
    scheduledOn: '2026-12-31',
    category: 'bouldering',
    requestId: randomUUID(),
    allowDuplicate: false,
  });
  expect(created.status).toBe(201);
  const meetupId = String(created.body.meetup.id);
  const start = async (cookie: string, calendar: boolean, returnMeetup: string | null) =>
    request(app)
      .post('/api/me/kakao/connect')
      .set('Origin', origin)
      .set('Cookie', cookie)
      .send({calendar, meetupId: returnMeetup});
  async function link(cookie: string) {
    const started = await start(cookie, true, meetupId);
    expect(started.status).toBe(200);
    const state = new URL(started.body.url).searchParams.get('state')!;
    const result = await request(app)
      .get('/api/auth/kakao/callback')
      .query({state, code: 'authorization-code'})
      .set('Cookie', cookie);
    expect(result.headers.location).toBe(`/meetups/${meetupId}?kakao=connected`);
    return state;
  }
  const join = (calendar: boolean) =>
    request(app)
      .put(`/api/meetups/${meetupId}/participation`)
      .set('Origin', origin)
      .set('Cookie', person.cookie)
      .send({addToCalendar: calendar});
  const add = () =>
    request(app).post(`/api/meetups/${meetupId}/calendar`).set('Origin', origin).set('Cookie', person.cookie);
  return {db, app, provider, remote, person, host, meetupId, member, start, link, join, add};
}

it.each(['sqlite', 'postgres'])(
  'links an existing member, encrypts tokens and registers/deletes one event (%s)',
  async backend => {
    const s = await setup(backend, config);
    try {
      await s.link(s.person.cookie);
      const stored = await s.db.prepare('SELECT * FROM kakaoConnections WHERE userId=?').get(s.person.id);
      expect(stored?.kakaoId).toBe('123456');
      expect(JSON.stringify(stored)).not.toContain('private-access');
      expect(decryptKakaoTokens(String(stored!.encryptedTokens), config, s.person.id).refreshToken).toBe(
        'private-refresh'
      );
      const status = await request(s.app).get('/api/me/kakao').set('Cookie', s.person.cookie);
      expect(status.body).toEqual({configured: true, calendarEnabled: true, connected: true, calendarGranted: true});
      const joined = await s.join(true);
      expect(joined.status).toBe(200);
      expect(joined.body.meetup.joined).toBe(true);
      expect(joined.body.calendar.status).toBe('registered');
      const duplicate = [await s.add(), await s.add()];
      expect(duplicate.every(response => response.body.status === 'registered')).toBe(true);
      const creates = s.provider.mock.calls.filter(([url]) => String(url).endsWith('/calendar/create/event'));
      expect(creates).toHaveLength(1);
      const event = JSON.parse(new URLSearchParams(String(creates[0][1]!.body)).get('event')!);
      expect(event).toMatchObject({
        title: '[크루라이머] 강남 번개',
        time: {all_day: true, start_at: '2026-12-31T00:00:00Z', end_at: '2027-01-01T00:00:00Z'},
      });
      expect(event.description).toContain(`${origin}/meetups/${s.meetupId}`);
      const cancelled = await request(s.app)
        .delete(`/api/meetups/${s.meetupId}/participation`)
        .set('Origin', origin)
        .set('Cookie', s.person.cookie);
      expect(cancelled.body).toMatchObject({meetup: {joined: false}, calendar: {status: 'removed'}});
      expect(s.provider.mock.calls.filter(([url]) => String(url).includes('/calendar/delete/event?'))).toHaveLength(1);
      expect((await s.add()).status).toBe(409);
      expect(await s.db.prepare('SELECT * FROM meetupCalendarEvents').get()).toBeUndefined();
    } finally {
      await s.db.close();
    }
  },
  30000
);

it('binds single-use OAuth state to the current user and session, protects origin and rejects duplicate account links', async () => {
  const s = await setup('sqlite', config);
  try {
    expect(
      (
        await request(s.app)
          .post('/api/me/kakao/connect')
          .set('Cookie', s.person.cookie)
          .send({calendar: false, meetupId: null})
      ).status
    ).toBe(403);
    expect((await request(s.app).get('/api/me/kakao')).status).toBe(401);
    const pending = await s.member('pending');
    expect((await request(s.app).get('/api/me/kakao').set('Cookie', pending.cookie)).status).toBe(403);
    const started = await s.start(s.person.cookie, false, null);
    const url = new URL(started.body.url),
      state = url.searchParams.get('state')!;
    expect(url.searchParams.get('scope')).toBeNull();
    expect(url.searchParams.get('redirect_uri')).toBe(`${origin}/api/auth/kakao/callback`);
    const saved = await s.db.prepare('SELECT * FROM kakaoOAuthStates').get();
    expect(saved!.stateHash).toBe(hashToken(state));
    const callback = (cookie: string, currentState: string) =>
      request(s.app).get('/api/auth/kakao/callback').query({state: currentState, code: 'code'}).set('Cookie', cookie);
    expect((await callback(s.host.cookie, state)).headers.location).toContain('kakao=failed');
    expect(s.provider).not.toHaveBeenCalled();
    const newToken = randomBytes(32).toString('hex');
    await s.db
      .prepare('INSERT INTO sessions(tokenHash,userId,expiresAt) VALUES(?,?,?)')
      .run(hashToken(newToken), s.person.id, Date.now() + 60000);
    expect((await callback(`krew_session=${newToken}`, state)).headers.location).toContain('kakao=failed');
    expect(s.provider).not.toHaveBeenCalled();
    expect((await callback(s.person.cookie, state)).headers.location).toContain('kakao=connected');
    const count = s.provider.mock.calls.length;
    expect((await callback(s.person.cookie, state)).headers.location).toContain('kakao=failed');
    expect(s.provider).toHaveBeenCalledTimes(count);
    const otherStart = await s.start(s.host.cookie, false, null);
    expect(
      (await callback(s.host.cookie, new URL(otherStart.body.url).searchParams.get('state')!)).headers.location
    ).toContain('kakao=conflict');
    s.remote.id = 555;
    const changeStart = await s.start(s.person.cookie, false, null);
    expect(
      (await callback(s.person.cookie, new URL(changeStart.body.url).searchParams.get('state')!)).headers.location
    ).toContain('kakao=conflict');
    expect((await s.db.prepare('SELECT COUNT(*) AS total FROM kakaoConnections').get())!.total).toBe(1);
    const expiredStart = await s.start(s.person.cookie, false, null);
    await s.db.prepare('UPDATE kakaoOAuthStates SET expiresAt=0').run();
    expect(
      (await callback(s.person.cookie, new URL(expiredStart.body.url).searchParams.get('state')!)).headers.location
    ).toContain('kakao=failed');
  } finally {
    await s.db.close();
  }
});

it.each(['timeout', 'internal-timeout'])(
  'keeps participation and blocks duplicates after uncertain delivery (%s)',
  async failure => {
    const s = await setup('sqlite', config);
    try {
      await s.link(s.person.cookie);
      s.remote.create = 'denied';
      const failed = await s.join(true);
      expect(failed.status).toBe(200);
      expect(failed.body).toMatchObject({meetup: {joined: true}, calendar: {status: 'failed'}});
      s.remote.create = failure;
      expect((await s.add()).body.status).toBe('uncertain');
      const count = s.provider.mock.calls.length;
      expect((await s.add()).body.status).toBe('uncertain');
      expect(s.provider).toHaveBeenCalledTimes(count);
      expect(
        (await request(s.app).get(`/api/meetups/${s.meetupId}/calendar`).set('Cookie', s.person.cookie)).body
          .eventStatus
      ).toBe('uncertain');
    } finally {
      await s.db.close();
    }
  }
);

it.each(['sqlite', 'postgres'])(
  'does not hold the shared write lock during Kakao I/O and compensates a concurrent cancellation (%s)',
  async backend => {
    const s = await setup(backend, config);
    let release = () => {};
    let pending: Promise<request.Response> | null = null;
    try {
      await s.link(s.person.cookie);
      await s.join(false);
      s.remote.createGate = new Promise<void>(resolve => {
        release = resolve;
      });
      pending = s.add().then(response => response);
      await vi.waitFor(() =>
        expect(s.provider.mock.calls.some(([url]) => String(url).endsWith('/calendar/create/event'))).toBe(true)
      );
      const otherWrite = await request(s.app)
        .put(`/api/meetups/${s.meetupId}/participation`)
        .set('Origin', origin)
        .set('Cookie', s.host.cookie)
        .send({addToCalendar: false})
        .timeout({response: 1000, deadline: 1500});
      expect(otherWrite.status).toBe(200);
      const duplicate = await s.add();
      expect(duplicate.body.status).toBe('failed');
      expect(duplicate.body.message).toContain('처리 중');
      const cancel = await request(s.app)
        .delete(`/api/meetups/${s.meetupId}/participation`)
        .set('Origin', origin)
        .set('Cookie', s.person.cookie)
        .timeout({response: 1000, deadline: 1500});
      expect(cancel.body).toMatchObject({meetup: {joined: false}});
      release();
      expect((await pending).body.status).toBe('removed');
      expect(await s.db.prepare('SELECT * FROM meetupCalendarEvents').get()).toBeUndefined();
      expect(s.provider.mock.calls.filter(([url]) => String(url).endsWith('/calendar/create/event'))).toHaveLength(1);
      expect(s.provider.mock.calls.filter(([url]) => String(url).includes('/calendar/delete/event?'))).toHaveLength(1);
    } finally {
      release();
      await pending;
      await s.db.close();
    }
  },
  30000
);

it('keeps linking separate from calendar consent and consumes declined OAuth requests', async () => {
  const s = await setup('sqlite', config);
  try {
    const started = await s.start(s.person.cookie, true, null);
    const state = new URL(started.body.url).searchParams.get('state')!;
    const decline = await request(s.app)
      .get('/api/auth/kakao/callback')
      .query({state, error: 'access_denied'})
      .set('Cookie', s.person.cookie);
    expect(decline.headers.location).toContain('kakao=cancelled');
    expect(s.provider).not.toHaveBeenCalled();
    expect(await s.db.prepare('SELECT * FROM kakaoOAuthStates').get()).toBeUndefined();
    s.remote.calendar = false;
    await s.link(s.person.cookie);
    expect((await request(s.app).get('/api/me/kakao').set('Cookie', s.person.cookie)).body).toMatchObject({
      connected: true,
      calendarGranted: false,
    });
    expect((await s.join(true)).body).toMatchObject({meetup: {joined: true}, calendar: {status: 'failed'}});
    expect(s.provider.mock.calls.some(([url]) => String(url).endsWith('/calendar/create/event'))).toBe(false);
  } finally {
    await s.db.close();
  }
});

it('allows calendar registration again after a confirmed quota rejection', async () => {
  const s = await setup('sqlite', config);
  try {
    await s.link(s.person.cookie);
    s.remote.create = 'quota';
    expect((await s.join(true)).body).toMatchObject({meetup: {joined: true}, calendar: {status: 'failed'}});
    expect(await s.db.prepare('SELECT * FROM meetupCalendarEvents').get()).toBeUndefined();
    s.remote.create = 'ok';
    expect((await s.add()).body.status).toBe('registered');
  } finally {
    await s.db.close();
  }
});

it('refreshes tokens without requiring a rotated refresh token and retains event ownership on disconnect', async () => {
  const s = await setup('sqlite', config);
  try {
    s.remote.expired = true;
    await s.link(s.person.cookie);
    expect((await s.join(true)).body.calendar.status).toBe('registered');
    expect(s.remote.refresh).toBe(true);
    const stored = await s.db.prepare('SELECT encryptedTokens FROM kakaoConnections WHERE userId=?').get(s.person.id);
    expect(decryptKakaoTokens(String(stored!.encryptedTokens), config, s.person.id)).toMatchObject({
      refreshToken: 'private-refresh',
      accessToken: 'refreshed-access',
    });
    expect(
      (await request(s.app).delete('/api/me/kakao').set('Origin', origin).set('Cookie', s.person.cookie)).status
    ).toBe(200);
    expect(await s.db.prepare('SELECT * FROM kakaoConnections').get()).toBeUndefined();
    expect((await s.db.prepare('SELECT status FROM meetupCalendarEvents').get())!.status).toBe('registered');
    const cancelled = await request(s.app)
      .delete(`/api/meetups/${s.meetupId}/participation`)
      .set('Origin', origin)
      .set('Cookie', s.person.cookie);
    expect(cancelled.body).toMatchObject({meetup: {joined: false}, calendar: {status: 'failed'}});
  } finally {
    await s.db.close();
  }
});

it('leaves optional integration disabled without keys and rejects tokens transplanted to another member', async () => {
  expect(kakaoConfiguration({})).toBeNull();
  expect(() =>
    kakaoConfiguration({KAKAO_REST_API_KEY: 'key', KAKAO_CLIENT_SECRET: 'secret', KAKAO_TOKEN_ENCRYPTION_KEY: 'bad'})
  ).toThrow('64 hexadecimal');
  const encrypted = encryptKakaoTokens(
    {accessToken: 'a', refreshToken: 'r', expiresAt: 1, calendarGranted: true},
    config,
    'one'
  );
  expect(() => decryptKakaoTokens(encrypted, config, 'two')).toThrow();
  const s = await setup('sqlite', null);
  try {
    expect((await request(s.app).get('/api/me/kakao').set('Cookie', s.person.cookie)).body).toEqual({
      configured: false,
      calendarEnabled: false,
      connected: false,
      calendarGranted: false,
    });
    expect((await s.start(s.person.cookie, false, null)).status).toBe(503);
    expect((await s.join(false)).body).toMatchObject({meetup: {joined: true}, calendar: null});
    expect(s.provider).not.toHaveBeenCalled();
  } finally {
    await s.db.close();
  }
});
