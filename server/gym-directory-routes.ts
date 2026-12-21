import type {Express} from 'express';
import {z} from 'zod';
import {rateLimit} from 'express-rate-limit';
import {PostgresDatabase, type Database} from './database';
import {DatabaseRateStore} from './rate-store';
import type {BoardAuthorization} from './board-auth';
import {GYM_DIRECTORY_REGIONS, type DirectorySearch} from './gym-directory';

export function registerGymDirectoryRoutes(
  app: Express,
  db: Database,
  auth: BoardAuthorization,
  search: DirectorySearch,
  configured: boolean
) {
  app.get('/api/gyms/discovery', async (req, res) => {
    await auth.member(req);
    res.json({regions: GYM_DIRECTORY_REGIONS, configured});
  });
  app.get(
    '/api/gyms/discover',
    async (req, _res, next) => {
      await auth.member(req);
      next();
    },
    rateLimit({
      store: db instanceof PostgresDatabase ? new DatabaseRateStore(db, 'gym-discovery:') : undefined,
      windowMs: 60 * 1000,
      limit: 30,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: {error: '검색 요청이 많아요. 잠시 후 다시 검색해주세요.'},
    }),
    async (req, res) => {
      const input = z
        .object({
          region: z.string().refine(region => GYM_DIRECTORY_REGIONS.includes(region), '서울·경기 지역을 선택해주세요.'),
          query: z.string().trim().max(100).default(''),
          page: z.coerce.number().int().min(1).max(3).default(1),
        })
        .parse(req.query);
      const result = await search(`${input.region} ${input.query || '클라이밍'}`, input.page);
      const places = result.documents.filter(place => {
        const address = (place.address_name || place.road_address_name)
          .replace(/^서울특별시(?=\s|$)/, '서울')
          .replace(/^경기도(?=\s|$)/, '경기');
        return (
          (address === input.region || address.startsWith(`${input.region} `)) &&
          /클라이밍|암벽|볼더링/.test(place.category_name)
        );
      });
      res.json({
        places,
        page: input.page,
        isEnd: result.meta.is_end || input.page === 3,
        limitReached: result.meta.total_count > result.meta.pageable_count,
      });
    }
  );
}
