import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect, it, vi} from 'vitest';
it('uses Drbot native HTTP API, stable sender identity, bang commands and room allowlist', () => {
  const callbacks = new Map<string, (msg: object) => void>(),
    req = vi.fn(),
    send = vi.fn();
  const code = readFileSync('integrations/kyubey-bot.js', 'utf8')
    .replaceAll('REPLACE_WITH_ROOM_ID', 'room1')
    .replaceAll('REPLACE_WITH_KYUBEY_WEBHOOK_TOKEN', 'unit-test-token');
  // Replace the placeholder validation too: supply a distinct guard sentinel.
  const ready = code.replace("TOKEN === 'unit-test-token'", "TOKEN === 'not-configured'");
  runInNewContext(ready, {bot: {on: (key: string, fn: (msg: object) => void) => callbacks.set(key, fn), req, send}});
  const msg = {sign: '!', topic: 'room1', sendKey: 123, content: '2026-01-01 더클라임강남점 보라1개'};
  callbacks.get('완등')!({...msg, sign: '/'});
  callbacks.get('완등')!({...msg, topic: 'other'});
  expect(req).not.toHaveBeenCalled();
  callbacks.get('완등')!(msg);
  expect(req).toHaveBeenCalledTimes(1);
  const [options, done] = req.mock.calls[0];
  expect(options.json).toMatchObject({command: '완등', sender: '123', topic: 'room1', text: msg.content});
  expect(options.headers.Authorization).toBe('Bearer unit-test-token');
  expect(options.json.eventId).toBeTruthy();
  done(null, {}, {message: '저장 완료'});
  expect(send).toHaveBeenLastCalledWith('room1', '저장 완료');
  callbacks.get('크루연결')!({...msg, content: 'CODE'});
  expect(req.mock.calls[1][0].json.command).toBe('연결');
  callbacks.get('내현황')!({...msg, content: ''});
  expect(req.mock.calls[2][0].json).toMatchObject({command: '내현황', text: ''});
  callbacks.get('전체현황')!({...msg, content: '전체'});
  expect(req.mock.calls[3][0].json).toMatchObject({command: '전체현황', text: '전체'});
});
