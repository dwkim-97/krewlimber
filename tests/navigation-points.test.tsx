// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import {MemoryRouter, Route, Routes} from 'react-router-dom';
import {Layout} from '../src/components/Layout';
import {Admin} from '../src/pages/Admin';
import {MyOrders} from '../src/pages/MyOrders';
import {SessionContext} from '../src/stores/session';
const user = {
  id: 'admin',
  username: 'admin',
  nickname: '운영진',
  fullName: '운영진',
  instagramUrl: '',
  company: '카카오',
  grade: '입문' as const,
  role: 'admin' as const,
  status: 'approved' as const,
  createdAt: '2026-01-01',
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it('retains point history while removing market entry links and empty shopping prompts', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async (path: string) =>
        new Response(
          JSON.stringify(
            path.startsWith('/api/me/wallet')
              ? {balance: 100, total: 0, page: 1, pageSize: 20, entries: []}
              : {items: [], total: 0, page: 1, pageSize: 10}
          )
        )
    )
  );
  render(
    <SessionContext.Provider value={{user, loading: false, error: '', refresh: async () => user}}>
      <MemoryRouter initialEntries={['/me/orders']}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/me/orders" element={<MyOrders />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </SessionContext.Provider>
  );
  await screen.findByText('100 P');
  expect(screen.getByRole('heading', {name: '내 포인트', level: 1})).toBeTruthy();
  expect(screen.queryByRole('link', {name: '포인트 마켓'})).toBeNull();
  expect(screen.queryByText(/포인트 마켓에서/)).toBeNull();
  expect(screen.queryByRole('heading', {name: '이전 상품 교환 내역'})).toBeNull();
  expect(screen.getByRole('link', {name: /^포인트$/}).getAttribute('href')).toBe('/me/orders');
  expect(screen.getByRole('link', {name: '등반 기록'}).getAttribute('href')).toBe('/climbing');
  expect(screen.getByRole('link', {name: '대시보드'}).getAttribute('href')).toBe('/dashboard');
});
it('groups current admin tools and opens standalone point administration without product tabs', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async (path: string) =>
        new Response(
          JSON.stringify(
            path.includes('/market/orders') ? {items: [], total: 0, page: 1, pageSize: 10} : {users: [user]}
          )
        )
    )
  );
  render(
    <SessionContext.Provider value={{user, loading: false, error: '', refresh: async () => user}}>
      <MemoryRouter>
        <Admin />
      </MemoryRouter>
    </SessionContext.Provider>
  );
  expect(screen.getByRole('navigation', {name: '운영 관리 바로가기'})).toBeTruthy();
  expect(screen.getByRole('link', {name: /암장 관리/}).getAttribute('href')).toBe('/gyms');
  expect(screen.getByRole('link', {name: /번개 확인/}).getAttribute('href')).toBe('/meetups');
  expect(screen.getByRole('link', {name: /빙고 운영/}).getAttribute('href')).toBe('/event/bingo/admin');
  fireEvent.click(screen.getByRole('button', {name: '포인트 관리'}));
  await screen.findByRole('heading', {name: '포인트 지급·정정'});
  expect(screen.queryByRole('button', {name: '상품 관리'})).toBeNull();
  expect(screen.queryByRole('button', {name: '교환 처리'})).toBeNull();
  expect(screen.queryByRole('button', {name: '마켓 관리'})).toBeNull();
});

it('keeps legacy exchanges manageable from point administration when existing orders remain', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async (path: string) =>
        new Response(
          JSON.stringify(
            path.includes('/market/orders')
              ? {
                  items: [
                    {
                      id: 'old',
                      userId: 'admin',
                      productName: '기존 교환',
                      nickname: '회원',
                      username: 'member',
                      createdAt: '2026-01-01',
                      total: 100,
                      quantity: 1,
                      status: 'pending',
                    },
                  ],
                  total: 1,
                  page: 1,
                  pageSize: 10,
                }
              : {users: [user]}
          )
        )
    )
  );
  render(
    <SessionContext.Provider value={{user, loading: false, error: '', refresh: async () => user}}>
      <MemoryRouter initialEntries={['/admin?tab=points']}>
        <Admin />
      </MemoryRouter>
    </SessionContext.Provider>
  );
  const summary = await screen.findByText('이전 상품 교환 관리 · 1건');
  fireEvent.click(summary);
  expect(await screen.findByRole('button', {name: '완료 처리'})).toBeTruthy();
  expect(screen.getByRole('button', {name: '취소·환불'})).toBeTruthy();
  expect(screen.queryByRole('button', {name: '상품 관리'})).toBeNull();
});

it('refreshes the selected wallet after a legacy refund without clearing an unfinished grant', async () => {
  let refunded = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit) => {
      if (init.method === 'PATCH') {
        refunded = true;
        return new Response(JSON.stringify({order: {}}));
      }
      if (path.startsWith('/api/admin/points'))
        return new Response(
          JSON.stringify({
            balance: refunded ? 200 : 100,
            entries: refunded
              ? [{id: 1, amount: 100, reason: '교환 취소', createdAt: '2026-01-01', actor: '운영진'}]
              : [],
            total: refunded ? 1 : 0,
            page: 1,
            pageSize: 20,
          })
        );
      if (path.includes('/market/orders'))
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'old',
                userId: 'admin',
                productName: '기존 교환',
                nickname: '운영진',
                username: 'admin',
                createdAt: '2026-01-01',
                total: 100,
                quantity: 1,
                status: refunded ? 'cancelled' : 'pending',
              },
            ],
            total: 1,
            page: 1,
            pageSize: 10,
          })
        );
      return new Response(JSON.stringify({users: [user]}));
    })
  );
  render(
    <SessionContext.Provider value={{user, loading: false, error: '', refresh: async () => user}}>
      <MemoryRouter initialEntries={['/admin?tab=points']}>
        <Admin />
      </MemoryRouter>
    </SessionContext.Provider>
  );
  fireEvent.change(await screen.findByLabelText('회원 선택'), {target: {value: 'admin'}});
  await screen.findByText('100 P');
  fireEvent.change(screen.getByLabelText('지급·정정 포인트'), {target: {value: '500'}});
  fireEvent.change(screen.getByLabelText('사유'), {target: {value: '작성 중인 지급'}});
  fireEvent.click(await screen.findByText('이전 상품 교환 관리 · 1건'));
  fireEvent.click(await screen.findByRole('button', {name: '취소·환불'}));
  await screen.findByText('200 P');
  expect(await screen.findByText('교환 취소')).toBeTruthy();
  expect((screen.getByLabelText('지급·정정 포인트') as HTMLInputElement).value).toBe('500');
  expect((screen.getByLabelText('사유') as HTMLInputElement).value).toBe('작성 중인 지급');
});
