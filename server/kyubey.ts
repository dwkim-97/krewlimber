import {createHash, timingSafeEqual} from 'node:crypto';
import type {Database} from './database';
import {ApiError} from './errors';
export interface KyubeyConfig {
  token: string;
  topics: string[];
}
export function kyubeyConfiguration(env: NodeJS.ProcessEnv): KyubeyConfig | null {
  const token = env.KYUBEY_WEBHOOK_TOKEN ?? '',
    topics = (env.KYUBEY_ALLOWED_TOPICS ?? '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
  return token.length >= 32 && topics.length ? {token, topics} : null;
}
export function kyubeyAuthorized(header: string | undefined, config: KyubeyConfig | null) {
  if (!config || !header?.startsWith('Bearer ')) return false;
  const a = Buffer.from(header.slice(7)),
    b = Buffer.from(config.token);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}
const normalize = (value: string) => value.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
export async function parseKyubeyClimb(db: Database, text: string) {
  const match = /^(\d{4}-\d{2}-\d{2})\s+(.+)$/.exec(text.trim());
  const example = '!완등 YYYY-MM-DD 암장명 보라1개 핑크2개 형식으로 입력해주세요.';
  if (!match) throw new ApiError(400, example);
  const visitedOn = validateKyubeyDate(match[1]);
  const rest = normalize(match[2]);
  const gyms = await db.prepare('SELECT id,name,brandName,branchName FROM gyms').all();
  const candidates = gyms
    .map(g => ({
      gym: g,
      length: Math.max(
        ...[String(g.name), String(g.brandName ?? '') + String(g.branchName ?? '')]
          .map(normalize)
          .filter(Boolean)
          .map(n => (rest.startsWith(n) ? n.length : 0))
      ),
    }))
    .filter(g => g.length > 0);
  const longest = Math.max(0, ...candidates.map(g => g.length)),
    matches = candidates.filter(g => g.length === longest);
  if (!matches.length)
    throw new ApiError(400, '등록된 암장명과 지점명을 확인해주세요. 앱의 암장지도에서 정확한 이름을 볼 수 있어요.');
  if (matches.length !== 1)
    throw new ApiError(400, '같은 이름의 암장이 여러 곳 있어요. 앱에서 암장명을 구분한 뒤 다시 입력해주세요.');
  const {gym, length} = matches[0],
    grades = await db.prepare('SELECT id,name FROM gymGrades WHERE gymId=?').all(String(gym.id));
  let remaining = rest.slice(length);
  const sends: {gradeId: string; name: string; count: number}[] = [];
  while (remaining) {
    remaining = remaining.replace(/^,/, '');
    const found = grades
      .map(g => ({grade: g, name: normalize(String(g.name))}))
      .filter(g => g.name && remaining.startsWith(g.name) && /^([1-9]\d{0,2})개/.test(remaining.slice(g.name.length)))
      .sort((a, b) => b.name.length - a.name.length);
    if (!found.length || (found[1] && found[0].name.length === found[1].name.length))
      throw new ApiError(
        400,
        `등록된 난이도와 1~999개 수량을 확인해주세요. ${String(gym.name)}: ${grades.map(g => g.name).join(', ')}`
      );
    const selected = found[0],
      count = /^([1-9]\d{0,2})개/.exec(remaining.slice(selected.name.length))!;
    if (sends.some(s => s.gradeId === selected.grade.id))
      throw new ApiError(400, '같은 난이도는 한 번만 입력해주세요.');
    sends.push({gradeId: String(selected.grade.id), name: String(selected.grade.name), count: Number(count[1])});
    remaining = remaining.slice(selected.name.length + count[0].length);
    if (sends.length > 40) throw new ApiError(400, '난이도는 40개까지 입력할 수 있어요.');
  }
  if (!sends.length) throw new ApiError(400, example);
  return {gymId: String(gym.id), gymName: String(gym.name), visitedOn, sends};
}

export function kyubeyToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
export function validateKyubeyDate(value: string) {
  const date = new Date(value + 'T00:00:00Z');
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value ||
    value < '1900-01-01' ||
    value > kyubeyToday()
  )
    throw new ApiError(400, '오늘까지의 실제 날짜를 YYYY-MM-DD로 입력해주세요.');
  return value;
}
export async function kyubeySummary(db: Database, userId: string | null, input: string) {
  const date = input === '전체' ? null : validateKyubeyDate(input || kyubeyToday());
  const filters = ["u.status='approved'"],
    params: string[] = [];
  if (userId) {
    filters.push('v.userId=?');
    params.push(userId);
  }
  if (date) {
    filters.push('v.visitedOn=?');
    params.push(date);
  }
  const rows = await db
    .prepare(
      `SELECT u.id,u.nickname,u.username,COUNT(DISTINCT v.id) AS visits,COALESCE(SUM(s.count),0) AS sends FROM climbingVisits v JOIN users u ON u.id=v.userId LEFT JOIN visitSends s ON s.visitId=v.id WHERE ${filters.join(' AND ')} GROUP BY u.id,u.nickname,u.username ORDER BY sends DESC,u.username`
    )
    .all(...params);
  const stats = {
    members: rows.length,
    visits: rows.reduce((n, r) => n + Number(r.visits), 0),
    sends: rows.reduce((n, r) => n + Number(r.sends), 0),
  };
  const lines = rows
    .slice(0, 20)
    .map(
      r =>
        `${String(r.nickname).slice(0, 20)} (@${String(r.username).slice(0, 32)}): 방문 ${r.visits}회 · 완등 ${r.sends}개`
    );
  return {
    stats,
    message: [
      `${userId ? '내' : '전체'} 현황 · ${date ?? '누적 전체'}`,
      `${stats.members}명 · 방문 ${stats.visits}회 · 완등 ${stats.sends}개`,
      ...lines,
      ...(rows.length > 20 ? [`외 ${rows.length - 20}명 · 전체 내용은 앱에서 확인해주세요.`] : []),
      ...(rows.length ? [] : ['등록된 기록이 없어요.']),
    ].join('\n'),
  };
}
