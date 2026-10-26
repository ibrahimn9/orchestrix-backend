import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StockImage } from './stock-image.entity';
import {
  IMAGE_LIBRARY,
  ImageRole,
  ImageSector,
  libraryImage,
  resolveImageKey,
  unsplashUrl,
} from '../ai/template-image-library';

export interface ImageRequest {
  /** Library key ("fashion_hero_2") or "product:<n>" for the store's nth product photo */
  key?: string;
  /** What the picture should show, in English ("handmade ceramic bowls on linen") */
  query?: string;
  sector: ImageSector;
  role: ImageRole;
  width?: number;
}

export interface ImageCandidate {
  url: string;
  thumbUrl: string;
  description: string;
  source: 'curated' | 'unsplash' | 'pexels';
  credit?: { name: string; url: string | null } | null;
}

const STOP_WORDS = new Set(['the', 'and', 'with', 'for', 'of', 'on', 'in', 'a', 'an', 'to', 'at', 'by', 'photo', 'image', 'picture', 'background', 'shot']);

const words = (text: string) =>
  (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/s$/, ''))
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));

const ORIENTATION: Record<ImageRole, 'landscape' | 'portrait'> = {
  hero: 'landscape',
  banner: 'landscape',
  editorial: 'portrait',
  about: 'portrait',
};

/**
 * Resolves theme image requests: curated library, then photos found earlier,
 * then a live Unsplash/Pexels search (UNSPLASH_ACCESS_KEY / PEXELS_API_KEY),
 * whose results are stored so the library keeps growing.
 */
@Injectable()
export class ImageLibraryService {
  private readonly logger = new Logger(ImageLibraryService.name);

  constructor(
    @InjectRepository(StockImage) private readonly stockImages: Repository<StockImage>,
    private readonly config: ConfigService,
  ) {}

  get searchEnabled() {
    return !!(this.config.get<string>('UNSPLASH_ACCESS_KEY') || this.config.get<string>('PEXELS_API_KEY'));
  }

  /**
   * One image URL for a theme slot. `used` holds URLs already used in this
   * theme so sections don't repeat the same photo; `productImages` are the
   * store's own photos (absolute URLs).
   */
  async resolve(request: ImageRequest, used: Set<string>, productImages: string[] = []): Promise<string> {
    const width = request.width ?? (request.role === 'hero' || request.role === 'banner' ? 1920 : 1200);
    const take = (url: string) => {
      used.add(this.identity(url));
      return url;
    };
    const fresh = (url: string) => !used.has(this.identity(url));

    // 1. Explicit picks
    const productMatch = /^product:(\d+)$/.exec(request.key ?? '');
    if (productMatch) {
      const url = productImages[Number(productMatch[1]) - 1];
      if (url && fresh(url)) return take(url);
    }
    const known = libraryImage(request.key);
    if (known && fresh(unsplashUrl(known.photoId, width))) return take(unsplashUrl(known.photoId, width));

    const query = request.query?.trim() || '';
    if (query) {
      // 2. Strong curated match, from the same sector (or a general shot)
      const curated = this.scoreCurated(query, request.sector, request.role).filter((c) => fresh(c.url(width)));
      const sameSector = curated.filter((c) => c.image.sector === request.sector || c.image.sector === 'general');
      if (sameSector[0]?.score >= 4) return take(this.pickTop(sameSector).url(width));

      // 3. Photos found by earlier searches
      const cached = await this.scoreCached(query, request.sector, request.role);
      const cachedFresh = cached.filter((c) => fresh(this.sized(c.image, width)));
      if (cachedFresh[0]?.score >= 2) return take(await this.use(this.pickTop(cachedFresh).image, width));

      // 4. Live search (stored for next time)
      const found = await this.search(query, request.sector, ORIENTATION[request.role]);
      const pick = found.find((image) => fresh(this.sized(image, width)));
      if (pick) return take(await this.use(pick, width));

      // 5. Weaker curated match (any sector)
      if (sameSector[0]?.score >= 2) return take(this.pickTop(sameSector).url(width));
      if (curated[0]?.score >= 2) return take(this.pickTop(curated).url(width));
    }

    // 6. Sector fallback, avoiding repeats when possible
    const sectorPool = IMAGE_LIBRARY.filter((i) => i.sector === request.sector && i.role === request.role)
      .concat(IMAGE_LIBRARY.filter((i) => i.sector === request.sector && i.role !== request.role))
      .map((i) => unsplashUrl(i.photoId, width));
    const free = sectorPool.find(fresh);
    return take(free ?? resolveImageKey(undefined, request.sector, request.role, width));
  }

  /** Image picker for the theme editor: curated + stored photos, plus a live search when available. */
  async browse(query: string, sector: ImageSector, role: ImageRole = 'hero'): Promise<ImageCandidate[]> {
    const width = 1600;
    const results: ImageCandidate[] = [];
    const seen = new Set<string>();
    const push = (c: ImageCandidate) => {
      const id = this.identity(c.url);
      if (seen.has(id)) return;
      seen.add(id);
      results.push(c);
    };

    const curated = query
      ? this.scoreCurated(query, sector, role).filter((c) => c.score >= 2)
      : IMAGE_LIBRARY.filter((i) => i.sector === sector).map((image) => ({ image, score: 1, url: (w: number) => unsplashUrl(image.photoId, w) }));
    curated.slice(0, 24).forEach((c) =>
      push({ url: c.url(width), thumbUrl: c.url(400), description: c.image.description, source: 'curated', credit: null }),
    );

    if (query) {
      const cached = await this.scoreCached(query, sector, role);
      cached.slice(0, 24).forEach(({ image }) => push(this.candidate(image, width)));
      if (results.length < 12) (await this.search(query, sector, ORIENTATION[role])).forEach((image) => push(this.candidate(image, width)));
    }
    return results.slice(0, 36);
  }

