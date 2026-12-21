import {expect, it, vi} from 'vitest';
import {GYM_DIRECTORY_REGIONS, kakaoDirectorySearch} from '../server/gym-directory';

const place = {
  id: '123',
  place_name: '더클라임 강남점',
  address_name: '서울 강남구 역삼동 1',
  road_address_name: '서울 강남구 테헤란로 1',
  category_name: '스포츠 > 클라이밍',
  x: '127.03',
  y: '37.5',
};
it('offers both provinces, all 25 Seoul districts, and all 31 Gyeonggi municipalities', () => {
  expect(new Set(GYM_DIRECTORY_REGIONS).size).toBe(58);
  expect(GYM_DIRECTORY_REGIONS.filter(region => region.startsWith('서울 '))).toHaveLength(25);
  expect(GYM_DIRECTORY_REGIONS.filter(region => region.startsWith('경기 '))).toHaveLength(31);
});
it('makes one real-time request with the REST key only in the upstream header', async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(
      JSON.stringify({
        meta: {total_count: 100, pageable_count: 45, is_end: false},
        documents: [place],
      })
    )
  );
  const result = await kakaoDirectorySearch('secret-key', request)('서울 강남구 클라이밍', 2);
  expect(request).toHaveBeenCalledTimes(1);
  const [input, init] = request.mock.calls[0];
  const url = new URL(String(input));
  expect(url.origin).toBe('https://dapi.kakao.com');
  expect(url.searchParams.get('page')).toBe('2');
  expect(url.searchParams.get('size')).toBe('15');
  expect(url.toString()).not.toContain('secret-key');
  expect(init?.headers).toEqual({Authorization: 'KakaoAK secret-key'});
  expect(result.documents).toEqual([place]);
});
it('reports missing configuration, quota, credential, transport and malformed response errors safely', async () => {
  const request = vi.fn<typeof fetch>();
  await expect(kakaoDirectorySearch('', request)('서울', 1)).rejects.toMatchObject({status: 503});
  expect(request).not.toHaveBeenCalled();
  for (const status of [401, 429]) {
    request.mockResolvedValueOnce(new Response('private upstream details', {status}));
    await expect(kakaoDirectorySearch('key', request)('서울', 1)).rejects.toMatchObject({
      status: status === 429 ? 429 : 502,
    });
  }
  request.mockRejectedValueOnce(new Error('sensitive network details'));
  await expect(kakaoDirectorySearch('key', request)('서울', 1)).rejects.toThrow('연결하지 못했어요');
  request.mockResolvedValueOnce(new Response('not-json'));
  await expect(kakaoDirectorySearch('key', request)('서울', 1)).rejects.toMatchObject({status: 502});
});
