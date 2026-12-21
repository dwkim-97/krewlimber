import {api} from './client';

export async function connectKakao(calendar: boolean, meetupId: string | null) {
  const {url} = await api<{url: string}>('/me/kakao/connect', {
    method: 'POST',
    body: JSON.stringify({calendar, meetupId}),
  });
  window.location.assign(url);
}

const callbackMessages = new Map([
  ['connected', '카카오 계정을 연결했어요.'],
  ['cancelled', '카카오 연결을 취소했어요.'],
  ['conflict', '이미 연결된 카카오 계정이 있어요. 연결할 계정을 확인해주세요.'],
  ['failed', '카카오 계정을 연결하지 못했어요. 다시 시도해주세요.'],
]);

export function kakaoCallbackMessage(result: string | null) {
  return callbackMessages.get(result ?? '') ?? '';
}