  // ── matching ──────────────────────────────────────────────────────────────

  private scoreCurated(query: string, sector: ImageSector, role: ImageRole) {
    const q = new Set(words(query));
    return IMAGE_LIBRARY.map((image) => {
      const vocabulary = new Set([...words(image.description), ...image.tags.flatMap(words)]);
      let score = 0;
      q.forEach((w) => vocabulary.has(w) && (score += 2));
      if (score > 0 && image.sector === sector) score += 1;
      if (score > 0 && image.role === role) score += 1;
      return { image, score, url: (w: number) => unsplashUrl(image.photoId, w) };
    })
      .filter((c) => c.score > 0)
      .sort((a, b) => b.score - a.score);
  }

  private async scoreCached(query: string, sector: ImageSector, role: ImageRole) {
    const q = new Set(words(query));
    if (q.size === 0) return [];
    const rows = await this.stockImages.find({ where: [{ sector }, { sector: 'general' }], take: 500, order: { usedCount: 'ASC' } });
    return rows
      .map((image) => {
        const vocabulary = new Set([...words(image.description ?? ''), ...words(image.query)]);
        let score = 0;
        q.forEach((w) => vocabulary.has(w) && (score += 1));
        if (score > 0 && image.orientation === ORIENTATION[role]) score += 1;
        return { image, score };
      })
      .filter((c) => c.score > 0)
      .sort((a, b) => b.score - a.score);
  }

  /** Random pick among the best-scoring matches, so two generations differ. */
  private pickTop<T extends { score: number }>(ranked: T[]): T {
    const top = ranked.filter((r) => r.score === ranked[0].score).slice(0, 4);
    return top[Math.floor(Math.random() * top.length)];
  }

  // ── providers ─────────────────────────────────────────────────────────────

  private async search(query: string, sector: ImageSector, orientation: 'landscape' | 'portrait'): Promise<StockImage[]> {
    const unsplashKey = this.config.get<string>('UNSPLASH_ACCESS_KEY');
    const pexelsKey = this.config.get<string>('PEXELS_API_KEY');
    if (!unsplashKey && !pexelsKey) return [];
    try {
      const found = unsplashKey ? await this.searchUnsplash(query, orientation, unsplashKey) : await this.searchPexels(query, orientation, pexelsKey!);
      if (found.length === 0) return [];
      const rows = found.map((f) => this.stockImages.create({ ...f, query, sector, orientation }));
      await this.stockImages.upsert(rows, { conflictPaths: ['provider', 'providerId'], skipUpdateIfNoValuesChanged: true });
      return this.stockImages.find({ where: rows.map((r) => ({ provider: r.provider, providerId: r.providerId })) });
    } catch (error) {
      this.logger.warn(`Stock photo search failed for "${query}": ${(error as Error).message}`);
      return [];
    }
  }

  private async searchUnsplash(query: string, orientation: string, key: string): Promise<Partial<StockImage>[]> {
    const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=12&orientation=${orientation}&content_filter=high`;
    const res = await fetch(url, { headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' } });
    if (!res.ok) throw new Error(`Unsplash ${res.status}`);
    const data: any = await res.json();
    return (data.results ?? []).map((p: any) => ({
      provider: 'unsplash' as const,
      providerId: p.id,
      baseUrl: p.urls?.raw,
      description: p.alt_description || p.description || null,
      photographer: p.user?.name ?? null,
      photographerUrl: p.user?.links?.html ?? null,
      sourceUrl: p.links?.html ?? null,
      downloadLocation: p.links?.download_location ?? null,
    }));
  }

  private async searchPexels(query: string, orientation: string, key: string): Promise<Partial<StockImage>[]> {
    const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=12&orientation=${orientation}`;
    const res = await fetch(url, { headers: { Authorization: key } });
    if (!res.ok) throw new Error(`Pexels ${res.status}`);
    const data: any = await res.json();
    return (data.photos ?? []).map((p: any) => ({
      provider: 'pexels' as const,
      providerId: String(p.id),
      baseUrl: p.src?.original,
      description: p.alt || null,
      photographer: p.photographer ?? null,
      photographerUrl: p.photographer_url ?? null,
      sourceUrl: p.url ?? null,
      downloadLocation: null,
    }));
  }

  /** Count the use and, for Unsplash, report the download as their API terms require. */
  private async use(image: StockImage, width: number) {
    await this.stockImages.increment({ id: image.id }, 'usedCount', 1);
    const key = this.config.get<string>('UNSPLASH_ACCESS_KEY');
    if (image.provider === 'unsplash' && image.downloadLocation && key) {
      fetch(image.downloadLocation, { headers: { Authorization: `Client-ID ${key}` } }).catch(() => undefined);
    }
    return this.sized(image, width);
  }

  private sized(image: StockImage, width: number) {
    return image.provider === 'unsplash'
      ? `${image.baseUrl}${image.baseUrl.includes('?') ? '&' : '?'}auto=format&fit=crop&w=${width}&q=80`
      : `${image.baseUrl}?auto=compress&cs=tinysrgb&w=${width}`;
  }

  private candidate(image: StockImage, width: number): ImageCandidate {
    return {
      url: this.sized(image, width),
      thumbUrl: this.sized(image, 400),
      description: image.description ?? image.query,
      source: image.provider,
      credit: image.photographer ? { name: image.photographer, url: image.photographerUrl } : null,
    };
  }

  /** Same photo at another size counts as the same image. */
  private identity(url: string) {
    return url.split('?')[0];
  }
}
