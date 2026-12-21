import {useRef, useState, type FormEvent} from 'react';
import {ErrorNotice} from '@/components/ui';
import {ClimbingColorPalette} from '@/components/ClimbingColorPalette';
import {api} from '@/apis/client';
import type {GymGrade, GymGradeInput} from '@/types/climbing';
import type {MeetupDetail} from '@/types/meetups';
export function MeetupResults({meetup, onSaved}: {meetup: MeetupDetail; onSaved: (meetup: MeetupDetail) => void}) {
  const [counts, setCounts] = useState<Record<string, number>>(() =>
    Object.fromEntries((meetup.myVisit?.sends ?? []).map(s => [s.gradeId, s.count]))
  );
  const [grades, setGrades] = useState(meetup.grades);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('');
  const [custom, setCustom] = useState(false),
    [name, setName] = useState(''),
    [color, setColor] = useState('#888888');
  const saving = useRef(false);
  async function addGrade(grade: GymGradeInput) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await api<{grade: GymGrade}>(`/gyms/${meetup.gymId}/grades`, {
        method: 'POST',
        body: JSON.stringify(grade),
      });
      setGrades(previous => {
        const before = previous.findIndex(existing => existing.id === grade.beforeGradeId);
        const index = before < 0 ? previous.length : before;
        return [...previous.slice(0, index), result.grade, ...previous.slice(index)];
      });
      setCustom(false);
      setName('');
    } catch (error) {
      setError(error instanceof Error ? error.message : '난이도를 추가하지 못했습니다.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await api<{meetup: MeetupDetail}>(`/meetups/${meetup.id}/result`, {
        method: 'PUT',
        body: JSON.stringify({
          sends: Object.entries(counts)
            .filter(([, count]) => count > 0)
            .map(([gradeId, count]) => ({gradeId, count})),
        }),
      });
      onSaved(result.meetup);
      setMessage('완등 기록을 저장했어요. 업적과 칭호에 반영됩니다.');
    } catch (error) {
      setError(error instanceof Error ? error.message : '기록을 저장하지 못했습니다.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="form-panel meetup-results">
      <h2>내 완등 기록</h2>
      <p className="market-muted">
        {meetup.gymName} · {meetup.scheduledOn}
      </p>
      {error && <ErrorNotice message={error} retry={null} />}
      {message && (
        <p className="notice success" role="status">
          {message}
        </p>
      )}
      <form onSubmit={save}>
        <fieldset disabled={busy}>
          <ClimbingColorPalette grades={grades} disabled={busy} onSelect={addGrade} />
          <div className="grade-counters">
            {grades.map(g => (
              <div className="grade-counter" key={g.id}>
                <label htmlFor={`meetup-count-${g.id}`}>
                  <i style={{background: g.color}} />
                  {g.name}
                </label>
                <div>
                  <button
                    type="button"
                    aria-label={`${g.name} 1개 빼기`}
                    disabled={!counts[g.id]}
                    onClick={() =>
                      setCounts(previous => ({...previous, [g.id]: Math.max(0, (previous[g.id] ?? 0) - 1)}))
                    }
                  >
                    −
                  </button>
                  <input
                    id={`meetup-count-${g.id}`}
                    type="number"
                    min={0}
                    max={999}
                    step={1}
                    value={counts[g.id] ?? 0}
                    onChange={e =>
                      setCounts(previous => ({
                        ...previous,
                        [g.id]: Math.min(999, Math.max(0, Math.floor(Number(e.target.value) || 0))),
                      }))
                    }
                  />
                  <button
                    type="button"
                    aria-label={`${g.name} 1개 더하기`}
                    disabled={counts[g.id] >= 999}
                    onClick={() =>
                      setCounts(previous => ({...previous, [g.id]: Math.min(999, (previous[g.id] ?? 0) + 1)}))
                    }
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
          <button
            type="button"
            className="text-button"
            disabled={grades.length >= 40}
            onClick={() => setCustom(!custom)}
          >
            + 난이도 추가
          </button>
          {custom && (
            <div className="meetup-custom-grade">
              <label>
                난이도 이름
                <input maxLength={30} value={name} onChange={e => setName(e.target.value)} placeholder="예: 빨강" />
              </label>
              <label>
                색상
                <input type="color" value={color} onChange={e => setColor(e.target.value)} />
              </label>
              <button
                type="button"
                className="button button-outline button-small"
                disabled={!name.trim() || busy}
                onClick={() => addGrade({name, color, beforeGradeId: null})}
              >
                난이도 등록
              </button>
            </div>
          )}
          <div className="meetup-actions">
            <strong>총 {Object.values(counts).reduce((sum, count) => sum + count, 0)}개</strong>
            <button className="button button-dark" disabled={busy}>
              {busy ? '저장 중…' : '완등 기록 저장'}
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
