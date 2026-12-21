// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach, expect, it, vi} from 'vitest';
import {AdminMarket} from '../src/components/AdminMarket';
import {MyOrders} from '../src/pages/MyOrders';

const json = (value: unknown) => new Response(JSON.stringify(value), {status: 200});
const history = (page: number) => ({
  balance: 800,
  total: 45,
  page,
  pageSize: 20,
  entries: [
    {
      id: page,
      amount: page === 3 ? -200 : 1000,
      reason: `포인트 ${page}`,
      actor: '운영진',
      createdAt: '2026-11-05T00:00:00Z',
    },
  ],
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('keeps point and exchange pagination independent and reaches the oldest page', async () => {
  const paths: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      paths.push(path);
      const page = Number(new URL(path, 'http://localhost').searchParams.get('page'));
      if (path.startsWith('/api/me/wallet')) return json(history(page));
      return json({
        items: [
          {
            id: 'order',
            productName: '초크백',
            quantity: 1,
            total: 200,
            status: 'completed',
            createdAt: '2026-11-05T00:00:00Z',
          },
        ],
        total: 21,
        page,
        pageSize: 10,
      });
    })
  );
  render(
    <MemoryRouter initialEntries={['/me/orders?page=2&pointPage=2']}>
      <MyOrders />
    </MemoryRouter>
  );
  await screen.findByText('포인트 2');
  const points = screen.getByRole('navigation', {name: '포인트 내역 페이지'});
  fireEvent.click(within(points).getByRole('button', {name: '다음'}));
  await screen.findByText('포인트 3');
  expect(
    within(screen.getByRole('navigation', {name: '포인트 내역 페이지'}))
      .getByRole('button', {name: '다음'})
      .hasAttribute('disabled')
  ).toBe(true);
  expect(within(screen.getByRole('navigation', {name: '교환 내역 페이지'})).getByText('2 / 3')).toBeTruthy();
  fireEvent.click(
    within(screen.getByRole('navigation', {name: '교환 내역 페이지'})).getByRole('button', {name: '이전'})
  );
  await waitFor(() => expect(paths).toContain('/api/me/orders?page=1'));
  expect(screen.getByText('포인트 3')).toBeTruthy();
  expect(paths.filter(path => path.startsWith('/api/me/wallet'))).toEqual([
    '/api/me/wallet?page=2',
    '/api/me/wallet?page=3',
  ]);
});

it('resets managed history to the newest page after granting points and when changing members', async () => {
  const paths: string[] = [];
  let granted = false;
  let finishPage!: (value: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit) => {
      paths.push(path);
      if (init.method === 'POST') {
        granted = true;
        return json({...history(1), entries: [{...history(1).entries[0], reason: '새 지급'}]});
      }
      if (path === '/api/admin/users')
        return json({
          users: [
            {id: 'one', nickname: '첫 회원', username: 'one', status: 'approved'},
            {id: 'two', nickname: '둘째 회원', username: 'two', status: 'approved'},
          ],
        });
      if (path.startsWith('/api/admin/points')) {
        const page = Number(new URL(path, 'http://localhost').searchParams.get('page'));
        if (page === 2 && !granted)
          return new Promise<Response>(resolve => {
            finishPage = resolve;
          });
        return json({
          ...history(page),
          entries: [{...history(page).entries[0], reason: granted ? '새 지급' : `포인트 ${page}`}],
        });
      }
      return json({items: [], total: 0, page: 1, pageSize: 12});
    })
  );
  render(<AdminMarket />);
  fireEvent.click(screen.getByRole('button', {name: '포인트 지급'}));
  fireEvent.change(await screen.findByLabelText('회원 선택'), {target: {value: 'one'}});
  await screen.findByText('포인트 1');
  fireEvent.change(screen.getByLabelText('지급·정정 포인트'), {target: {value: '100'}});
  fireEvent.change(screen.getByLabelText('사유'), {target: {value: '활동 보상'}});
  fireEvent.click(
    within(screen.getByRole('navigation', {name: '포인트 내역 페이지'})).getByRole('button', {name: '다음'})
  );
  await waitFor(() => expect(paths).toContain('/api/admin/points?userId=one&page=2'));
  const submit = screen.getByRole('button', {name: '포인트 반영'});
  expect(submit.hasAttribute('disabled')).toBe(true);
  fireEvent.submit(submit.closest('form')!);
  expect(granted).toBe(false);
  finishPage(json(history(2)));
  await screen.findByText('포인트 2');
  expect(screen.getByRole('button', {name: '포인트 반영'}).hasAttribute('disabled')).toBe(false);
  expect((screen.getByLabelText('지급·정정 포인트') as HTMLInputElement).value).toBe('100');
  expect((screen.getByLabelText('사유') as HTMLInputElement).value).toBe('활동 보상');
  fireEvent.click(screen.getByRole('button', {name: '포인트 반영'}));
  await screen.findByText('새 지급');
  expect(within(screen.getByRole('navigation', {name: '포인트 내역 페이지'})).getByText('1 / 3')).toBeTruthy();
  fireEvent.click(
    within(screen.getByRole('navigation', {name: '포인트 내역 페이지'})).getByRole('button', {name: '다음'})
  );
  await waitFor(() =>
    expect(within(screen.getByRole('navigation', {name: '포인트 내역 페이지'})).getByText('2 / 3')).toBeTruthy()
  );
  fireEvent.change(screen.getByLabelText('회원 선택'), {target: {value: 'two'}});
  await waitFor(() => expect(paths).toContain('/api/admin/points?userId=two&page=1'));
  await screen.findByText('1 / 3');
});
