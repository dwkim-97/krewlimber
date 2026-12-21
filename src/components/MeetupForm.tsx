import {useEffect, useRef, useState, type FormEvent} from 'react';
import {useNavigate} from 'react-router-dom';
import {api, ApiRequestError} from '@/apis/client';
import {ErrorNotice, Loading} from '@/components/ui';
import {useResource} from '@/hooks/useResource';
import type {Gym} from '@/types/climbing';
import type {MeetupCategory, MeetupDetail} from '@/types/meetups';
import {MEETUP_CATEGORIES, SIMILAR_MEETUP_WARNING} from '@/consts/meetups';
import {climbingToday} from '@/utils/climbing-date';
interface CreationInput {
  title: string;
  description: string;
  gymId: string | null;
  gymName: string;
  scheduledOn: string;
  category: MeetupCategory;
  requestId: string;
}
export function MeetupForm() {
  const gyms = useResource<{gyms: Gym[]}>('/gyms');
  const navigate = useNavigate();
  const [gymId, setGymId] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState<CreationInput | null>(null);
  const saving = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (warning) element?.showModal();
    return () => element?.close();
  }, [warning]);
  const intent = useRef<{input: string; requestId: string} | null>(null);
  async function create(input: CreationInput, allowDuplicate: boolean) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await api<{meetup: MeetupDetail}>('/meetups', {
        method: 'POST',
        body: JSON.stringify({...input, allowDuplicate}),
      });
      navigate(`/meetups/${result.meetup.id}`);
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409 && error.message === SIMILAR_MEETUP_WARNING)
        setWarning(input);
      else setError(error instanceof Error ? error.message : '번개를 만들지 못했습니다.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const fields = {
      title: String(data.get('title')).trim(),
      description: String(data.get('description')).trim(),
      gymId: gymId === 'custom' ? null : gymId,
      gymName: gymId === 'custom' ? String(data.get('gymName')).trim() : '',
      scheduledOn: String(data.get('scheduledOn')),
      category: String(data.get('category')) as MeetupCategory,
    };
    const snapshot = JSON.stringify(fields);
    if (intent.current?.input !== snapshot) intent.current = {input: snapshot, requestId: crypto.randomUUID()};
    void create({...fields, requestId: intent.current!.requestId}, false);
  }
  if (gyms.loading) return <Loading />;
  if (gyms.error) return <ErrorNotice message={gyms.error} retry={gyms.reload} />;
  return (
    <>
      {error && !warning && <ErrorNotice message={error} retry={null} />}
      <form className="form-panel meetup-form" onSubmit={submit}>
        <fieldset disabled={busy || warning !== null}>
          <label>
            제목
            <input name="title" required maxLength={100} placeholder="함께 오를 크루를 찾아요" />
          </label>
          <div className="form-grid">
            <label>
              날짜
              <input name="scheduledOn" type="date" defaultValue={climbingToday()} required />
            </label>
            <label>
              종목
              <select name="category" defaultValue="bouldering">
                {Object.entries(MEETUP_CATEGORIES).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            암장 검색
            <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="암장·지점 이름" />
          </label>
          <label>
            암장
            <select value={gymId} onChange={e => setGymId(e.target.value)} required>
              <option value="">암장을 선택해주세요</option>
              {(gyms.data?.gyms ?? [])
                .filter(g => g.id === gymId || g.name.toLowerCase().includes(query.toLowerCase()))
                .map(g => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              <option value="custom">직접 입력</option>
            </select>
          </label>
          {gymId === 'custom' && (
            <label>
              암장 이름
              <input name="gymName" required maxLength={100} placeholder="암장·지점 이름을 정확히 입력해주세요" />
            </label>
          )}
          <label>
            내용
            <textarea name="description" rows={4} maxLength={2000} placeholder="모이는 시간과 장소를 알려주세요" />
          </label>
          <button className="button button-dark" disabled={busy}>
            {busy ? '만드는 중…' : '번개 만들기'}
          </button>
        </fieldset>
      </form>
      {warning && (
        <dialog
          ref={dialog}
          onCancel={event => {
            event.preventDefault();
            if (!busy) setWarning(null);
          }}
          className="meetup-modal"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="similar-meetup-title"
          aria-describedby="similar-meetup-description"
        >
          <h2 id="similar-meetup-title">비슷한 번개가 있어요</h2>
          <p id="similar-meetup-description">{SIMILAR_MEETUP_WARNING}</p>
          {error && <ErrorNotice message={error} retry={null} />}
          <div className="meetup-actions">
            <button autoFocus className="button button-outline" disabled={busy} onClick={() => setWarning(null)}>
              취소
            </button>
            <button className="button button-dark" disabled={busy} onClick={() => create(warning, true)}>
              {busy ? '만드는 중…' : '확인'}
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}
