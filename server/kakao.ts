import {randomBytes, randomUUID} from 'node:crypto';
import type {Express, Request} from 'express';
import {z} from 'zod';
import {hashToken, sessionToken} from './auth';
import type {BoardAuthorization} from './board-auth';
import {transaction, type Database} from './database';
import {ApiError} from './errors';
import {
  decryptKakaoTokens,
  encryptKakaoTokens,
  KakaoClient,
  KakaoProviderError,
  type KakaoConfig,
  type KakaoTokens,
} from './kakao-client';
import type {CalendarAction, KakaoStatus} from '../src/types/kakao';

const connectionSql = 'SELECT kakaoId,encryptedTokens FROM kakaoConnections WHERE userId=?';
const eventSql = 'SELECT kakaoId,eventId,status,operationId FROM meetupCalendarEvents WHERE meetupId=? AND userId=?';

export function meetupCalendarEvent(
  meetup: {title: string; description: string; scheduledOn: string; gymName: string; id: string},
  origin: string
) {
  const start = `${meetup.scheduledOn}T00:00:00Z`;
  const end = new Date(Date.parse(start) + 86400000).toISOString().replace('.000Z', 'Z');
  return {
    title: `[크루라이머] ${meetup.title}`.slice(0, 50),
    time: {start_at: start, end_at: end, all_day: true, time_zone: 'Asia/Seoul'},
    location: {name: meetup.gymName},
    description: `${meetup.description}\n\n${origin}/meetups/${meetup.id}`,
  };
}

export class KakaoIntegration {
  readonly client: KakaoClient | null;
  constructor(
    private readonly db: Database,
    readonly config: KakaoConfig | null,
    readonly origin: string,
    request: typeof fetch
  ) {
    this.client = config ? new KakaoClient(config, request) : null;
  }

  async status(userId: string): Promise<KakaoStatus> {
    const connection = await this.db.prepare(connectionSql).get(userId);
    let calendarGranted = false;
    if (connection && this.config) {
      try {
        calendarGranted = decryptKakaoTokens(String(connection.encryptedTokens), this.config, userId).calendarGranted;
      } catch {
        // A rotated or missing encryption key requires the user to reconnect.
      }
    }
    return {
      configured: !!this.config,
      calendarEnabled: !!this.config?.calendarEnabled,
      connected: !!connection,
      calendarGranted,
    };
  }

  async eventStatus(meetupId: string, userId: string) {
    const event = await this.db.prepare(eventSql).get(meetupId, userId);
    return event ? (event.status as 'registered' | 'uncertain') : null;
  }

  async withAccount<T>(userId: string, work: (operationId: string) => Promise<T>): Promise<T> {
    const operationId = randomUUID();
    const claimed = await transaction(this.db, async () =>
      this.db
        .prepare(
          'INSERT INTO kakaoAccountLeases(userId,operationId,expiresAt) VALUES(?,?,?) ON CONFLICT(userId) DO UPDATE SET operationId=excluded.operationId,expiresAt=excluded.expiresAt WHERE kakaoAccountLeases.expiresAt<=?'
        )
        .run(userId, operationId, Date.now() + 60000, Date.now())
    );
    if (!claimed.changes) throw new ApiError(409, '카카오 요청을 처리 중이에요. 잠시 후 다시 시도해주세요.');
    try {
      return await work(operationId);
    } finally {
      await transaction(this.db, async () =>
        this.db.prepare('DELETE FROM kakaoAccountLeases WHERE userId=? AND operationId=?').run(userId, operationId)
      );
    }
  }

  async assertAccountLease(userId: string, operationId: string) {
    if (
      !(await this.db
        .prepare('SELECT userId FROM kakaoAccountLeases WHERE userId=? AND operationId=? AND expiresAt>?')
        .get(userId, operationId, Date.now()))
    )
      throw new ApiError(409, '카카오 요청이 만료되었습니다. 다시 시도해주세요.');
  }

