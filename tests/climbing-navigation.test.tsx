// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import {MemoryRouter, Route, Routes, useLocation} from 'react-router-dom';
import {Me} from '../src/pages/Me';
import {Climbing} from '../src/pages/Climbing';
import {SessionContext} from '../src/stores/session';
const user = {
  id: 'test',
  username: 'test',
  nickname: '테스트',
  instagramUrl: '',
  fullName: '홍길동',
  role: 'member' as const,
  status: 'approved' as const,
  createdAt: '2026-01-01',
  bio: '',
  grade: '입문' as const,
  gym: '',
  location: '',
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function Destination() {
  const location = useLocation();
  return <p>{location.pathname + location.search}</p>;
}
it('redirects legacy profile record links to the standalone page with the selected gym', async () => {
  render(
    <SessionContext.Provider value={{user, loading: false, error: '', refresh: async () => user}}>
      <MemoryRouter initialEntries={['/me?tab=climbing&gym=gym-test']}>
        <Routes>
          <Route path="/me" element={<Me />} />
          <Route path="/climbing" element={<Destination />} />
        </Routes>
      </MemoryRouter>
    </SessionContext.Provider>
  );
  expect(await screen.findByText('/climbing?gym=gym-test')).toBeTruthy();
});
it('opens a separate record page from the profile and keeps the history below the form', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async (path: string) =>
        new Response(
          JSON.stringify(
            path === '/api/gyms'
              ? {gyms: []}
              : path === '/api/me/climbing'
                ? {visits: []}
                : {inputs: {visits: 0, sends: 0, gyms: 0, earnedAchievements: [], byGrade: []}}
          )
        )
    )
  );
  render(
    <SessionContext.Provider value={{user, loading: false, error: '', refresh: async () => user}}>
      <MemoryRouter initialEntries={['/me']}>
        <Routes>
          <Route path="/me" element={<Me />} />
          <Route path="/climbing" element={<Climbing />} />
        </Routes>
      </MemoryRouter>
    </SessionContext.Provider>
  );
  await screen.findByRole('heading', {name: '나의 클라이밍'});
  expect(screen.queryByRole('heading', {name: '오늘의 기록 남기기'})).toBeNull();
  fireEvent.click(screen.getByRole('link', {name: '개인 등반 기록'}));
  await screen.findByRole('heading', {name: '오늘의 기록 남기기'});
  expect(screen.getAllByRole('heading', {level: 1})).toHaveLength(1);
  const form = screen.getByRole('heading', {name: '오늘의 기록 남기기'}),
    history = screen.getByRole('heading', {name: '전체 완등 내역'});
  expect(Boolean(form.compareDocumentPosition(history) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
});
