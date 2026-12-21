import {z} from 'zod';
import {ApiError} from './errors';

export const GYM_DIRECTORY_REGIONS = [
  '서울',
  '경기',
  ...'종로구 중구 용산구 성동구 광진구 동대문구 중랑구 성북구 강북구 도봉구 노원구 은평구 서대문구 마포구 양천구 강서구 구로구 금천구 영등포구 동작구 관악구 서초구 강남구 송파구 강동구'
    .split(' ')
    .map(name => `서울 ${name}`),
  ...'수원시 성남시 의정부시 안양시 부천시 광명시 평택시 동두천시 안산시 고양시 과천시 구리시 남양주시 오산시 시흥시 군포시 의왕시 하남시 용인시 파주시 이천시 안성시 김포시 화성시 광주시 양주시 포천시 여주시 연천군 가평군 양평군'
    .split(' ')
    .map(name => `경기 ${name}`),
];

const placeSchema = z.object({
  id: z.string().regex(/^\d+$/).max(30),
  place_name: z.string().min(1).max(100),
  address_name: z.string().max(200),
  road_address_name: z.string().max(200),
  category_name: z.string(),
  x: z.string().refine(value => value.trim() !== '' && Number.isFinite(Number(value))),
  y: z.string().refine(value => value.trim() !== '' && Number.isFinite(Number(value))),
});
const searchSchema = z.object({
  meta: z.object({
    total_count: z.number().int().nonnegative(),
    pageable_count: z.number().int().min(0).max(45),
    is_end: z.boolean(),
  }),
  documents: z.array(placeSchema).max(15),
});
export type DirectorySearch = (query: string, page: number) => Promise<z.infer<typeof searchSchema>>;

export function kakaoDirectorySearch(key: string, request: typeof fetch): DirectorySearch {
  return async (query, page) => {
    if (!key) throw new ApiError(503, '카카오맵 검색을 준비 중이에요. 잠시 후 다시 이용해주세요.');
    const url = new URL('https://dapi.kakao.com/v2/local/search/keyword.json');
    url.search = new URLSearchParams({query, page: String(page), size: '15'}).toString();
    let response: Response;
    try {
      response = await request(url, {
        headers: {Authorization: `KakaoAK ${key}`},
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      });
    } catch {
      throw new ApiError(502, '카카오맵에 연결하지 못했어요. 잠시 후 다시 시도해주세요.');
    }
    if (!response.ok)
      throw new ApiError(
        response.status === 429 ? 429 : 502,
        response.status === 429
          ? '카카오맵 검색 한도에 도달했어요. 나중에 다시 검색해주세요.'
          : '카카오맵 검색을 이용할 수 없어요. 잠시 후 다시 시도해주세요.'
      );
    const parsed = searchSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new ApiError(502, '카카오맵 검색 응답을 확인하지 못했어요.');
    return parsed.data;
  };
}
