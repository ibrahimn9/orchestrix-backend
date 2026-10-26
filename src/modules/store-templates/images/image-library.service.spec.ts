import { ImageLibraryService } from './image-library.service';
import { IMAGE_LIBRARY, unsplashUrl } from '../ai/template-image-library';

/** In-memory stand-in for the stock_images repository */
function fakeRepo() {
  const rows: any[] = [];
  return {
    rows,
    find: jest.fn(async (opts: any) => {
      if (Array.isArray(opts?.where) && opts.where[0]?.providerId) {
        return rows.filter((r) => opts.where.some((w: any) => w.provider === r.provider && w.providerId === r.providerId));
      }
      return rows;
    }),
    create: jest.fn((data: any) => ({ ...data })),
    upsert: jest.fn(async (items: any[]) => {
      for (const item of items) {
        if (!rows.some((r) => r.provider === item.provider && r.providerId === item.providerId)) {
          rows.push({ id: `id-${rows.length}`, usedCount: 0, ...item });
        }
      }
    }),
    increment: jest.fn(async () => undefined),
  };
}

const config = (env: Record<string, string> = {}) => ({ get: (key: string) => env[key] }) as any;

describe('ImageLibraryService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('resolves a library key and a product photo', async () => {
    const service = new ImageLibraryService(fakeRepo() as any, config());
    const used = new Set<string>();
    const key = IMAGE_LIBRARY[0];
    expect(await service.resolve({ key: key.key, sector: key.sector, role: 'hero', width: 800 }, used)).toBe(unsplashUrl(key.photoId, 800));
    expect(await service.resolve({ key: 'product:2', sector: 'fashion', role: 'editorial' }, used, ['http://x/a.jpg', 'http://x/b.jpg'])).toBe('http://x/b.jpg');
  });

  it('matches a described image against curated tags', async () => {
    const service = new ImageLibraryService(fakeRepo() as any, config());
    const url = await service.resolve({ query: 'zellige tiles heritage fountain', sector: 'craft', role: 'hero' }, new Set());
    const zellige = IMAGE_LIBRARY.find((i) => i.key === 'craft_hero_1')!;
    expect(url).toContain(zellige.photoId);
  });

  it('never repeats a photo within one theme', async () => {
    const service = new ImageLibraryService(fakeRepo() as any, config());
    const used = new Set<string>();
    const urls: string[] = [];
    for (let i = 0; i < 4; i++) urls.push(await service.resolve({ query: 'clothes rack boutique', sector: 'fashion', role: 'hero' }, used));
    expect(new Set(urls.map((u) => u.split('?')[0])).size).toBe(4);
  });

  it('falls back to the sector when nothing matches', async () => {
    const service = new ImageLibraryService(fakeRepo() as any, config());
    const url = await service.resolve({ query: 'zzz qqq', sector: 'food', role: 'hero' }, new Set());
    expect(IMAGE_LIBRARY.some((i) => i.sector === 'food' && url.includes(i.photoId))).toBe(true);
  });

  it('searches Unsplash when configured, stores the results and reuses them', async () => {
    const repo = fakeRepo();
    const service = new ImageLibraryService(repo as any, config({ UNSPLASH_ACCESS_KEY: 'k' }));
    const fetchMock = jest.spyOn(global, 'fetch' as any).mockImplementation(async (url: any) => {
      if (String(url).includes('/search/photos')) {
        return {
          ok: true,
          json: async () => ({
            results: [1, 2, 3].map((n) => ({
              id: `u${n}`,
              urls: { raw: `https://images.unsplash.com/photo-u${n}?ixid=1` },
              alt_description: 'olive oil bottles on a wooden table',
              user: { name: 'Ana', links: { html: 'https://unsplash.com/@ana' } },
              links: { html: `https://unsplash.com/photos/u${n}`, download_location: `https://api.unsplash.com/photos/u${n}/download` },
            })),
          }),
        } as any;
      }
      return { ok: true, json: async () => ({}) } as any;
    });

    const first = await service.resolve({ query: 'olive oil bottles', sector: 'food', role: 'hero' }, new Set());
    expect(first).toContain('images.unsplash.com/photo-u1');
    expect(first).toContain('w=1920');
    expect(repo.rows).toHaveLength(3);
    // Unsplash asks to be told when a photo is used
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/download'))).toBe(true);

    fetchMock.mockClear();
    const second = await service.resolve({ query: 'olive oil', sector: 'food', role: 'hero' }, new Set());
    expect(second).toContain('images.unsplash.com/photo-u');
    // Served from the stored results, no new search
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/search/photos'))).toBe(false);
  });

  it('keeps working when the provider fails', async () => {
    const service = new ImageLibraryService(fakeRepo() as any, config({ UNSPLASH_ACCESS_KEY: 'k' }));
    jest.spyOn(global, 'fetch' as any).mockRejectedValue(new Error('offline'));
    const url = await service.resolve({ query: 'unknown thing', sector: 'beauty', role: 'editorial' }, new Set());
    expect(url).toContain('images.unsplash.com/photo-');
  });
});
