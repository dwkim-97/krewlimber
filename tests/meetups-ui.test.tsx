// @vitest-environment jsdom
import {MeetupPage} from '../src/pages/Meetups';
import {SessionContext} from '../src/stores/session';
import {act, cleanup, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {MemoryRouter, Route, Routes, useNavigate} from 'react-router-dom';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {MeetupForm} from '../src/components/MeetupForm';
import {MeetupFinish} from '../src/components/MeetupFinish';
import {MeetupResults} from '../src/components/MeetupResults';
import {SIMILAR_MEETUP_WARNING} from '../src/consts/meetups';
import type {MeetupDetail} from '../src/types/meetups';
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {status});
const photo = '/api/market/images/' + 'a'.repeat(64) + '.webp';
const meetup: MeetupDetail = {
  id: 'meeting',
  creatorId: 'host',
  creatorName: '생성자',
  title: '오늘 같이 올라요',
  description: '',
  category: 'bouldering',
  gymId: 'gym',
  gymName: '더클라임 강남',
  scheduledOn: '2026-01-01',
  status: 'open',
  participantCount: 2,
  joined: true,
  createdAt: '',
  participants: [
    {userId: 'host', nickname: '생성자', attended: null},
    {userId: 'member', nickname: '회원', attended: null},
  ],
  photos: [],
  uploadedPhotos: [],
  grades: [{id: 'red', gymId: 'gym', name: '빨강', color: '#ff0000'}],
  myVisit: null,
};
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('keeps the creation form on warning cancellation and confirms with the same request id', async () => {
  const inputs: Record<string, unknown>[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit) => {
      if (path === '/api/gyms') return json({gyms: [{id: 'gym', name: '더클라임 강남'}]});
      const input = JSON.parse(String(init.body));
      inputs.push(input);
      if (!input.allowDuplicate) return json({error: SIMILAR_MEETUP_WARNING}, 409);
      return json({meetup});
    })
  );
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<MeetupForm />} />
        <Route path="/meetups/:id" element={<p>생성 완료</p>} />
      </Routes>
    </MemoryRouter>
  );
  fireEvent.change(await screen.findByLabelText('제목'), {target: {value: '퇴근 후 클라이밍'}});
  fireEvent.change(screen.getByLabelText('암장', {exact: true}), {target: {value: 'gym'}});
  fireEvent.click(screen.getByRole('button', {name: '번개 만들기'}));
  const dialog = await screen.findByRole('alertdialog');
  expect(within(dialog).getByText(SIMILAR_MEETUP_WARNING)).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', {name: '취소'}));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect((screen.getByLabelText('제목') as HTMLInputElement).value).toBe('퇴근 후 클라이밍');
  expect(inputs).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', {name: '번개 만들기'}));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: '확인'}));
  await screen.findByText('생성 완료');
  expect(inputs).toHaveLength(3);
  expect(inputs[2]).toMatchObject({allowDuplicate: true, requestId: inputs[0].requestId});
});
it('defaults everyone to present and submits absence with uploaded meeting photos', async () => {
  const saved = vi.fn();
  let input: Record<string, unknown> | null = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit) => {
      if (path.endsWith('/images')) return json({imageUrl: photo}, 201);
      input = JSON.parse(String(init.body));
      return json({meetup: {...meetup, status: 'finished'}});
    })
  );
  render(<MeetupFinish meetup={meetup} onSaved={saved} onCancel={() => {}} />);
  const checks = screen.getAllByRole('checkbox');
  expect(checks.every(box => (box as HTMLInputElement).checked)).toBe(true);
  fireEvent.click(checks[1]);
  fireEvent.change(screen.getByLabelText('모임 사진'), {
    target: {files: [new File(['image'], 'photo.webp', {type: 'image/webp'})]},
  });
  await screen.findByRole('img', {name: '모임 사진 1'});
  await waitFor(() => expect(screen.getByRole('button', {name: '종료 확정'}).hasAttribute('disabled')).toBe(false));
  fireEvent.click(screen.getByRole('button', {name: '종료 확정'}));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(input).toEqual({
    attendance: [
      {userId: 'host', attended: true},
      {userId: 'member', attended: false},
    ],
    photos: [photo],
  });
});
it('saves own color counts and retains edited values after a server failure', async () => {
  const requests: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_path: string, init: RequestInit) => {
      requests.push(JSON.parse(String(init.body)));
      return json({error: '잠시 후 다시 시도해주세요.'}, 503);
    })
  );
  render(<MeetupResults meetup={{...meetup, status: 'finished'}} onSaved={() => {}} />);
  fireEvent.change(screen.getByLabelText('빨강'), {target: {value: '50'}});
  fireEvent.click(screen.getByRole('button', {name: '완등 기록 저장'}));
  await screen.findByRole('alert');
  expect((screen.getByLabelText('빨강') as HTMLInputElement).value).toBe('50');
  fireEvent.click(screen.getByRole('button', {name: '완등 기록 저장'}));
  await waitFor(() => expect(requests).toHaveLength(2));
  expect(requests).toEqual([{sends: [{gradeId: 'red', count: 50}]}, {sends: [{gradeId: 'red', count: 50}]}]);
});

