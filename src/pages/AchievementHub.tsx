import {Award, Settings2, Trophy} from 'lucide-react';
import {Link, useSearchParams} from 'react-router-dom';
import {Achievements} from '@/components/Achievements';
import {PageHeading} from '@/components/ui';
import {useSession} from '@/hooks/useSession';
import {hasManagementAccess} from '@/consts/roles';
import {HallOfFame} from '@/pages/HallOfFame';
export function AchievementHub() {
  const [params, setParams] = useSearchParams();
  const hall = params.get('tab') === 'hall';
  const {user} = useSession();
  return (
    <div className="page-shell achievement-hub">
      <PageHeading title="업적">
        {hasManagementAccess(user?.role) && (
          <Link className="button button-outline button-small" to="/admin?tab=achievements">
            <Settings2 size={14} />
            업적 관리
          </Link>
        )}
      </PageHeading>
      <div className="tabs achievement-hub-tabs" role="group" aria-label="업적 메뉴">
        <button className={!hall ? 'active' : ''} aria-pressed={!hall} onClick={() => setParams({tab: 'list'})}>
          <Award size={16} />
          업적 목록
        </button>
        <button className={hall ? 'active' : ''} aria-pressed={hall} onClick={() => setParams({tab: 'hall'})}>
          <Trophy size={16} />
          명예의 전당
        </button>
      </div>
      <p className="achievement-hub-description">
        {hall
          ? '분기별 활동 1위에게 주는 타이틀이에요. 동점은 공동 수상합니다.'
          : '달성한 업적을 대표로 골라 멤버 목록에 표시해보세요.'}
      </p>
      {hall ? <HallOfFame embedded /> : <Achievements />}
    </div>
  );
}
