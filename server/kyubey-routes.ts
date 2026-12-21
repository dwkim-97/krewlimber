import {randomBytes, randomUUID} from 'node:crypto';
import type {Express} from 'express';
import {rateLimit} from 'express-rate-limit';
import {z} from 'zod';
import {PostgresDatabase, transaction, type Database} from './database';
import {DatabaseRateStore} from './rate-store';
import type {BoardAuthorization} from './board-auth';
import {ApiError} from './errors';
import {clearUnearnedFeaturedAchievement} from './progression';
import {digest, kyubeyAuthorized, parseKyubeyClimb, kyubeySummary, type KyubeyConfig} from './kyubey';
export const KYUBEY_PATH = '/api/integrations/kyubey';
export function registerKyubeyRoutes(
  app: Express,
  db: Database,
  auth: BoardAuthorization,
  config: KyubeyConfig | null
) {
  app.get('/api/me/kyubey', async (req, res) => {
    const user = await auth.member(req);
    const link = config ? await db.prepare('SELECT sender FROM kyubeyLinks WHERE userId=?').get(user.id) : null;
    res.json({enabled: !!config, linked: !!link});
  });
  app.post('/api/me/kyubey/link-code', async (req, res) => {
    if (!config) throw new ApiError(503, '큐베 연동 준비 중입니다. 운영진에게 문의해주세요.');
    const user = await auth.member(req),
      code = randomBytes(12).toString('hex').toUpperCase(),
      expiresAt = Date.now() + 10 * 60 * 1000;
    await transaction(db, async () => {
      await auth.member(req);
      await db.prepare('DELETE FROM kyubeyLinkCodes WHERE userId=? OR expiresAt<?').run(user.id, Date.now());
      await db
        .prepare('INSERT INTO kyubeyLinkCodes(userId,codeHash,expiresAt) VALUES(?,?,?)')
        .run(user.id, digest(code), expiresAt);
    });
    res.status(201).json({code, expiresAt});
  });
  app.delete('/api/me/kyubey', async (req, res) => {
    const user = await auth.member(req);
    await transaction(db, async () => {
      await auth.member(req);
      await db.prepare('DELETE FROM kyubeyLinks WHERE userId=?').run(user.id);
      await db.prepare('DELETE FROM kyubeyLinkCodes WHERE userId=?').run(user.id);
      await auth.audit(user.id, user.id, 'kyubey.unlink', {});
    });
    res.json({ok: true});
  });
  const limiter = rateLimit({
    windowMs: 60000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store: db instanceof PostgresDatabase ? new DatabaseRateStore(db, 'kyubey:') : undefined,
    message: {error: '요청이 많아요. 잠시 후 다시 시도해주세요.'},
  });
  app.post(
    KYUBEY_PATH,
    (req, res, next) => {
      if (!config) return res.status(503).json({error: '큐베 연동 준비 중입니다.'});
      if (!kyubeyAuthorized(req.headers.authorization, config))
        return res.status(401).json({error: '봇 인증에 실패했습니다.'});
      next();
    },
    limiter,
    async (req, res) => {
      const input = z
        .object({
          eventId: z.string().min(1).max(128),
          command: z.enum(['연결', '완등', '내현황', '전체현황']),
          text: z.string().trim().max(1200),
          topic: z.string().min(1).max(128),
          sender: z.string().min(1).max(128),
        })
        .strict()
        .parse(req.body);
      if (!config!.topics.includes(input.topic)) throw new ApiError(403, '허용된 크루 채팅방에서만 사용할 수 있어요.');
      const payloadHash = digest(JSON.stringify([input.command, input.text, input.topic, input.sender]));
      const response = await transaction(db, async () => {
        const link = await db
          .prepare(
            'SELECT u.id,u.status,u.nickname,u.username FROM kyubeyLinks l JOIN users u ON u.id=l.userId WHERE l.sender=?'
          )
          .get(input.sender);
        if (input.command !== '연결' && (!link || link.status !== 'approved'))
          throw new ApiError(403, '앱의 내 정보에서 큐베 계정을 연결해주세요. 승인된 회원만 기록할 수 있어요.');
        const previous = await db
          .prepare('SELECT payloadHash,response FROM kyubeyEvents WHERE eventId=?')
          .get(input.eventId);
        if (previous) {
          if (previous.payloadHash !== payloadHash)
            throw new ApiError(409, '이미 처리한 요청 번호입니다. 새 명령으로 다시 입력해주세요.');
          return JSON.parse(String(previous.response));
        }
        let result: {message: string; visitId?: string; stats?: {members: number; visits: number; sends: number}};
        if (input.command === '연결') {
          const code = await db
            .prepare(
              'SELECT c.userId,u.status FROM kyubeyLinkCodes c JOIN users u ON u.id=c.userId WHERE c.codeHash=? AND c.expiresAt>?'
            )
            .get(digest(input.text.toUpperCase()), Date.now());
          if (!code || code.status !== 'approved')
            throw new ApiError(400, '연결 코드가 올바르지 않거나 만료됐어요. 앱에서 다시 발급해주세요.');
          const other = await db.prepare('SELECT userId FROM kyubeyLinks WHERE sender=?').get(input.sender);
          if (other && other.userId !== code.userId)
            throw new ApiError(409, '이미 다른 앱 계정에 연결된 큐베 계정입니다. 기존 연결을 먼저 해제해주세요.');
          const own = await db.prepare('SELECT sender FROM kyubeyLinks WHERE userId=?').get(String(code.userId));
          if (own && own.sender !== input.sender)
            throw new ApiError(409, '앱에서 기존 큐베 연결을 해제한 뒤 다시 연결해주세요.');
          if (!other)
            await db
              .prepare('INSERT INTO kyubeyLinks(sender,userId) VALUES(?,?)')
              .run(input.sender, String(code.userId));
          await db.prepare('DELETE FROM kyubeyLinkCodes WHERE userId=?').run(String(code.userId));
          await auth.audit(String(code.userId), String(code.userId), 'kyubey.link', {});
          result = {message: '큐베 계정 연결 완료 ✅ 이제 !완등 날짜 암장명 난이도N개 형식으로 기록할 수 있어요.'};
        } else if (input.command === '내현황' || input.command === '전체현황') {
          result = await kyubeySummary(db, input.command === '내현황' ? String(link!.id) : null, input.text);
        } else {
          const climb = await parseKyubeyClimb(db, input.text),
            userId = String(link!.id);
          const visits = await db
            .prepare(
              'SELECT id,meetupId FROM climbingVisits WHERE userId=? AND gymId=? AND visitedOn=? ORDER BY createdAt,id'
            )
            .all(userId, climb.gymId, climb.visitedOn);
          if (visits.some(v => v.meetupId))
            throw new ApiError(409, '같은 날짜·암장에 번개 참석 기록이 있어요. 앱의 해당 번개 기록에서 수정해주세요.');
          const id = visits.length ? String(visits[0].id) : randomUUID(),
            now = new Date().toISOString();
          if (visits.length) {
            for (const old of visits) await db.prepare('DELETE FROM visitSends WHERE visitId=?').run(String(old.id));
            for (const old of visits.slice(1))
              await db.prepare('DELETE FROM climbingVisits WHERE id=? AND userId=?').run(String(old.id), userId);
            await db.prepare('UPDATE climbingVisits SET updatedAt=? WHERE id=?').run(now, id);
          } else
            await db
              .prepare(
                'INSERT INTO climbingVisits(id,userId,gymId,visitedOn,note,requestId,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?)'
              )
              .run(id, userId, climb.gymId, climb.visitedOn, '', randomUUID(), now, now);
          for (const send of climb.sends)
            await db
              .prepare('INSERT INTO visitSends(visitId,gradeId,count) VALUES(?,?,?)')
              .run(id, send.gradeId, send.count);
          await clearUnearnedFeaturedAchievement(db, userId);
          await auth.audit(userId, id, 'kyubey.climbing.replace', {
            gymId: climb.gymId,
            visitedOn: climb.visitedOn,
            sends: climb.sends.map(({gradeId, count}) => ({gradeId, count})),
          });
          result = {
            visitId: id,
            message: `${String(link!.nickname)} (@${String(link!.username)})\n${climb.visitedOn} · ${climb.gymName}\n${climb.sends.map(s => `${s.name} ${s.count}개`).join(', ')}\n${visits.length ? '기존 완등 기록을 전체 교체했어요' : '기록 완료'} ✅`,
          };
        }
        await db
          .prepare('INSERT INTO kyubeyEvents(eventId,payloadHash,response) VALUES(?,?,?)')
          .run(input.eventId, payloadHash, JSON.stringify(result));
        return result;
      });
      res.json(response);
    }
  );
}
