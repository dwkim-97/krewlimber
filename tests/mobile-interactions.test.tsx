// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen, within} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import {MemoryRouter, Route, Routes} from 'react-router-dom';
import {Layout} from '../src/components/Layout';
import {Admin} from '../src/pages/Admin';
import {Me} from '../src/pages/Me';
import {SessionContext} from '../src/stores/session';
import type {User} from '../src/types';

const user: User = {
  id: 'admin',
  username: 'admin.dw',
  nickname: '운영진',
  fullName: '김운영',
  instagramUrl: '',
  bio: '',
  location: '',
  gym: '',
  grade: '입문',
  role: 'admin',
  status: 'approved',
  createdAt: '',
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('closes navigation with Escape and restores focus, while outside dismissal preserves the page', () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  render(
    <SessionContext.Provider value={{user, loading: false, error: '', refresh: async () => user}}>
      <MemoryRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<h1>베이스캠프</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </SessionContext.Provider>
  );
  const toggle = screen.getByRole('button', {name: '메뉴 열기'});
  fireEvent.click(toggle);
  fireEvent.pointerDown(screen.getByRole('link', {name: '내 정보'}));
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  fireEvent.keyDown(document, {key: 'Escape'});
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(toggle);
  fireEvent.click(toggle);
  fireEvent.pointerDown(screen.getByRole('main'));
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(screen.getByRole('heading', {name: '베이스캠프'})).toBeTruthy();
});

it('combines case-insensitive member search with membership status in administration', async () => {
  const member: User = {
    ...user,
    id: 'member',
    username: 'alice.dw',
    nickname: '완등왕',
    fullName: '이회원',
    role: 'member',
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({users: [user, member]})))
  );
  render(
    <SessionContext.Provider value={{user, loading: false, error: '', refresh: async () => user}}>
      <MemoryRouter initialEntries={['/admin?tab=members']}>
        <Admin />
      </MemoryRouter>
    </SessionContext.Provider>
  );
  await screen.findByRole('heading', {name: '완등왕'});
  fireEvent.change(screen.getByRole('textbox', {name: '관리할 회원 검색'}), {target: {value: 'ALICE.DW'}});
  expect(screen.getByRole('heading', {name: '완등왕'})).toBeTruthy();
  expect(screen.queryByRole('heading', {name: /^운영진/})).toBeNull();
  fireEvent.change(screen.getByLabelText('가입 상태'), {target: {value: 'pending'}});
  expect(screen.queryByRole('heading', {name: '완등왕'})).toBeNull();
  expect(screen.getByRole('heading', {name: '해당하는 회원이 없어요'})).toBeTruthy();
});

it('keeps password validation next to its form without clearing the profile draft', () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify({inputs: {visits: 0, sends: 0, gyms: 0, earnedAchievements: [], byGrade: []}}))
    )
  );
  render(
    <SessionContext.Provider value={{user, loading: false, error: '', refresh: async () => user}}>
      <MemoryRouter>
        <Me />
      </MemoryRouter>
    </SessionContext.Provider>
  );
  fireEvent.change(screen.getByLabelText('닉네임'), {target: {value: '작성 중인 프로필'}});
  fireEvent.change(screen.getByLabelText('새 비밀번호', {exact: true}), {target: {value: 'testpass'}});
  fireEvent.change(screen.getByLabelText('새 비밀번호 확인'), {target: {value: 'different'}});
  const passwordForm = screen.getByLabelText('현재 비밀번호').closest('form')!;
  fireEvent.submit(passwordForm);
  expect(within(passwordForm).getByRole('alert').textContent).toContain('새 비밀번호가 일치하지 않습니다.');
  expect((screen.getByLabelText('닉네임') as HTMLInputElement).value).toBe('작성 중인 프로필');
  expect(screen.getByRole('button', {name: '프로필', pressed: true})).toBeTruthy();
});
