import {Link} from 'react-router-dom';
import {useResource} from '@/hooks/useResource';
import type {ClimbingSummaryData} from '@/types/climbing';
import {ErrorNotice, Loading} from '@/components/ui';
export function ClimbingSummary() {
  const r = useResource<ClimbingSummaryData>('/me/climbing-summary');
  return (
    <section className="climbing-panel" aria-labelledby="climbing-summary-title">
      <div className="climbing-actions">
        <h2 id="climbing-summary-title">나의 클라이밍</h2>
        <Link className="text-link" to="/me?tab=climbing">
          기록 관리 ↗
        </Link>
      </div>
      {r.loading ? (
        <Loading />
      ) : r.error ? (
        <ErrorNotice message={r.error} retry={r.reload} />
      ) : (
        r.data && (
          <>
            <div className="climbing-stats">
              <div>
                <strong>{r.data.inputs.visits}</strong>
                <span>방문</span>
              </div>
              <div>
                <strong>{r.data.inputs.sends}</strong>
                <span>완등 문제</span>
              </div>
              <div>
                <strong>{r.data.inputs.gyms}</strong>
                <span>방문 암장</span>
              </div>
              <div>
                <strong>{r.data.inputs.earnedAchievements.length}</strong>
                <span>획득 업적</span>
              </div>
            </div>
            <details className="climbing-breakdown">
              <summary>집계 기준과 난이도별 기록</summary>
              <p>같은 날짜·같은 암장은 방문 1회로 집계하며, 완등 수는 합산합니다.</p>
              {r.data.inputs.byGrade.length > 0 ? (
                <ul>
                  {r.data.inputs.byGrade.map(g => (
                    <li key={g.gradeId}>
                      {g.gymName} · {g.name} <strong>{g.count}개</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>첫 완등 기록을 남겨보세요.</p>
              )}
            </details>
          </>
        )
      )}
    </section>
  );
}