  private async access(userId: string, operationId: string): Promise<{accessToken: string; kakaoId: string}> {
    if (!this.config || !this.client) throw new ApiError(503, '카카오 연결 설정이 필요합니다.');
    const row = await this.db.prepare(connectionSql).get(userId);
    if (!row) throw new ApiError(409, '내 정보에서 카카오 계정을 연결해주세요.');
    let tokens: KakaoTokens;
    try {
      tokens = decryptKakaoTokens(String(row.encryptedTokens), this.config, userId);
    } catch {
      throw new ApiError(409, '카카오 계정을 다시 연결해주세요.');
    }
    if (!tokens.calendarGranted) throw new ApiError(409, '톡캘린더 이용에 동의해주세요.');
    if (tokens.expiresAt <= Date.now() + 60000) {
      const refreshed = await this.client.token({grant_type: 'refresh_token', refresh_token: tokens.refreshToken});
      tokens = {
        ...tokens,
        accessToken: refreshed.access_token,
        refreshToken: refreshed.refresh_token ?? tokens.refreshToken,
        expiresAt: Date.now() + refreshed.expires_in * 1000,
      };
      await transaction(this.db, async () => {
        await this.assertAccountLease(userId, operationId);
        const updated = await this.db
          .prepare('UPDATE kakaoConnections SET encryptedTokens=? WHERE userId=? AND encryptedTokens=?')
          .run(encryptKakaoTokens(tokens, this.config!, userId), userId, String(row.encryptedTokens));
        if (!updated.changes) throw new ApiError(409, '카카오 연결이 변경되었습니다. 다시 연결해주세요.');
      });
    }
    return {accessToken: tokens.accessToken, kakaoId: String(row.kakaoId)};
  }

  async add(meetupId: string, userId: string): Promise<CalendarAction> {
    const client = this.client;
    if (!this.config?.calendarEnabled || !client) return {status: 'failed', message: '톡캘린더 연동 준비 중입니다.'};
    try {
      return await this.withAccount(userId, async operationId => {
        const existing = await this.eventStatus(meetupId, userId);
        if (existing)
          return existing === 'registered'
            ? {status: 'registered', message: '톡캘린더에 등록했어요.'}
            : {status: 'uncertain', message: '등록 여부를 톡캘린더에서 확인해주세요. 중복 등록을 방지하고 있어요.'};
        const meetup = await transaction(this.db, async () => {
          const connection = await this.db.prepare(connectionSql).get(userId);
          const row = await this.db
            .prepare(
              "SELECT m.id,m.title,m.description,m.scheduledOn,m.status,g.name AS gymName FROM meetups m JOIN gyms g ON g.id=m.gymId JOIN meetupParticipants p ON p.meetupId=m.id JOIN users u ON u.id=p.userId WHERE m.id=? AND p.userId=? AND m.status='open' AND u.status='approved'"
            )
            .get(meetupId, userId);
          if (!connection) throw new ApiError(409, '카카오 계정을 연결해주세요.');
          if (!row) throw new ApiError(409, '번개 참여 상태를 확인해주세요.');
          if (await this.db.prepare(eventSql).get(meetupId, userId))
            throw new ApiError(409, '톡캘린더 등록 상태를 새로고침해주세요.');
          // A committed reservation survives ambiguous responses and process exits without creating duplicates.
          await this.db
            .prepare(
              "INSERT INTO meetupCalendarEvents(meetupId,userId,kakaoId,eventId,operationId,status) VALUES(?,?,?,NULL,?,'uncertain')"
            )
            .run(meetupId, userId, String(connection.kakaoId), operationId);
          return row;
        });
        let sent = false;
        let registered = false;
        try {
          const access = await this.access(userId, operationId);
          await this.assertAccountLease(userId, operationId);
          const payload = meetupCalendarEvent(
            {
              id: meetupId,
              title: String(meetup.title),
              description: String(meetup.description),
              scheduledOn: String(meetup.scheduledOn),
              gymName: String(meetup.gymName),
            },
            this.origin
          );
          sent = true;
          const eventId = await client.createEvent(access.accessToken, payload);
          const stillJoined = await transaction(this.db, async () => {
            await this.assertAccountLease(userId, operationId);
            const current = await this.db.prepare(connectionSql).get(userId);
            if (current?.kakaoId !== access.kakaoId) throw new ApiError(409, '카카오 연결 계정이 변경되었습니다.');
            const updated = await this.db
              .prepare(
                "UPDATE meetupCalendarEvents SET eventId=?,status='registered' WHERE meetupId=? AND userId=? AND operationId=?"
              )
              .run(eventId, meetupId, userId, operationId);
            if (!updated.changes) throw new ApiError(409, '톡캘린더 등록 상태를 확인해주세요.');
            return !!(await this.db
              .prepare(
                "SELECT p.userId FROM meetupParticipants p JOIN users u ON u.id=p.userId WHERE p.meetupId=? AND p.userId=? AND u.status='approved'"
              )
              .get(meetupId, userId));
          });
          registered = true;
          if (!stillJoined) {
            await client.deleteEvent(access.accessToken, eventId);
            await transaction(this.db, async () => {
              await this.assertAccountLease(userId, operationId);
              await this.db
                .prepare('DELETE FROM meetupCalendarEvents WHERE meetupId=? AND userId=? AND operationId=?')
                .run(meetupId, userId, operationId);
            });
            return {status: 'removed', message: '참여 상태가 변경되어 톡캘린더 등록을 취소했어요.'};
          }
          return {status: 'registered', message: '톡캘린더에 등록했어요.'};
        } catch (error) {
          if (registered)
            return {status: 'failed', message: '톡캘린더에 일정이 남아있어요. 일정 삭제를 다시 시도해주세요.'};
          if (!sent || (error instanceof KakaoProviderError && error.definitelyRejected)) {
            await transaction(this.db, async () =>
              this.db
                .prepare(
                  "DELETE FROM meetupCalendarEvents WHERE meetupId=? AND userId=? AND operationId=? AND status='uncertain'"
                )
                .run(meetupId, userId, operationId)
            );
            return {
              status: 'failed',
              message:
                error instanceof ApiError
                  ? error.message
                  : '톡캘린더 등록에 실패했어요. 연결·이용 동의를 확인한 뒤 다시 시도해주세요.',
            };
          }
          return {status: 'uncertain', message: '등록 여부를 톡캘린더에서 확인해주세요. 중복 등록을 방지하고 있어요.'};
        }
      });
    } catch (error) {
      return {
        status: 'failed',
        message:
          error instanceof ApiError ? error.message : '톡캘린더 등록을 완료하지 못했어요. 등록 상태를 확인해주세요.',
      };
    }
  }

