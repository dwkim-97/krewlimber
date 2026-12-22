// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import {KyubeyAccount} from '../src/components/KyubeyAccount';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('shows an issued code, then refreshes linked status without exposing bot credentials', async () => {
  let linked = false;
  const fetcher = vi.fn(
    async (url: string, init?: RequestInit) =>
      new Response(JSON.stringify(url.endsWith('/link-code') ? {code: 'TESTCODE'} : {enabled: true, linked}), {
        status: init?.method === 'POST' ? 201 : 200,
      })
  );
  vi.stubGlobal('fetch', fetcher);
  render(<KyubeyAccount />);
  fireEvent.click(await screen.findByRole('button', {name: '연결 코드 발급'}));
  expect(await screen.findByText('!크루연결 TESTCODE')).toBeTruthy();
  linked = true;
  fireEvent.click(screen.getByRole('button', {name: '연결 상태 새로고침'}));
  expect(await screen.findByRole('button', {name: '큐베 연결 해제'})).toBeTruthy();
  expect(screen.queryByText('!크루연결 TESTCODE')).toBeNull();
});