it('keeps a late participation response on its original meetup after route changes', async () => {
  let finish!: (response: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit) => {
      if (init.method === 'PUT')
        return new Promise<Response>(resolve => {
          finish = resolve;
        });
      const id = path.split('/').at(-1)!;
      return json({meetup: {...meetup, id, title: `번개 ${id}`, joined: false, participants: []}});
    })
  );
  function SwitchMeetup() {
    const navigate = useNavigate();
    return <button onClick={() => navigate('/meetups/B')}>다른 번개</button>;
  }
  render(
    <SessionContext.Provider value={{user: null, loading: false, error: '', refresh: async () => null}}>
      <MemoryRouter initialEntries={['/meetups/A']}>
        <SwitchMeetup />
        <Routes>
          <Route path="/meetups/:id" element={<MeetupPage />} />
        </Routes>
      </MemoryRouter>
    </SessionContext.Provider>
  );
  fireEvent.click(await screen.findByRole('button', {name: '참여하기'}));
  fireEvent.click(screen.getByRole('button', {name: '다른 번개'}));
  await screen.findByRole('heading', {name: '번개 B'});
  await act(async () => {
    finish(json({meetup: {...meetup, id: 'A', title: '번개 A', joined: true}}));
  });
  expect(screen.getByRole('heading', {name: '번개 B'})).toBeTruthy();
  expect(screen.queryByRole('heading', {name: '번개 A'})).toBeNull();
});
it('reuses uploaded photos when reopening a completion form', () => {
  render(<MeetupFinish meetup={{...meetup, uploadedPhotos: [photo]}} onSaved={() => {}} onCancel={() => {}} />);
  expect(screen.getByRole('img', {name: '모임 사진 1'})).toBeTruthy();
  expect(screen.getByRole('button', {name: '종료 확정'}).hasAttribute('disabled')).toBe(false);
  fireEvent.click(screen.getByRole('button', {name: '사진 1 선택 해제'}));
  expect(screen.getByRole('button', {name: '종료 확정'}).hasAttribute('disabled')).toBe(true);
  fireEvent.click(screen.getByRole('button', {name: '사진 1 선택'}));
  expect(screen.getByRole('button', {name: '종료 확정'}).hasAttribute('disabled')).toBe(false);
});

it('adds a preset in meetup results without losing unsaved counts', async () => {
  let submitted: unknown = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit) => {
      if (path === '/api/gyms/gym/grades') {
        expect(JSON.parse(String(init.body))).toEqual({name: '핑크', color: '#de88b0', beforeGradeId: null});
        return json({grade: {id: 'pink', gymId: 'gym', name: '핑크', color: '#de88b0'}});
      }
      submitted = JSON.parse(String(init.body));
      return json({meetup});
    })
  );
  render(<MeetupResults meetup={{...meetup, status: 'finished'}} onSaved={() => {}} />);
  fireEvent.change(screen.getByLabelText('빨강'), {target: {value: '50'}});
  fireEvent.click(screen.getByRole('button', {name: '핑크 추가'}));
  fireEvent.change(screen.getByLabelText('핑크 난이도 위치'), {target: {value: 'null'}});
  fireEvent.click(screen.getByRole('button', {name: '색상 추가'}));
  fireEvent.change(await screen.findByLabelText('핑크'), {target: {value: '3'}});
  fireEvent.click(screen.getByRole('button', {name: '완등 기록 저장'}));
  await waitFor(() =>
    expect(submitted).toEqual({
      sends: [
        {gradeId: 'red', count: 50},
        {gradeId: 'pink', count: 3},
      ],
    })
  );
});