  async remove(meetupId: string, userId: string): Promise<CalendarAction> {
    try {
      return await this.withAccount(userId, async operationId => {
        const event = await this.db.prepare(eventSql).get(meetupId, userId);
        if (!event) return {status: 'removed', message: ''};
        if (!event.eventId)
          return {status: 'uncertain', message: '등록 여부가 확인되지 않았어요. 톡캘린더에서 직접 확인해주세요.'};
        const access = await this.access(userId, operationId);
        if (event.kakaoId !== access.kakaoId)
          throw new ApiError(409, '이전 카카오 계정의 일정은 톡캘린더에서 직접 삭제해주세요.');
        await this.client!.deleteEvent(access.accessToken, String(event.eventId));
        await transaction(this.db, async () => {
          await this.assertAccountLease(userId, operationId);
          await this.db
            .prepare('DELETE FROM meetupCalendarEvents WHERE meetupId=? AND userId=? AND eventId=?')
            .run(meetupId, userId, String(event.eventId));
        });
        return {status: 'removed', message: '톡캘린더 일정을 삭제했어요.'};
      });
    } catch (error) {
      return {
        status: 'failed',
        message:
          error instanceof ApiError
            ? error.message
            : '일정을 삭제하지 못했어요. 다시 시도하거나 톡캘린더에서 삭제해주세요.',
      };
    }
  }
}

