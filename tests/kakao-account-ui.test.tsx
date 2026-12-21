// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {MemoryRouter, Route, Routes} from 'react-router-dom';
import {afterEach, expect, it, vi} from 'vitest';
import {KakaoAccount} from '../src/components/KakaoAccount';
import {MeetupPage} from '../src/pages/Meetups';
import {SessionContext} from '../src/stores/session';
import type {User} from '../src/types';
import {kakaoCallbackMessage} from '../src/apis/kakao-account';

const user: User = {
  id: 'member',
  username: 'test.aiden',
  fullName: '테스트',
  nickname: '테스트',
  instagramUrl: '',
  bio: '',
  gym: '',
  location: '',
  grade: '입문',
  role: 'member',
  status: 'approved',
  createdAt: '',
};
const status = {configured: true, calendarEnabled: true, connected: true, calendarGranted: true};
const meetup = {
  id: 'meetup',
  creatorId: 'host',
  title: '강남 번개',
  gymName: '더클라임 강남점',
  scheduledOn: '2026-12-31',
  category: 'bouldering',
  status: 'open',
  joined: false,
  participantCount: 1,
  participants: [{userId: 'host', nickname: '생성자', attended: null}],
  photos: [],
  uploadedPhotos: [],
  grades: [],
  myVisit: null,
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('ignores unrecognized callback query values', () => {
  expect(kakaoCallbackMessage('__proto__')).toBe('');
  expect(kakaoCallbackMessage('constructor')).toBe('');
  expect(kakaoCallbackMessage('connected')).toContain('연결했어요');
});

it('shows disabled setup state without keys and can disconnect without hiding the password login', async () => {
  const fetch = vi.fn(
    async () => new Response(JSON.stringify({...status, configured: false, connected: false, calendarGranted: false}))
  );
  vi.stubGlobal('fetch', fetch);
  const view = render(
    <MemoryRouter>
      <KakaoAccount />
    </MemoryRouter>
  );
  const button = await screen.findByRole('button', {name: '카카오 계정 연결'});
  expect((button as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText('카카오 연동 준비 중이에요.')).toBeTruthy();
  view.unmount();
  fetch.mockImplementation(async () => new Response(JSON.stringify(status)));
  render(
    <MemoryRouter initialEntries={['/me?tab=profile&kakao=connected']}>
      <KakaoAccount />
    </MemoryRouter>
  );
  fireEvent.click(await screen.findByRole('button', {name: '사이트 연결 해제'}));
  await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/me/kakao', expect.objectContaining({method: 'DELETE'})));
  expect(await screen.findByText(/사이트 연결을 해제했어요/)).toBeTruthy();
  expect(screen.queryByText('카카오 계정을 연결했어요.')).toBeNull();
});

it('makes calendar registration opt-in and preserves joined state when calendar delivery fails', async () => {
  const fetch = vi.fn(async (path: string, init: RequestInit) => {
    if (path.endsWith('/participation'))
      return new Response(
        JSON.stringify({
          meetup: {...meetup, joined: true},
          calendar: {status: 'failed', message: '참여는 완료됐지만 캘린더 등록에 실패했어요.'},
        })
      );
    if (path.endsWith('/calendar')) return new Response(JSON.stringify({...status, eventStatus: null}));
    if (init?.method === 'POST')
      return new Response(JSON.stringify({status: 'registered', message: '톡캘린더에 등록했어요.'}));
    return new Response(JSON.stringify({meetup}));
  });
  vi.stubGlobal('fetch', fetch);
  render(
    <SessionContext.Provider value={{user, loading: false, error: '', refresh: async () => user}}>
      <MemoryRouter initialEntries={['/meetups/meetup']}>
        <Routes>
          <Route path="/meetups/:id" element={<MeetupPage />} />
        </Routes>
      </MemoryRouter>
    </SessionContext.Provider>
  );
  const checkbox = await screen.findByRole('checkbox', {name: '참여 시 톡캘린더에도 등록'});
  expect((checkbox as HTMLInputElement).checked).toBe(false);
  fireEvent.click(checkbox);
  fireEvent.click(screen.getByRole('button', {name: '참여하기'}));
  await waitFor(() =>
    expect(fetch).toHaveBeenCalledWith(
      '/api/meetups/meetup/participation',
      expect.objectContaining({method: 'PUT', body: JSON.stringify({addToCalendar: true})})
    )
  );
  expect(await screen.findByRole('button', {name: '참여 취소'})).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('참여는 완료됐지만');
  expect(await screen.findByRole('button', {name: '톡캘린더에 등록'})).toBeTruthy();
});
