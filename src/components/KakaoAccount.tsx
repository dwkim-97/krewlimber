import {useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {MessageCircle} from 'lucide-react';
import {api} from '@/apis/client';
import {connectKakao, kakaoCallbackMessage} from '@/apis/kakao-account';
import {useResource} from '@/hooks/useResource';
import {ErrorNotice} from './ui';
import type {KakaoStatus} from '@/types/kakao';
import '@/styles/kakao.css';

export function KakaoAccount() {
  const resource = useResource<KakaoStatus>('/me/kakao');
  const [params, setParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function act(action: 'connect' | 'calendar' | 'disconnect') {
    setBusy(true);
    setError('');
    setMessage('');
    if (params.has('kakao')) {
      const next = new URLSearchParams(params);
      next.delete('kakao');
      setParams(next, {replace: true});
    }
    try {
      if (action === 'disconnect') {
        await api('/me/kakao', {method: 'DELETE'});
        resource.reload();
        setMessage('사이트 연결을 해제했어요. 기존 캘린더 일정은 유지됩니다.');
      } else await connectKakao(action === 'calendar', null);
    } catch (error) {
      setError(error instanceof Error ? error.message : '카카오 연결을 변경하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }
  const status = resource.data;
  const callbackMessage = kakaoCallbackMessage(params.get('kakao'));
  return (
    <section className="form-panel kakao-account" aria-label="카카오 계정 연결">
      <div className="panel-title">
        <h2>
          <MessageCircle size={19} /> 카카오 계정
        </h2>
      </div>
      {resource.error ? (
        <ErrorNotice message={resource.error} retry={resource.reload} />
      ) : resource.loading ? (
        <p>연결 확인 중…</p>
      ) : (
        status && (
          <>
            <p>
              {!status.configured
                ? '카카오 연동 준비 중이에요.'
                : status.connected
                  ? '연결됨'
                  : '연결하면 번개를 톡캘린더에 담을 수 있어요.'}
            </p>
            {status.connected && (
              <p className="market-muted">
                톡캘린더{' '}
                {status.calendarGranted ? '이용 동의 완료' : status.calendarEnabled ? '이용 동의 필요' : '연동 준비 중'}
              </p>
            )}
            <div className="kakao-actions">
              <button
                type="button"
                className="button button-kakao button-small"
                disabled={busy || !status.configured}
                onClick={() => act('connect')}
              >
                {status.connected ? '카카오 다시 연결' : '카카오 계정 연결'}
              </button>
              {status.connected && status.configured && status.calendarEnabled && !status.calendarGranted && (
                <button
                  type="button"
                  className="button button-outline button-small"
                  disabled={busy}
                  onClick={() => act('calendar')}
                >
                  톡캘린더 이용 동의
                </button>
              )}
              {status.connected && (
                <button type="button" className="text-button" disabled={busy} onClick={() => act('disconnect')}>
                  사이트 연결 해제
                </button>
              )}
            </div>
            {status.connected && (
              <small className="market-muted">연결을 해제해도 이미 등록한 일정은 남아 있어요.</small>
            )}
          </>
        )
      )}
      {(message || callbackMessage) && (
        <p role="status" className="notice">
          {message || callbackMessage}
        </p>
      )}
      {error && <ErrorNotice message={error} retry={null} />}
    </section>
  );
}
