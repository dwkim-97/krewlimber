import {Check, Trash2} from 'lucide-react';
import {useState, type FormEvent} from 'react';
import {EmptyState, ErrorNotice, Loading} from '@/components/ui';
import {useResource} from '@/hooks/useResource';
import {api} from '@/apis/client';
import type {AdminProgression as ProgressionData} from '@/types';
import {conditionLabel} from '@/consts/achievement-conditions';

export function AdminProgression({mode}: {mode: 'activity' | 'achievements'}) {
  const [quarter, setQuarter] = useState('');
  const resource = useResource<ProgressionData>(
    `/admin/progression${quarter ? `?quarter=${encodeURIComponent(quarter)}` : ''}`
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [memberId, setMemberId] = useState('');
  const data = resource.data;
  function queryQuarter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = `${form.get('year')}-Q${form.get('quarter')}`;
    setError('');
    setMessage('');
    if (next === data?.quarter) resource.reload();
    else setQuarter(next);
  }
  async function remove(id: string, name: string) {
    if (!window.confirm(`“${name}” 업적을 삭제할까요? 회원의 대표 선택도 해제됩니다.`)) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api(`/admin/achievements/${id}`, {method: 'DELETE'});
      resource.reload();
      setMessage('업적을 삭제했습니다.');
    } catch (error) {
      setError(error instanceof Error ? error.message : '삭제하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }
  if (resource.loading) return <Loading />;
  if (resource.error) return <ErrorNotice message={resource.error} retry={resource.reload} />;
  if (!data) return null;
  const selected = data.users.find(member => member.id === memberId) ?? data.users[0] ?? null;
  return (
    <>
      {error && <ErrorNotice message={error} retry={null} />}{' '}
      {message && (
        <div className="notice success" role="status">
          <Check size={17} />
          {message}
        </div>
      )}
      {mode === 'activity' ? (
        <section className="form-panel activity-editor">
          <div className="activity-selects">
            <form className="quarter-picker" key={data.quarter} onSubmit={queryQuarter}>
              <label>
                연도
                <input
                  name="year"
                  aria-label="활동 기록 연도"
                  type="number"
                  min={1000}
                  max={9999}
                  step={1}
                  required
                  defaultValue={Number(data.quarter.slice(0, 4))}
                />
              </label>
              <label>
                분기
                <select name="quarter" aria-label="활동 기록 분기" defaultValue={data.quarter.slice(-1)}>
                  {[1, 2, 3, 4].map(value => (
                    <option value={value} key={value}>
                      {value}분기
                    </option>
                  ))}
                </select>
              </label>
              <button className="button button-outline button-small" aria-label="분기 조회">
                조회
              </button>
            </form>
            <label>
              회원
              <select
                aria-label="활동 기록 회원"
                value={selected?.id ?? ''}
                onChange={event => setMemberId(event.target.value)}
              >
                {data.users.map(member => (
                  <option key={member.id} value={member.id}>
                    {member.nickname} (@{member.username})
                  </option>
                ))}
              </select>
            </label>
          </div>
          {selected ? (
            <div>
              <p className="market-muted">등반 기록과 종료된 번개의 참석 내역으로 자동 집계합니다.</p>
              <dl className="activity-count-grid">
                {data.metrics.map(metric => (
                  <div key={metric.id}>
                    <dt>{metric.label}</dt>
                    <dd>
                      {selected.counts[metric.id].toLocaleString()} {metric.unit}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : (
            <EmptyState title="등록된 회원이 없어요" description="회원 가입 후 기록을 입력할 수 있습니다." />
          )}
        </section>
      ) : (
        <div className="admin-achievements-existing">
          <section className="admin-achievement-list">
            {data.achievements.map(item => (
              <article key={item.id}>
                <div>
                  <h3>{item.name}</h3>
                  <p>{item.description}</p>
                  {item.condition && (
                    <p className="achievement-rule-caption">{conditionLabel(item.condition, item.target)}</p>
                  )}
                </div>
                <button
                  className="icon-button danger"
                  aria-label={`${item.name} 삭제`}
                  disabled={busy}
                  onClick={() => remove(item.id, item.name)}
                >
                  <Trash2 size={17} />
                </button>
              </article>
            ))}
          </section>
        </div>
      )}
    </>
  );
}
