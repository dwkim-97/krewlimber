import type {Database} from './database';
import type {MemberDashboardDetail} from '../src/types/member-dashboard';
import {climbingColor} from '../src/consts/climbing-colors';
import {GYM_BRANDS, gymBrand} from '../src/consts/gym-brands';
import {getAchievements} from './progression';

export async function memberDashboard(db: Database, userId: string): Promise<MemberDashboardDetail> {
  const collection = await getAchievements(db, userId);
  const points = await db
    .prepare("SELECT COALESCE(SUM(amount),0) AS total FROM pointLedger WHERE userId=? AND kind='grant'")
    .get(userId);
  const gyms: MemberDashboardDetail['gyms'] = ['theclimb', 'sonsangwon', 'climbingpark'].map(id => {
    const brand = GYM_BRANDS.find(item => item.id === id)!;
    return {id, name: brand.name, total: 0, colors: []};
  });
  const rows = await db
    .prepare(
      'SELECT g.name,g.brandName,d.name AS gradeName,d.color,SUM(s.count) AS count FROM climbingVisits v JOIN gyms g ON g.id=v.gymId JOIN visitSends s ON s.visitId=v.id JOIN gymGrades d ON d.id=s.gradeId WHERE v.userId=? GROUP BY g.name,g.brandName,d.name,d.color'
    )
    .all(userId);
  for (const row of rows) {
    const gym = gyms.find(item => item.id === gymBrand(String(row.brandName || row.name))?.id);
    if (!gym) continue;
    const name = String(row.gradeName);
    const canonical = climbingColor(name);
    const id = canonical?.id ?? `${name}:${row.color}`;
    const count = Number(row.count);
    const existing = gym.colors.find(color => color.id === id);
    if (existing) existing.count += count;
    else gym.colors.push({id, name: canonical?.name ?? name, color: canonical?.color ?? String(row.color), count});
    gym.total += count;
  }
  for (const gym of gyms) {
    const order = GYM_BRANDS.find(brand => brand.id === gym.id)!.names;
    gym.colors.sort((a, b) => {
      const first = order.indexOf(a.name);
      const second = order.indexOf(b.name);
      return (
        (first < 0 ? order.length : first) - (second < 0 ? order.length : second) || a.name.localeCompare(b.name, 'ko')
      );
    });
  }
  return {achievements: collection.achievements, pointsEarned: Math.max(0, Number(points!.total)), gyms};
}
