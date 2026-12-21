import express, {type Express} from 'express';
import type {BoardAuthorization} from './board-auth';
import {ApiError} from './errors';
import {localImageStorage, storeImage, type ImageStorage} from './image-storage';

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
export function registerMarketImageRoutes(
  app: Express,
  uploadsDir: string,
  auth: BoardAuthorization,
  storage: ImageStorage = localImageStorage(uploadsDir)
) {
  app.post(
    '/api/admin/market/images',
    async (req, _res, next) => {
      await auth.admin(req);
      if (!imageTypes.has(req.get('Content-Type')?.split(';')[0] ?? ''))
        throw new ApiError(415, 'JPG, PNG, WebP 이미지를 선택해주세요.');
      next();
    },
    express.raw({type: [...imageTypes], limit: 4 * 1024 * 1024, inflate: false}),
    async (req, res) => {
      res.status(201).json({imageUrl: await storeImage(req.body, storage)});
    }
  );
  app.get('/api/market/images/:filename', async (req, res) => {
    await auth.member(req);
    const filename = String(req.params.filename);
    if (!/^[a-f0-9]{64}\.webp$/.test(filename)) throw new ApiError(404, '이미지를 찾을 수 없습니다.');
    const bytes = await storage.get(filename);
    res.type('image/webp').send(bytes);
  });
}
