// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import {Dashboard} from '../src/pages/Dashboard';
import type {Member} from '../src/types';

const member: Member = {
  id: 'a',
  fullName: '홍길동',
  nickname: '크루 하나',
  company: '카카오',
  instagramUrl: '',
  grade: 'V4',
  createdAt: '',
  role: 'member',
  points: 120,
  rating: 0,
  titles: [
    {id: 'hosted', name: '번개 공장장', description: '번개 개최 1위', quarter: '2026-Q4', accent: 'yellow'},
    {id: 'purple', name: '보라 클래스', description: '보라 완등 1위', quarter: '2026-Q4', accent: 'purple'},
  ],
  featuredAchievement: {id: 'first', name: '또 오셨네요', description: '번개 50회 참여'},
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('shows zero ratings and every title immediately, loads a member summary on expansion and filters by company', async () => {
  const fetcher = vi.fn(
    async (path: string) =>
      new Response(
        JSON.stringify(
          path.endsWith('/dashboard')
            ? {
                pointsEarned: 1500,
                achievements: [
                  {
                    id: 'first',
                    name: '또 오셨네요',
                    description: '번개 50회 참여',
                    metric: 'attended',
                    target: 50,
                    progress: 50,
                    earned: true,
                    featured: true,
                  },
                  {
                    id: 'next',
                    name: '다음 업적',
                    description: '번개 100회 참여',
                    metric: 'attended',
                    target: 100,
                    progress: 50,
                    earned: false,
                    featured: false,
                  },
                ],
                gyms: [
                  {
                    id: 'theclimb',
                    name: '더클라임',
                    total: 52,
                    colors: [{id: 'red', name: '빨강', color: '#d85c5b', count: 52}],
                  },
                  {id: 'sonsangwon', name: '손상원클라이밍', total: 0, colors: []},
                  {id: 'climbingpark', name: '클라이밍파크', total: 0, colors: []},
                ],
              }
            : {
                members: [
                  member,
                  {
                    ...member,
                    id: 'b',
                    nickname: '크루 둘',
                    fullName: '김영희',
                    company: '카카오뱅크',
                    titles: [],
                    featuredAchievement: null,
                  },
                ],
              }
        )
      )
  );
  vi.stubGlobal('fetch', fetcher);
  render(<Dashboard />);
  const list = await screen.findByRole('list', {name: '회원 대시보드'});
  expect(screen.getByRole('heading', {name: '대시보드'})).toBeTruthy();
  expect(within(list).getAllByText('0')).toHaveLength(2);
  expect(within(list).getByText('번개 공장장')).toBeTruthy();
  expect(within(list).getByText('보라 클래스')).toBeTruthy();
  expect(within(list).getByText('또 오셨네요')).toBeTruthy();
  expect(fetcher).toHaveBeenCalledTimes(1);
  fireEvent.click(within(list).getByLabelText('크루 하나 상세 보기'));
  expect(await screen.findByText('누적 획득 포인트')).toBeTruthy();
  expect(screen.getByText('1,500')).toBeTruthy();
  expect(within(screen.getByRole('list', {name: '더클라임 색상별 완등'})).getByLabelText('빨강 52개')).toBeTruthy();
  expect(screen.getByRole('heading', {name: /손상원클라이밍/})).toBeTruthy();
  expect(screen.queryByText('다음 업적')).toBeNull();
  fireEvent.click(screen.getByRole('button', {name: '전체 보기'}));
  expect(within(screen.getByRole('region', {name: '업적 목록'})).getByText('다음 업적')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('닉네임, 이름 또는 회사로 회원 검색'), {target: {value: '카카오뱅크'}});
  await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1));
  expect(within(list).getByText('크루 둘')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('닉네임, 이름 또는 회사로 회원 검색'), {target: {value: '없는 회원'}});
  expect(screen.getByText('검색 결과가 없어요')).toBeTruthy();
});
