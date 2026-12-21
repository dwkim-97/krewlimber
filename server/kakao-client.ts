import {createCipheriv, createDecipheriv, randomBytes} from 'node:crypto';
import {z} from 'zod';

export interface KakaoConfig {
  clientId: string;
  clientSecret: string;
  encryptionKey: string;
  calendarEnabled: boolean;
}

export function kakaoConfiguration(env: NodeJS.ProcessEnv): KakaoConfig | null {
  const {
    KAKAO_REST_API_KEY: clientId,
    KAKAO_CLIENT_SECRET: clientSecret,
    KAKAO_TOKEN_ENCRYPTION_KEY: encryptionKey,
  } = env;
  if (!clientId || !clientSecret || !encryptionKey) return null;
  if (!/^[a-f0-9]{64}$/i.test(encryptionKey))
    throw new Error('KAKAO_TOKEN_ENCRYPTION_KEY must be 64 hexadecimal characters.');
  return {clientId, clientSecret, encryptionKey, calendarEnabled: env.KAKAO_CALENDAR_ENABLED === '1'};
}

const tokenSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  expiresAt: z.number(),
  calendarGranted: z.boolean(),
});
export type KakaoTokens = z.infer<typeof tokenSchema>;

export function encryptKakaoTokens(tokens: KakaoTokens, config: KakaoConfig, userId: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(config.encryptionKey, 'hex'), iv);
  cipher.setAAD(Buffer.from(userId));
  const bytes = Buffer.concat([cipher.update(JSON.stringify(tokens), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64');
}

export function decryptKakaoTokens(value: string, config: KakaoConfig, userId: string): KakaoTokens {
  const bytes = Buffer.from(value, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(config.encryptionKey, 'hex'), bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(userId));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return tokenSchema.parse(
    JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'))
  );
}

export class KakaoProviderError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: number | null
  ) {
    super('카카오 요청을 처리하지 못했습니다.');
  }

  get definitelyRejected() {
    return this.code !== null && [-2, -3, -5, -10, -401, -402, -501].includes(this.code);
  }
}

const tokenResponse = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
  refresh_token: z.string().min(1).optional(),
});

export class KakaoClient {
  constructor(
    private readonly config: KakaoConfig,
    private readonly request: typeof fetch
  ) {}

  private async call(url: string, init: RequestInit) {
    const response = await this.request(url, {...init, redirect: 'error', signal: AbortSignal.timeout(5000)});
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new KakaoProviderError(response.status, typeof body?.code === 'number' ? body.code : null);
    }
    return response.json() as Promise<unknown>;
  }

  async token(parameters: Record<string, string>) {
    return tokenResponse.parse(
      await this.call('https://kauth.kakao.com/oauth/token', {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8'},
        body: new URLSearchParams({
          ...parameters,
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret,
        }),
      })
    );
  }

  async identity(accessToken: string) {
    const info = z
      .object({id: z.number().int().positive().refine(Number.isSafeInteger)})
      .parse(await this.call('https://kapi.kakao.com/v2/user/me', {headers: {Authorization: `Bearer ${accessToken}`}}));
    return String(info.id);
  }

  async calendarConsent(accessToken: string) {
    const data = z.object({scopes: z.array(z.object({id: z.string(), agreed: z.boolean(), using: z.boolean()}))}).parse(
      await this.call('https://kapi.kakao.com/v2/user/scopes?scopes=%5B%22talk_calendar%22%5D', {
        headers: {Authorization: `Bearer ${accessToken}`},
      })
    );
    return data.scopes.some(scope => scope.id === 'talk_calendar' && scope.agreed && scope.using);
  }

  async createEvent(accessToken: string, event: object) {
    const data = await this.call('https://kapi.kakao.com/v2/api/calendar/create/event', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8',
      },
      body: new URLSearchParams({calendar_id: 'primary', event: JSON.stringify(event)}),
    });
    return z.object({event_id: z.string().min(1)}).parse(data).event_id;
  }

  async deleteEvent(accessToken: string, eventId: string) {
    try {
      await this.call(
        `https://kapi.kakao.com/v2/api/calendar/delete/event?${new URLSearchParams({event_id: eventId})}`,
        {
          method: 'DELETE',
          headers: {Authorization: `Bearer ${accessToken}`},
        }
      );
    } catch (error) {
      if (!(error instanceof KakaoProviderError && error.status === 404)) throw error;
    }
  }
}
