import {useEffect, useRef, useState, type FormEvent} from 'react';
import {MapPin, Search} from 'lucide-react';
import {Link} from 'react-router-dom';
import {api} from '@/apis/client';
import type {Place} from '@/apis/kakao';
import {useResource} from '@/hooks/useResource';
import type {Gym} from '@/types/climbing';

interface SearchResult {
  places: Place[];
  page: number;
  isEnd: boolean;
  limitReached: boolean;
}
export function GymDirectorySearch({gyms}: {gyms: Gym[]}) {
  const settings = useResource<{regions: string[]; configured: boolean}>('/gyms/discovery');
  const [region, setRegion] = useState('서울');
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState({region: '서울', query: ''});
  const [result, setResult] = useState<SearchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function search(input: {region: string; query: string}, page: number) {
    controller.current?.abort();
    controller.current = new AbortController();
    const signal = controller.current.signal;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const params = new URLSearchParams({...input, page: String(page)});
      const data = await api<SearchResult>(`/gyms/discover?${params}`, {signal});
      if (!signal.aborted) {
        setResult(data);
        setSubmitted(input);
      }
    } catch (e) {
      if (!signal.aborted) setError((e as Error).message);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    void search({region, query: query.trim()}, 1);
  }
  return (
    <section className="climbing-panel gym-discovery" aria-label="카카오맵 암장 검색">
      <h2>카카오맵 암장 검색</h2>
      <form className="gym-discovery-form" onSubmit={submit}>
        <label>
          지역
          <select value={region} onChange={event => setRegion(event.target.value)} disabled={busy}>
            {(settings.data?.regions ?? ['서울', '경기']).map(name => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          암장 이름
          <input
            type="search"
            placeholder="비우면 지역 내 클라이밍 암장 검색"
            maxLength={100}
            value={query}
            onChange={event => setQuery(event.target.value)}
          />
        </label>
        <button
          className="button button-dark"
          disabled={busy || settings.loading || !settings.data?.configured}
          aria-busy={busy}
        >
          <Search size={15} aria-hidden="true" /> {busy ? '검색 중…' : '검색'}
        </button>
      </form>
      {settings.data && !settings.data.configured && <p>카카오맵 검색을 준비 중이에요.</p>}
      {(error || settings.error) && (
        <p role="alert" className="form-error">
          {error || settings.error}
        </p>
      )}
      {result && (
        <>
          <p role="status">
            {submitted.region} · {result.page}페이지 · {result.places.length}곳
          </p>
          {result.limitReached && <p>최대 45곳까지 볼 수 있어요. 구·시군이나 암장 이름을 좁혀 검색해보세요.</p>}
          {!result.places.length && <p>검색 결과가 없어요. 지역이나 이름을 바꿔보세요.</p>}
          <div className="gym-card-grid">
            {result.places.map(place => {
              const registered = gyms.find(gym => gym.placeId === place.id);
              return (
                <article className="gym-card" key={place.id}>
                  <strong>
                    <MapPin size={14} aria-hidden="true" /> {place.place_name}
                  </strong>
                  <p className="gym-card-address">{place.road_address_name || place.address_name}</p>
                  <div className="gym-card-bottom">
                    <a href={`https://place.map.kakao.com/${place.id}`} target="_blank" rel="noopener noreferrer">
                      카카오맵 ↗
                    </a>
                    {registered && <Link to={`/climbing?gym=${registered.id}`}>등반 기록</Link>}
                  </div>
                </article>
              );
            })}
          </div>
          <div className="gym-discovery-pagination" aria-label="암장 검색 페이지">
            <button
              type="button"
              className="button button-outline button-small"
              disabled={busy || result.page === 1}
              onClick={() => void search(submitted, result.page - 1)}
            >
              이전
            </button>
            <span>{result.page}</span>
            <button
              type="button"
              className="button button-outline button-small"
              disabled={busy || result.isEnd}
              onClick={() => void search(submitted, result.page + 1)}
            >
              다음
            </button>
          </div>
        </>
      )}
    </section>
  );
}