export function registerKakaoRoutes(
  app: Express,
  db: Database,
  auth: BoardAuthorization,
  integration: KakaoIntegration
) {
  const callbackPath = '/api/auth/kakao/callback';
  const redirectUri = `${integration.origin}${callbackPath}`;
  app.get('/api/me/kakao', async (req, res) => res.json(await integration.status((await auth.member(req)).id)));

  app.post('/api/me/kakao/connect', async (req, res) => {
    const user = await auth.member(req);
    const config = integration.config;
    if (!config) throw new ApiError(503, '카카오 연결 설정이 필요합니다.');
    const input = z.object({calendar: z.boolean(), meetupId: z.string().uuid().nullable()}).strict().parse(req.body);
    if (input.calendar && !config.calendarEnabled) throw new ApiError(503, '톡캘린더 연동 준비 중입니다.');
    if (input.meetupId && !(await db.prepare('SELECT id FROM meetups WHERE id=?').get(input.meetupId)))
      throw new ApiError(404, '번개를 찾을 수 없습니다.');
    const state = randomBytes(32).toString('hex');
    await transaction(db, async () => {
      await auth.member(req);
      await db.prepare('DELETE FROM kakaoOAuthStates WHERE userId=? OR expiresAt<=?').run(user.id, Date.now());
      await db
        .prepare('INSERT INTO kakaoOAuthStates(stateHash,userId,sessionHash,meetupId,expiresAt) VALUES(?,?,?,?,?)')
        .run(hashToken(state), user.id, hashToken(sessionToken(req)), input.meetupId, Date.now() + 10 * 60 * 1000);
    });
    const params = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      state,
    });
    if (input.calendar) params.set('scope', 'talk_calendar');
    res.json({url: `https://kauth.kakao.com/oauth/authorize?${params}`});
  });

  app.get(callbackPath, async (req: Request, res) => {
    let destination = '/me?tab=profile';
    let result = 'failed';
    let consumedHash: string | null = null;
    try {
      const pending = await transaction(db, async () => {
        const user = await auth.member(req);
        const state = z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .parse(req.query.state);
        const saved = await db
          .prepare('SELECT * FROM kakaoOAuthStates WHERE stateHash=? AND userId=? AND sessionHash=? AND expiresAt>?')
          .get(hashToken(state), user.id, hashToken(sessionToken(req)), Date.now());
        if (!saved) throw new ApiError(400, '카카오 연결 요청이 만료되었습니다.');
        const hash = hashToken(state + ':consumed');
        await db.prepare('UPDATE kakaoOAuthStates SET stateHash=? WHERE stateHash=?').run(hash, hashToken(state));
        consumedHash = hash;
        return {userId: user.id, meetupId: saved.meetupId, hash};
      });
      if (pending.meetupId) destination = `/meetups/${String(pending.meetupId)}`;
      if (req.query.error) result = 'cancelled';
      else if (integration.config && integration.client) {
        const config = integration.config,
          client = integration.client;
        await integration.withAccount(pending.userId, async operationId => {
          const code = z.string().min(1).max(2048).parse(req.query.code);
          const token = await client.token({grant_type: 'authorization_code', code, redirect_uri: redirectUri});
          if (!token.refresh_token) throw new Error('Missing refresh token');
          const kakaoId = await client.identity(token.access_token);
          const calendarGranted = config.calendarEnabled && (await client.calendarConsent(token.access_token));
          const tokens = {
            accessToken: token.access_token,
            refreshToken: token.refresh_token,
            expiresAt: Date.now() + token.expires_in * 1000,
            calendarGranted,
          };
          await transaction(db, async () => {
            const user = await auth.member(req);
            await integration.assertAccountLease(user.id, operationId);
            if (
              !(await db
                .prepare(
                  'SELECT stateHash FROM kakaoOAuthStates WHERE stateHash=? AND userId=? AND sessionHash=? AND expiresAt>?'
                )
                .get(pending.hash, user.id, hashToken(sessionToken(req)), Date.now()))
            )
              throw new ApiError(409, '카카오 연결 요청이 취소되었습니다.');
            const existing = await db
              .prepare('SELECT userId,kakaoId FROM kakaoConnections WHERE userId=? OR kakaoId=?')
              .all(user.id, kakaoId);
            if (existing.some(row => row.userId !== user.id || row.kakaoId !== kakaoId)) {
              result = 'conflict';
              return;
            }
            await db
              .prepare(
                'INSERT INTO kakaoConnections(userId,kakaoId,encryptedTokens) VALUES(?,?,?) ON CONFLICT(userId) DO UPDATE SET encryptedTokens=excluded.encryptedTokens'
              )
              .run(user.id, kakaoId, encryptKakaoTokens(tokens, config, user.id));
            result = 'connected';
          });
        });
      }
    } catch {
      result = 'failed';
    } finally {
      if (consumedHash)
        await transaction(db, async () =>
          db.prepare('DELETE FROM kakaoOAuthStates WHERE stateHash=?').run(consumedHash)
        );
    }
    res.redirect(`${destination}${destination.includes('?') ? '&' : '?'}kakao=${result}`);
  });

  app.delete('/api/me/kakao', async (req, res) => {
    const user = await auth.member(req);
    await integration.withAccount(user.id, async operationId =>
      transaction(db, async () => {
        await auth.member(req);
        await integration.assertAccountLease(user.id, operationId);
        await db.prepare('DELETE FROM kakaoOAuthStates WHERE userId=?').run(user.id);
        await db.prepare('DELETE FROM kakaoConnections WHERE userId=?').run(user.id);
      })
    );
    res.json({ok: true});
  });

  app.get('/api/meetups/:id/calendar', async (req, res) => {
    const user = await auth.member(req);
    res.json({
      ...(await integration.status(user.id)),
      eventStatus: await integration.eventStatus(String(req.params.id), user.id),
    });
  });
  for (const method of ['post', 'delete'] as const)
    app[method]('/api/meetups/:id/calendar', async (req, res) => {
      const user = await auth.member(req),
        id = String(req.params.id);
      if (
        method === 'post' &&
        !(await db
          .prepare(
            "SELECT m.id FROM meetups m JOIN meetupParticipants p ON p.meetupId=m.id WHERE m.id=? AND p.userId=? AND m.status='open'"
          )
          .get(id, user.id))
      )
        throw new ApiError(409, '모집 중인 번개에 참여한 뒤 등록해주세요.');
      res.json(await integration[method === 'post' ? 'add' : 'remove'](id, user.id));
    });
}
