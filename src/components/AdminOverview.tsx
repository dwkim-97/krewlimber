import {ArrowUpRight, Award, Coins, MapPin, Megaphone, Trophy, Users, Zap, ChartNoAxesCombined} from 'lucide-react';
import {Link} from 'react-router-dom';
const tools = [
  {to: '/admin?tab=members', name: '회원 관리', description: '가입 승인 · 권한 · 활동 상태 · 계정 복구', icon: Users},
  {to: '/notices', name: '공지 관리', description: '공지 작성 · 수정 · 고정 · 삭제', icon: Megaphone},
  {to: '/meetups', name: '번개 확인', description: '모집 현황 · 참석 여부 · 모임 사진', icon: Zap},
  {to: '/gyms', name: '암장 관리', description: '암장·지점 · 위치 · 난이도·색상', icon: MapPin},
  {to: '/admin?tab=achievements', name: '업적 관리', description: '달성 조건 확인 · 업적 삭제', icon: Award},
  {
    to: '/admin?tab=activity',
    name: '활동 집계',
    description: '분기별 참여 · 완등 · 번개 자동 집계',
    icon: ChartNoAxesCombined,
  },
  {to: '/admin?tab=points', name: '포인트 관리', description: '지급 · 차감 정정 · 전체 이력', icon: Coins},
  {to: '/event/bingo/admin', name: '빙고 운영', description: '조 코드 · 빙고판 준비 · 시작과 종료', icon: Trophy},
];
export function AdminOverview() {
  return (
    <nav className="admin-overview" aria-label="운영 관리 바로가기">
      {tools.map(({to, name, description, icon: Icon}) => (
        <Link key={to} to={to}>
          <span className="admin-overview-icon">
            <Icon size={23} />
          </span>
          <div>
            <h2>{name}</h2>
            <p>{description}</p>
          </div>
          <ArrowUpRight size={18} aria-hidden="true" />
        </Link>
      ))}
    </nav>
  );
}
