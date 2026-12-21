import {Award, Coins, LockKeyhole} from 'lucide-react';
import {useState} from 'react';
import {ErrorNotice, Loading} from '@/components/ui';
import {InfoButton} from '@/components/InfoButton';
import {useResource} from '@/hooks/useResource';
import type {MemberDashboardDetail as Detail} from '@/types/member-dashboard';

export function MemberDashboardDetail({memberId}: {memberId: string}) {
  const resource = useResource<Detail>(`/members/${encodeURIComponent(memberId)}/dashboard`);
  const [showAll, setShowAll] = useState(false);
  if (resource.loading) return <Loading />;
  if (resource.error) return <ErrorNotice message={resource.error} retry={resource.reload} />;
  if (!resource.data) return null;
  const {achievements, pointsEarned, gyms} = resource.data;
  const earned = achievements.filter(achievement => achievement.earned);
  return (
    <div className="member-detail">
      <div className="member-earned-points">
        <span>
          <Coins size={18} aria-hidden="true" /> 누적 획득 포인트
        </span>
        <strong>
          {pointsEarned.toLocaleString()} <small>P</small>
        </strong>
      </div>
      <section aria-label="암장별 완등 기록" className="member-gym-records">
        {gyms.map(gym => (
          <div className="member-gym" key={gym.id}>
            <h3>
              {gym.name}
              <span>{gym.total.toLocaleString()}개</span>
            </h3>
            {gym.colors.length ? (
              <ul aria-label={`${gym.name} 색상별 완등`}>
                {gym.colors.map(color => (
                  <li
                    key={color.id}
                    title={`${color.name} ${color.count}개`}
                    aria-label={`${color.name} ${color.count}개`}
                  >
                    <span className="member-color" style={{backgroundColor: color.color}} aria-hidden="true" />
                    <strong>{color.count.toLocaleString()}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="member-empty">완등 기록이 없어요.</p>
            )}
          </div>
        ))}
      </section>
      <section aria-label="업적 목록">
        <div className="member-achievement-heading">
          <h3>
            업적 <span>{earned.length}개 획득</span>
          </h3>
          <button type="button" className="text-button" aria-pressed={showAll} onClick={() => setShowAll(!showAll)}>
            {showAll ? '획득만 보기' : '전체 보기'}
          </button>
        </div>
        {(showAll ? achievements : earned).length ? (
          <ul className="member-achievement-list">
            {(showAll ? achievements : earned).map(achievement => (
              <li key={achievement.id} className={achievement.earned ? 'earned' : 'locked'}>
                {achievement.earned ? (
                  <Award size={19} aria-hidden="true" />
                ) : (
                  <LockKeyhole size={18} aria-hidden="true" />
                )}
                <div>
                  <strong>
                    {achievement.name}
                    {achievement.featured && <span className="featured-chip">대표</span>}
                  </strong>
                  <p>{achievement.description}</p>
                  {!achievement.earned && (
                    <small>
                      {achievement.progress.toLocaleString()} / {achievement.target.toLocaleString()}
                    </small>
                  )}
                </div>
                <InfoButton title={achievement.name}>
                  <p>{achievement.description}</p>
                  <p>
                    {achievement.progress.toLocaleString()} / {achievement.target.toLocaleString()}
                  </p>
                </InfoButton>
              </li>
            ))}
          </ul>
        ) : (
          <p className="member-empty">획득한 업적이 없어요.</p>
        )}
      </section>
    </div>
  );
}
