// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach, expect, it, vi} from 'vitest';
import {Me} from '../src/pages/Me';
import {Dashboard} from '../src/pages/Dashboard';
import {SessionContext} from '../src/stores/session';
import type {Member, User} from '../src/types';

const user: User = {
  id: 'insta',
  username: 'insta.user',
  fullName: '홍길동',
  nickname: '크루 하나',
  instagramUrl: 'https://www.instagram.com/climb.aiden/',
  company: '카카오',
  grade: 'V3',

  role: 'member',
  status: 'pending',
  createdAt: '',
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('edits and saves an Instagram handle from the own profile form and opens the saved profile', async () => {
  const fetch = vi.fn(async () => new Response(JSON.stringify({user})));
  const refresh = vi.fn(async () => user);
  vi.stubGlobal('fetch', fetch);
  render(
    <SessionContext.Provider value={{user, loading: false, error: '', refresh}}>
      <MemoryRouter>
        <Me />
      </MemoryRouter>
    </SessionContext.Provider>
  );
  expect(screen.queryByLabelText('주 활동 지역')).toBeNull();
  expect(screen.queryByLabelText('주 활동 암장')).toBeNull();
  expect(screen.queryByLabelText('한 줄 소개')).toBeNull();
  expect((screen.getByLabelText('소속 회사') as HTMLInputElement).required).toBe(true);
  const input = screen.getByRole('textbox', {name: '인스타그램'}) as HTMLInputElement;
  expect(input.value).toBe(user.instagramUrl);
  const link = screen.getByRole('link', {name: '내 인스타그램 프로필 열기'});
  expect(link.getAttribute('href')).toBe(user.instagramUrl);
  expect(link.getAttribute('target')).toBe('_blank');
  expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  fireEvent.change(input, {target: {value: '@next.climb'}});
  fireEvent.click(screen.getByRole('button', {name: '프로필 저장'}));
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(fetch).toHaveBeenCalledWith(
    '/api/me',
    expect.objectContaining({method: 'PATCH', body: expect.stringContaining('"instagramUrl":"@next.climb"')})
  );
  expect(await screen.findByRole('status')).toHaveProperty(
    'textContent',
    expect.stringContaining('프로필을 저장했어요')
  );
});

it('adds a compact Instagram link only to members who saved a profile without losing member details', async () => {
  const member: Member = {...user, points: 120, rating: 0, titles: [], featuredAchievement: null};
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({members: [member, {...member, id: 'none', nickname: '크루 둘', instagramUrl: ''}]})
        )
    )
  );
  render(<Dashboard />);
  const list = await screen.findByRole('list', {name: '회원 대시보드'});
  const cards = within(list).getAllByRole('listitem');
  const link = within(cards[0]).getByRole('link', {name: '크루 하나 인스타그램 프로필 열기'});
  expect(link.getAttribute('href')).toBe(user.instagramUrl);
  expect(link.getAttribute('target')).toBe('_blank');
  expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  expect(within(cards[0]).getByText('홍길동 · 카카오')).toBeTruthy();
  expect(within(cards[0]).getByText('0')).toBeTruthy();
  expect(within(cards[1]).queryByRole('link')).toBeNull();
  expect(within(cards[0]).getByLabelText('크루 하나 상세 보기')).toBeTruthy();
});
