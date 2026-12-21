import type {SQLInputValue} from 'node:sqlite';
import type {Database} from './database';
import type {ProgressCounts} from '../src/types';
import {EMPTY_COUNTS} from '../src/consts/progression';
import {gymBrand} from '../src/consts/gym-brands';

function quarterRange(quarter: string) {
  const [year, part] = quarter.split('-Q');
  function boundary(month: number) {
    const date = new Date(0);
    date.setUTCFullYear(Number(year), month, 1);
    date.setUTCHours(-9, 0, 0, 0);
    return date.toISOString();
  }
  return [boundary((Number(part) - 1) * 3), boundary(Number(part) * 3)];
}

export async function progressionCounts(db: Database, quarter: string | null, userId: string | null) {
  const counts = new Map<string, ProgressCounts>();
  function own(id: string) {
    let found = counts.get(id);
    if (!found) {
      found = {...EMPTY_COUNTS, gray: 0, pointsEarned: 0, pointsSpent: 0};
      counts.set(id, found);
    }
    return found;
  }
  const dated: string[] = [];
  const datedValues: SQLInputValue[] = [];
  if (quarter) {
    dated.push('createdAt>=? AND createdAt<?');
    datedValues.push(...quarterRange(quarter));
  }
  if (userId) {
    dated.push('userId=?');
    datedValues.push(userId);
  }
  const filter = dated.length ? ' AND ' + dated.join(' AND ') : '';
  const grants = await db
    .prepare(`SELECT userId,SUM(amount) AS value FROM pointLedger WHERE kind='grant'${filter} GROUP BY userId`)
    .all(...datedValues);
  for (const row of grants) own(String(row.userId)).pointsEarned = Math.max(0, Number(row.value));
  const orders = await db
    .prepare(`SELECT userId,SUM(total) AS value FROM marketOrders WHERE status!='cancelled'${filter} GROUP BY userId`)
    .all(...datedValues);
  for (const row of orders) own(String(row.userId)).pointsSpent = Number(row.value);

  const visitWhere: string[] = [];
  const visitValues: SQLInputValue[] = [];
  if (quarter) {
    const [year, part] = quarter.split('-Q');
    visitWhere.push('substr(v.visitedOn,1,4)=? AND substr(v.visitedOn,6,2) BETWEEN ? AND ?');
    visitValues.push(
      year,
      String((Number(part) - 1) * 3 + 1).padStart(2, '0'),
      String(Number(part) * 3).padStart(2, '0')
    );
  }
  if (userId) {
    visitWhere.push('v.userId=?');
    visitValues.push(userId);
  }
  const visitFilter = visitWhere.length ? ' WHERE ' + visitWhere.join(' AND ') : '';
  const uniqueVisits = await db
    .prepare(
      `SELECT daily.userId,COUNT(*) AS value FROM (SELECT v.userId,v.gymId,v.visitedOn FROM climbingVisits v${visitFilter} GROUP BY v.userId,v.gymId,v.visitedOn) daily GROUP BY daily.userId`
    )
    .all(...visitValues);
  for (const visit of uniqueVisits) own(String(visit.userId)).participation = Number(visit.value);
  const colors: Record<string, 'red' | 'pink' | 'purple' | 'gray'> = {
    빨강: 'red',
    빨간색: 'red',
    red: 'red',
    핑크: 'pink',
    분홍: 'pink',
    분홍색: 'pink',
    pink: 'pink',
    보라: 'purple',
    보라색: 'purple',
    purple: 'purple',
    회색: 'gray',
    gray: 'gray',
    grey: 'gray',
  };
  const sends = await db
    .prepare(
      `SELECT v.userId,g.name,g.brandName,d.name AS gradeName,SUM(s.count) AS value FROM climbingVisits v JOIN gyms g ON g.id=v.gymId JOIN visitSends s ON s.visitId=v.id JOIN gymGrades d ON d.id=s.gradeId${visitFilter} GROUP BY v.userId,g.name,g.brandName,d.name`
    )
    .all(...visitValues);
  for (const row of sends) {
    const metric = colors[String(row.gradeName).replace(/\s/g, '').toLowerCase()];
    if (metric && gymBrand(String(row.brandName || row.name))?.id === 'theclimb')
      own(String(row.userId))[metric] += Number(row.value);
  }
  const meetingWhere = ["m.status='finished'"];
  const meetingValues: SQLInputValue[] = [];
  if (quarter) {
    const [year, part] = quarter.split('-Q');
    meetingWhere.push('substr(m.scheduledOn,1,4)=? AND substr(m.scheduledOn,6,2) BETWEEN ? AND ?');
    meetingValues.push(
      year,
      String((Number(part) - 1) * 3 + 1).padStart(2, '0'),
      String(Number(part) * 3).padStart(2, '0')
    );
  }
  const hostFilter = [...meetingWhere, ...(userId ? ['m.creatorId=?'] : [])].join(' AND ');
  const hosted = await db
    .prepare(`SELECT m.creatorId AS userId,COUNT(*) AS value FROM meetups m WHERE ${hostFilter} GROUP BY m.creatorId`)
    .all(...meetingValues, ...(userId ? [userId] : []));
  for (const row of hosted) own(String(row.userId)).hosted = Number(row.value);
  const attendeeFilter = [...meetingWhere, 'p.attended=1', ...(userId ? ['p.userId=?'] : [])].join(' AND ');
  const attended = await db
    .prepare(
      `SELECT p.userId,COUNT(*) AS value FROM meetupParticipants p JOIN meetups m ON m.id=p.meetupId WHERE ${attendeeFilter} GROUP BY p.userId`
    )
    .all(...meetingValues, ...(userId ? [userId] : []));
  for (const row of attended) own(String(row.userId)).attended = Number(row.value);
  return counts;
}
