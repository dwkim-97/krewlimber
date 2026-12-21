// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach, expect, it, vi} from 'vitest';
import {GymDirectorySearch} from '../src/components/GymDirectorySearch';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('searches only on demand and paginates the submitted query without bulk collection or storage', async () => {
  const paths: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      paths.push(path);
      return new Response(
        JSON.stringify(
          path === '/api/gyms/discovery'
            ? {configured: true, regions: ['서울', '경기 성남시']}
            : {
                places: [
                  {
                    id: '123',
                    place_name: '실시간 암장',
                    road_address_name: '경기 성남시',
                    address_name: '',
                    x: '127',
                    y: '37',
                  },
                ],
                page: new URL('http://localhost' + path).searchParams.get('page') === '2' ? 2 : 1,
                isEnd: false,
                limitReached: true,
              }
        )
      );
    })
  );
  render(
    <MemoryRouter>
      <GymDirectorySearch gyms={[]} />
    </MemoryRouter>
  );
  await waitFor(() => expect((screen.getByRole('button', {name: '검색'}) as HTMLButtonElement).disabled).toBe(false));
  expect(paths).toEqual(['/api/gyms/discovery']);
  fireEvent.change(screen.getByLabelText('지역'), {target: {value: '경기 성남시'}});
  fireEvent.change(screen.getByLabelText('암장 이름'), {target: {value: '더클라임'}});
  fireEvent.click(screen.getByRole('button', {name: '검색'}));
  await screen.findByText('실시간 암장');
  expect(screen.getByRole('link', {name: '카카오맵 ↗'}).getAttribute('href')).toBe('https://place.map.kakao.com/123');
  fireEvent.change(screen.getByLabelText('암장 이름'), {target: {value: '변경한 입력'}});
  fireEvent.click(screen.getByRole('button', {name: '다음'}));
  await screen.findByText('경기 성남시 · 2페이지 · 1곳');
  const requested = new URL('http://localhost' + paths.at(-1));
  expect(requested.searchParams.get('query')).toBe('더클라임');
  expect(requested.searchParams.get('page')).toBe('2');
  expect(paths).toHaveLength(3);
  expect(screen.queryByRole('button', {name: /가져오기|등록하기/})).toBeNull();
});
it('keeps unavailable live search separate from the existing local catalog', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({configured: false, regions: ['서울', '경기']})))
  );
  render(
    <MemoryRouter>
      <GymDirectorySearch gyms={[]} />
    </MemoryRouter>
  );
  await screen.findByText('카카오맵 검색을 준비 중이에요.');
  expect((screen.getByRole('button', {name: '검색'}) as HTMLButtonElement).disabled).toBe(true);
});
