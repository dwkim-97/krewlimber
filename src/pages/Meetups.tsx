import {CalendarDays, MapPin, Plus, Users, Zap} from 'lucide-react';
import {useRef, useState} from 'react';
import {Link, useParams, useSearchParams} from 'react-router-dom';
import {api} from '@/apis/client';
import {connectKakao, kakaoCallbackMessage} from '@/apis/kakao-account';
import {MeetupForm} from '@/components/MeetupForm';
import {MeetupFinish} from '@/components/MeetupFinish';
import {MeetupResults} from '@/components/MeetupResults';
import {EmptyState, ErrorNotice, Loading, PageHeading} from '@/components/ui';
import {useResource} from '@/hooks/useResource';
import {useSession} from '@/hooks/useSession';
import type {Page} from '@/types/boards';
import type {Meetup, MeetupDetail} from '@/types/meetups';
import type {CalendarAction, MeetupCalendarStatus} from '@/types/kakao';
import {MEETUP_CATEGORIES} from '@/consts/meetups';
import {climbingToday} from '@/utils/climbing-date';
import '@/styles/meetups.css';
import '@/styles/climbing.css';
import '@/styles/kakao.css';
export function Meetups() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const resource = useResource<Page<Meetup>>(`/meetups?page=${page}`);
  return (
    <div className="page-shell meetup-page">
      <PageHeading title="번개">
        <Link className="button button-dark button-small" to="/meetups/new">
          <Plus size={16} />
          번개 만들기
        </Link>
      </PageHeading>
      {resource.loading ? (
        <Loading />
      ) : resource.error ? (
        <ErrorNotice message={resource.error} retry={resource.reload} />
      ) : resource.data?.items.length ? (
        <>
          <div className="meetup-list">
            {resource.data.items.map(meetup => (
              <Link className="meetup-list-item" key={meetup.id} to={`/meetups/${meetup.id}`}>
                <div className="meetup-date">
                  <CalendarDays size={20} />
                  <strong>{meetup.scheduledOn.slice(5).replace('-', '.')}</strong>
                  <small>{meetup.scheduledOn.slice(0, 4)}</small>
                </div>
                <div className="meetup-list-main">
                  <div className="meetup-tags">
                    <span className={`meetup-category ${meetup.category}`}>{MEETUP_CATEGORIES[meetup.category]}</span>
                    <span className={`meetup-status ${meetup.status}`}>
                      {meetup.status === 'finished' ? '종료' : '모집 중'}
                    </span>
                    {meetup.joined && <span>참여 중</span>}
                  </div>
                  <h2>{meetup.title}</h2>
                  <p>
                    <MapPin size={14} />
                    {meetup.gymName}
                  </p>
                  <small>
                    {meetup.creatorName} · <Users size={12} />
                    {meetup.participantCount}명
                  </small>
                </div>
                <Zap size={22} className="meetup-list-arrow" />
              </Link>
            ))}
          </div>
          {resource.data.total > resource.data.pageSize && (
            <nav className="market-pagination" aria-label="번개 페이지">
              <button
                disabled={resource.data.page <= 1}
                onClick={() => setParams({page: String(resource.data!.page - 1)})}
              >
                이전
              </button>
              <span>
                {resource.data.page} / {Math.ceil(resource.data.total / resource.data.pageSize)}
              </span>
              <button
                disabled={resource.data.page * resource.data.pageSize >= resource.data.total}
                onClick={() => setParams({page: String(resource.data!.page + 1)})}
              >
                다음
              </button>
            </nav>
          )}
        </>
      ) : (
        <EmptyState title="첫 번개를 열어보세요" description="함께 오를 크루를 모아보세요." />
      )}
    </div>
  );
}
export function MeetupCreate() {
  return (
    <div className="page-shell meetup-page">
      <PageHeading title="번개 만들기">
        <Link className="text-link" to="/meetups">
          목록으로
        </Link>
      </PageHeading>
      <MeetupForm />
    </div>
  );
}
export function MeetupPage() {
  const {id} = useParams();
  return <MeetupDetailPage key={id} id={id ?? ''} />;
}
function MeetupDetailPage({id}: {id: string}) {
  const resource = useResource<{meetup: MeetupDetail}>(`/meetups/${id}`);
  const calendarResource = useResource<MeetupCalendarStatus>(`/meetups/${id}/calendar`);
  const [params] = useSearchParams();
  const [addToCalendar, setAddToCalendar] = useState(false);
  const [calendarMessage, setCalendarMessage] = useState('');
  const {user} = useSession();
  const [ending, setEnding] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const saving = useRef(false);
  async function participation(join: boolean) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await api<{meetup: MeetupDetail; calendar: CalendarAction | null}>(
        `/meetups/${id}/participation`,
        {
          method: join ? 'PUT' : 'DELETE',
          ...(join ? {body: JSON.stringify({addToCalendar})} : {}),
        }
      );
      resource.setData({meetup: result.meetup});
      setCalendarMessage(result.calendar?.message || (join ? '참여했어요.' : '참여를 취소했어요.'));
      calendarResource.reload();
    } catch (error) {
      setError(error instanceof Error ? error.message : '참여 상태를 변경하지 못했습니다.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  async function calendarAction(action: 'connect' | 'add' | 'remove') {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    setCalendarMessage('');
    try {
      if (action === 'connect') await connectKakao(true, id);
      else {
        const result = await api<CalendarAction>(`/meetups/${id}/calendar`, {
          method: action === 'add' ? 'POST' : 'DELETE',
        });
        setCalendarMessage(result.message);
        calendarResource.reload();
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : '톡캘린더를 변경하지 못했습니다.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  if (resource.loading) return <Loading />;
  if (resource.error)
    return (
      <div className="page-shell">
        <ErrorNotice message={resource.error} retry={resource.reload} />
      </div>
    );
  if (!resource.data) return null;
  const {meetup} = resource.data,
    host = meetup.creatorId === user?.id,
    own = meetup.participants.find(p => p.userId === user?.id);
  const calendar = calendarResource.data;
  const calendarReady = !!(
    calendar?.configured &&
    calendar.calendarEnabled &&
    calendar.connected &&
    calendar.calendarGranted
  );
  function saved(meetup: MeetupDetail) {
    resource.setData({meetup});
    setEnding(false);
  }
  return (
    <div className="page-shell meetup-page">
      <PageHeading title={meetup.title}>
        <Link className="text-link" to="/meetups">
          번개 목록
        </Link>
      </PageHeading>
      {error && <ErrorNotice message={error} retry={resource.reload} />}
      <section className="form-panel meetup-overview">
        <div className="meetup-tags">
          <span className={`meetup-category ${meetup.category}`}>{MEETUP_CATEGORIES[meetup.category]}</span>
          <span className={`meetup-status ${meetup.status}`}>{meetup.status === 'finished' ? '종료' : '모집 중'}</span>
        </div>
        <dl className="meetup-info">
          <div>
            <dt>
              <CalendarDays size={17} />
              날짜
            </dt>
            <dd>{meetup.scheduledOn}</dd>
          </div>
          <div>
            <dt>
              <MapPin size={17} />
              암장
            </dt>
            <dd>{meetup.gymName}</dd>
          </div>
          <div>
            <dt>
              <Users size={17} />
              생성자
            </dt>
            <dd>{meetup.creatorName}</dd>
          </div>
        </dl>
        {meetup.description && <p className="meetup-description">{meetup.description}</p>}
        <div className="meetup-calendar" aria-label="톡캘린더 등록">
          <h3>톡캘린더</h3>
          {calendarResource.error ? (
            <ErrorNotice message={calendarResource.error} retry={calendarResource.reload} />
          ) : calendarResource.loading ? (
            <p>연결 확인 중…</p>
          ) : calendar?.eventStatus === 'uncertain' ? (
            <p>등록 여부를 톡캘린더에서 확인해주세요. 중복 등록을 방지하고 있어요.</p>
          ) : calendar?.eventStatus === 'registered' ? (
            <div className="kakao-actions">
              <span>등록됨</span>
              <button type="button" className="text-button" disabled={busy} onClick={() => calendarAction('remove')}>
                일정 삭제
              </button>
            </div>
          ) : !calendar?.configured || !calendar.calendarEnabled ? (
            <p className="market-muted">톡캘린더 연동 준비 중이에요.</p>
          ) : !calendarReady ? (
            <button
              type="button"
              className="button button-kakao button-small"
              disabled={busy}
              onClick={() => calendarAction('connect')}
            >
              {calendar.connected ? '톡캘린더 이용 동의' : '카카오 계정 연결'}
            </button>
          ) : (
            meetup.status === 'open' &&
            (meetup.joined ? (
              <button
                type="button"
                className="button button-kakao button-small"
                disabled={busy}
                onClick={() => calendarAction('add')}
              >
                톡캘린더에 등록
              </button>
            ) : (
              <label className="kakao-calendar-choice">
                <input
                  type="checkbox"
                  checked={addToCalendar}
                  disabled={busy}
                  onChange={event => setAddToCalendar(event.target.checked)}
                />
                참여 시 톡캘린더에도 등록
              </label>
            ))
          )}
          {meetup.status === 'open' && calendarReady && !calendar?.eventStatus && (
            <p className="market-muted">종일 일정으로 등록해요.</p>
          )}
          {(calendarMessage || kakaoCallbackMessage(params.get('kakao'))) && (
            <p className="notice" role="status">
              {calendarMessage || kakaoCallbackMessage(params.get('kakao'))}
            </p>
          )}
        </div>
        {meetup.status === 'open' && (
          <div className="meetup-actions">
            {!host && (
              <button
                className={`button ${meetup.joined ? 'button-outline' : 'button-dark'}`}
                disabled={busy}
                onClick={() => participation(!meetup.joined)}
              >
                {busy ? '저장 중…' : meetup.joined ? '참여 취소' : '참여하기'}
              </button>
            )}
            {host && (
              <button
                className="button button-dark"
                disabled={meetup.scheduledOn > climbingToday() || ending}
                onClick={() => setEnding(true)}
              >
                번개 종료
              </button>
            )}
            {host && meetup.scheduledOn > climbingToday() && (
              <small className="market-muted">번개 당일부터 종료할 수 있어요.</small>
            )}
          </div>
        )}
      </section>
      <section className="form-panel">
        <h2>
          참여자 <span className="market-muted">{meetup.participantCount}명</span>
        </h2>
        <ul className="meetup-participants">
          {meetup.participants.map(p => (
            <li key={p.userId}>
              <span>
                {p.nickname}
                {p.userId === meetup.creatorId && <small>생성자</small>}
              </span>
              <strong className={p.attended === false ? 'meetup-absent' : ''}>
                {p.attended === null ? '참여 예정' : p.attended ? '참석' : '불참'}
              </strong>
            </li>
          ))}
        </ul>
      </section>
      {ending && host && meetup.status === 'open' && (
        <MeetupFinish meetup={meetup} onSaved={saved} onCancel={() => setEnding(false)} />
      )}
      {meetup.status === 'finished' && (
        <>
          <section className="form-panel">
            <h2>모임 사진</h2>
            <div className="meetup-gallery">
              {meetup.photos.map((url, index) => (
                <a key={url} href={url} target="_blank" rel="noreferrer">
                  <img src={url} alt={`모임 사진 ${index + 1}`} loading="lazy" />
                </a>
              ))}
            </div>
          </section>
          {own?.attended ? (
            <MeetupResults meetup={meetup} onSaved={updated => resource.setData({meetup: updated})} />
          ) : (
            <p className="notice">
              {own ? '불참으로 확정되어 완등 기록을 입력할 수 없어요.' : '참석한 회원만 완등 기록을 입력할 수 있어요.'}
            </p>
          )}
        </>
      )}
      <Link className="text-link" to="/climbing">
        내 등반 기록 ↗
      </Link>
    </div>
  );
}
