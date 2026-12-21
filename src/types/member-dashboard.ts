import type {AchievementProgress} from './index';

export interface MemberDashboardDetail {
  achievements: AchievementProgress[];
  pointsEarned: number;
  gyms: {
    id: string;
    name: string;
    total: number;
    colors: {id: string; name: string; color: string; count: number}[];
  }[];
}
