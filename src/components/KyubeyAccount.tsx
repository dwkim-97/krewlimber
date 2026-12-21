import {useState} from 'react';
import {MessageCircle, RefreshCw} from 'lucide-react';
import {api} from '@/apis/client';
import {useResource} from '@/hooks/useResource';
import {ErrorNotice} from './ui';
export function KyubeyAccount() {
  const resource = useResource<{enabled: boolean; linked: boolean}>('/me/kyubey');
  const [code, setCode] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function act(disconnect = false) {
    setBusy(true);
    setError('');
    try {
      if (disconnect) {
        await api('/me/kyubey', {method: 'DELETE'});
        setCode('');
        resource.reload();
      } else {
        const result = await api<{code: string}>('/me/kyubey/link-code', {method: 'POST'});
        setCode(result.code);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="form-panel" aria-label="큐베 계정 연결">
      <div className="panel-title">
        <h2>
          <MessageCircle size={19} /> 큐베 완등 기록
        </h2>
      </div>
      {resource.error ? (
        <ErrorNotice message={resource.error} retry={resource.reload} />
      ) : resource.loading ? (
        <p>연결 상태를 확인하고 있어요.</p>
      ) : !resource.data?.enabled ? (
        <p className="climbing-help">큐베 연동 준비 중이에요. 운영진 설정이 완료되면 연결할 수 있어요.</p>
      ) : (
        <>
          <p className="climbing-help">
            {resource.data.linked
              ? '큐베 계정이 연결되어 있어요. 지정된 크루 톡방에서 완등 기록을 보낼 수 있어요.'
              : '연결 코드를 발급하고 지정된 크루 톡방에 아래 명령을 입력하세요. 코드는 10분 동안 한 번만 사용할 수 있어요.'}
          </p>
          {!resource.data.linked && code && (
            <p className="kyubey-link-code">
              <code>!크루연결 {code}</code>
            </p>
          )}
          <div className="form-footer">
            <button
              type="button"
              className="button button-outline button-small"
              disabled={busy}
              onClick={() => void act(!!resource.data?.linked)}
            >
              {resource.data.linked ? '큐베 연결 해제' : code ? '코드 다시 발급' : '연결 코드 발급'}
            </button>
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => {
                setCode('');
                resource.reload();
              }}
            >
              <RefreshCw size={14} /> 연결 상태 새로고침
            </button>
          </div>
          <p className="climbing-help">
            <code>!완등 2026-11-09 더클라임강남점 보라1개 핑크2개</code>
            <br />
            조회: !내현황 / !전체현황 (날짜 생략 시 오늘, 날짜 또는 전체 입력 가능). 같은 날짜·암장에 다시 입력하면 기존
            완등 수를 전체 교체해요. 번개 참석 기록은 앱에서 수정해주세요.
          </p>
        </>
      )}
      {error && <ErrorNotice message={error} retry={null} />}
    </section>
  );
}
