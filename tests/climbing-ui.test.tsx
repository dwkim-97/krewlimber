// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import {MemoryRouter} from 'react-router-dom';
import {Climbing} from '../src/pages/Climbing';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('keeps date, counts and memo after a failed save so a member can retry', async () => {
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/gyms')
      return new Response(
        JSON.stringify({
          gyms: [
            {
              id: 'gym',
              name: '테스트 암장',
              address: '',
              latitude: null,
              longitude: null,
              grades: [{id: 'gray', gymId: 'gym', name: '회색', color: '#888888'}],
            },
          ],
        })
      );
    if (url === '/api/me/climbing-summary')
      return new Response(
        JSON.stringify({
          inputs: {visits: 0, sends: 0, gyms: 0, earnedAchievements: [], byGrade: []},
        })
      );
    if (init?.method === 'POST') return new Response(JSON.stringify({error: '저장 실패'}), {status: 503});
    return new Response(JSON.stringify({visits: []}));
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <MemoryRouter initialEntries={['/climbing?gym=gym']}>
      <Climbing />
    </MemoryRouter>
  );
  const counter = await screen.findByRole('spinbutton', {name: '회색'});
  fireEvent.change(counter, {target: {value: '10'}});
  fireEvent.change(screen.getByLabelText('한 줄 메모 (선택)'), {target: {value: '내 기록'}});
  fireEvent.click(screen.getByRole('button', {name: '기록 저장'}));
  await screen.findByRole('alert');
  expect((counter as HTMLInputElement).value).toBe('10');
  expect((screen.getByLabelText('한 줄 메모 (선택)') as HTMLTextAreaElement).value).toBe('내 기록');
  await waitFor(() => expect(screen.getByRole('button', {name: '기록 저장'}).hasAttribute('disabled')).toBe(false));
  const post = fetcher.mock.calls.find(([, init]) => init?.method === 'POST');
  expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({
    gymId: 'gym',
    note: '내 기록',
    sends: [{gradeId: 'gray', count: 10}],
  });
});

it('shows the date, gym and meetup source, and edits a confirmed meetup result without moving its visit', async () => {
  let submitted: unknown = null;
  const visit = {
    id: 'visit',
    meetupId: 'meetup',
    meetupTitle: '퇴근 후 번개',
    category: 'bouldering',
    gymId: 'gym',
    gymName: '테스트 암장',
    visitedOn: '2026-01-01',
    note: '',
    requestId: 'request',
    sends: [{gradeId: 'red', gymId: 'gym', name: '빨강', color: '#ff0000', count: 5}],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit) => {
      if (init.method === 'PATCH') {
        submitted = JSON.parse(String(init.body));
        return new Response(JSON.stringify({visit}));
      }
      if (path === '/api/gyms')
        return new Response(
          JSON.stringify({
            gyms: [
              {id: 'gym', name: '테스트 암장', grades: [{id: 'red', gymId: 'gym', name: '빨강', color: '#ff0000'}]},
            ],
          })
        );
      if (path === '/api/me/climbing') return new Response(JSON.stringify({visits: [visit]}));
      return new Response(
        JSON.stringify({inputs: {visits: 1, sends: 5, gyms: 1, earnedAchievements: [], byGrade: []}})
      );
    })
  );
  const scroll = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = vi.fn();
  try {
    render(
      <MemoryRouter>
        <Climbing />
      </MemoryRouter>
    );
    expect(await screen.findByText('등반일 · 2026-01-01')).toBeTruthy();
    expect(screen.getByRole('heading', {name: '테스트 암장'})).toBeTruthy();
    expect(screen.getByRole('link', {name: '번개 · 퇴근 후 번개 · 볼더링'})).toBeTruthy();
    fireEvent.click(screen.getByRole('button', {name: '수정하기'}));
    expect((screen.getByLabelText('방문 날짜') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('방문 암장') as HTMLSelectElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole('spinbutton', {name: '빨강'}), {target: {value: '12'}});
    fireEvent.click(screen.getByRole('button', {name: '수정 저장'}));
    await screen.findByText('클라이밍 기록을 저장했어요.');
    expect(submitted).toMatchObject({gymId: 'gym', visitedOn: '2026-01-01', sends: [{gradeId: 'red', count: 12}]});
  } finally {
    Element.prototype.scrollIntoView = scroll;
  }
});

it('adds a default color to an existing gym and retains the other counts and memo', async () => {
  const gray = {id: 'gray', gymId: 'gym', name: '회색', color: '#888888'};
  const red = {id: 'red', gymId: 'gym', name: '빨강', color: '#d85c5b'};
  let grades = [gray];
  let submitted: unknown = null;
  const fetcher = vi.fn(async (path: string, init: RequestInit) => {
    if (path === '/api/gyms/gym/grades') {
      expect(JSON.parse(String(init.body))).toEqual({name: '빨강', color: '#d85c5b', beforeGradeId: 'gray'});
      grades = [...grades, red];
      return new Response(JSON.stringify({grade: red}));
    }
    if (path === '/api/gyms') return new Response(JSON.stringify({gyms: [{id: 'gym', name: '암장', grades}]}));
    if (init.method === 'POST') {
      submitted = JSON.parse(String(init.body));
      return new Response(JSON.stringify({}));
    }
    return new Response(JSON.stringify({visits: []}));
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <MemoryRouter initialEntries={['/climbing?gym=gym']}>
      <Climbing />
    </MemoryRouter>
  );
  fireEvent.change(await screen.findByRole('spinbutton', {name: '회색'}), {target: {value: '2'}});
  fireEvent.change(screen.getByLabelText('한 줄 메모 (선택)'), {target: {value: '기본 색상 테스트'}});
  fireEvent.click(screen.getByRole('button', {name: '빨강 추가'}));
  fireEvent.change(screen.getByLabelText('빨강 난이도 위치'), {target: {value: JSON.stringify('gray')}});
  fireEvent.click(screen.getByRole('button', {name: '색상 추가'}));
  fireEvent.change(await screen.findByRole('spinbutton', {name: '빨강'}), {target: {value: '50'}});
  expect((screen.getByRole('spinbutton', {name: '회색'}) as HTMLInputElement).value).toBe('2');
  fireEvent.click(screen.getByRole('button', {name: '기록 저장'}));
  await waitFor(() =>
    expect(submitted).toMatchObject({
      note: '기본 색상 테스트',
      sends: [
        {gradeId: 'gray', count: 2},
        {gradeId: 'red', count: 50},
      ],
    })
  );
});
