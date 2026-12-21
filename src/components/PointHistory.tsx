import type {Wallet} from '@/types/boards';

export function PointHistory({
  wallet,
  onPageChange,
  disabled,
}: {
  wallet: Wallet;
  onPageChange: (page: number) => void;
  disabled: boolean;
}) {
  const pages = Math.max(1, Math.ceil(wallet.total / wallet.pageSize));
  return (
    <>
      <h3 className="market-subtitle">포인트 적립·사용 내역 · 전체 {wallet.total.toLocaleString('ko-KR')}건</h3>
      {wallet.entries.length ? (
        <ul className="point-entry-list">
          {wallet.entries.map(entry => (
            <li key={entry.id}>
              <div>
                <strong>{entry.reason}</strong>
                <span>
                  {new Date(entry.createdAt).toLocaleDateString('ko-KR')} · {entry.actor}
                </span>
              </div>
              <strong className={entry.amount > 0 ? 'point-positive' : ''}>
                {entry.amount > 0 ? '+' : ''}
                {entry.amount.toLocaleString('ko-KR')} P
              </strong>
            </li>
          ))}
        </ul>
      ) : (
        <p className="market-muted">아직 포인트 내역이 없어요.</p>
      )}
      {pages > 1 && (
        <nav className="market-pagination" aria-label="포인트 내역 페이지">
          <button disabled={disabled || wallet.page <= 1} onClick={() => onPageChange(wallet.page - 1)}>
            이전
          </button>
          <span>
            {wallet.page} / {pages}
          </span>
          <button disabled={disabled || wallet.page >= pages} onClick={() => onPageChange(wallet.page + 1)}>
            다음
          </button>
        </nav>
      )}
    </>
  );
}
