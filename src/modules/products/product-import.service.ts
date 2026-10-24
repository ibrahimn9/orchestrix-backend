import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Product, ProductStatus } from './entities/product.entity';
import { ProductCategory } from './entities/product-category.entity';
import { CreateProductPayloadDto } from './dto/create-product.dto';
import { ProductsService, MAX_PRODUCT_IMAGES } from './products.service';
import { User } from '../users/entities/user.entity';
import { parseCsv, parseLocaleNumber } from '../../utils/csv.utils';

export const MAX_IMPORT_ROWS = 2000;

type Field =
  | 'handle' | 'title' | 'description' | 'category' | 'status'
  | 'price' | 'compareAtPrice' | 'costPrice' | 'quantity' | 'sku' | 'trackInventory' | 'image';

/** Accepted column names (accents, case and punctuation are ignored), incl. Shopify export names */
const ALIASES: Record<Field, string[]> = {
  handle: ['handle', 'identifiant'],
  title: ['title', 'titre', 'name', 'nom', 'produit'],
  description: ['description', 'bodyhtml', 'body'],
  category: ['category', 'categorie', 'type', 'producttype', 'productcategory'],
  status: ['status', 'statut'],
  price: ['price', 'prix', 'variantprice'],
  compareAtPrice: ['compareatprice', 'variantcompareatprice', 'prixbarre', 'ancienprix'],
  costPrice: ['cost', 'costperitem', 'cout', 'coutpararticle', 'prixdachat'],
  quantity: ['quantity', 'quantite', 'stock', 'qty', 'variantinventoryqty'],
  sku: ['sku', 'variantsku', 'reference', 'ref'],
  trackInventory: ['trackinventory', 'suivrestock', 'suivrelaquantite', 'variantinventorytracker'],
  image: ['imageurl', 'imagesrc', 'image', 'photo'],
};

const normalize = (h: string) => h.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

const STATUS: Record<string, ProductStatus> = {
  active: ProductStatus.ACTIVE, actif: ProductStatus.ACTIVE,
  draft: ProductStatus.DRAFT, brouillon: ProductStatus.DRAFT,
  archived: ProductStatus.ARCHIVED, archive: ProductStatus.ARCHIVED, archivee: ProductStatus.ARCHIVED,
};

const YES = ['yes', 'oui', 'true', '1', 'shopify', 'y', 'o'];

export interface ImportIssue {
  row: number;
  title?: string;
  message: string;
}

export interface ImportResult {
  created: number;
  skipped: ImportIssue[];
  errors: ImportIssue[];
  warnings: ImportIssue[];
}

interface Row {
  line: number;
  get: (field: Field) => string;
  option: (index: number, part: 'name' | 'value') => string;
}

@Injectable()
export class ProductImportService {
  constructor(
    private readonly productsService: ProductsService,
    @InjectRepository(Product)
    private readonly productsRepository: Repository<Product>,
    @InjectRepository(ProductCategory)
    private readonly categoriesRepository: Repository<ProductCategory>,
  ) {}

  async importCsv(storeId: string, csv: string, user: User): Promise<ImportResult> {
    const store = await this.productsService.assertStoreAccess(user, storeId, 'write');

    const table = parseCsv(csv);
    if (table.length < 2) throw new BadRequestException('The file has no product rows');
    if (table.length - 1 > MAX_IMPORT_ROWS) {
      throw new BadRequestException(`Too many rows (max ${MAX_IMPORT_ROWS} per file)`);
    }

    // Map columns to fields
    const header = table[0].map(normalize);
    const columnOf = {} as Record<Field, number>;
    for (const field of Object.keys(ALIASES) as Field[]) {
      columnOf[field] = header.findIndex((h) => ALIASES[field].includes(h));
    }
    if (columnOf.title === -1) {
      throw new BadRequestException('Missing a "Title" column (or "Titre" / "Nom")');
    }
    const optionColumn = (index: number, part: 'name' | 'value') =>
      header.findIndex((h) =>
        part === 'name'
          ? h === `option${index}name` || h === `option${index}nom`
          : h === `option${index}value` || h === `option${index}valeur`,
      );
    const optionColumns = [1, 2, 3].map((i) => ({ name: optionColumn(i, 'name'), value: optionColumn(i, 'value') }));
    const tracksColumnIsShopify = columnOf.trackInventory !== -1 && header[columnOf.trackInventory] === 'variantinventorytracker';

    const rows: Row[] = table.slice(1).map((cells, i) => ({
      line: i + 2, // header is line 1
      get: (field) => (columnOf[field] >= 0 ? (cells[columnOf[field]] ?? '').trim() : ''),
      option: (index, part) => {
        const col = optionColumns[index - 1][part];
        return col >= 0 ? (cells[col] ?? '').trim() : '';
      },
    }));

    // Group rows into products: same Handle (Shopify) or same Title; blank rows continue the previous product
    const groups: Row[][] = [];
    const byKey = new Map<string, Row[]>();
    let current: Row[] | null = null;
    for (const row of rows) {
      const key = (row.get('handle') || row.get('title')).toLowerCase();
      if (!key) {
        if (current) current.push(row);
        continue;
      }
      current = byKey.get(key) ?? null;
      if (!current) {
        current = [];
        byKey.set(key, current);
        groups.push(current);
      }
      current.push(row);
    }

    const result: ImportResult = { created: 0, skipped: [], errors: [], warnings: [] };

    const existing = await this.productsRepository.find({ where: { store: { id: storeId } }, select: ['id', 'name'] });
    const takenTitles = new Set(existing.map((p) => p.name.trim().toLowerCase()));
    const categories = await this.categoriesRepository.find({ where: { store: { id: storeId } } });

    for (const group of groups) {
      const first = group.find((r) => r.get('title')) ?? group[0];
      const title = first.get('title');
      const issue = (message: string, row = first.line): ImportIssue => ({ row, title, message });

      if (!title) {
        result.errors.push(issue('Missing title'));
        continue;
      }
      if (takenTitles.has(title.toLowerCase())) {
        result.skipped.push(issue('A product with this title already exists'));
        continue;
      }

      try {
        // Options: names from the first row (Shopify's "Title / Default Title" = no options)
        const optionNames = [1, 2, 3]
          .map((i) => first.option(i, 'name'))
          .filter((n) => n && !(n.toLowerCase() === 'title' && first.option(1, 'value') === 'Default Title'));

        const variantRows = group.filter(
          (r) => r.get('price') || r.get('quantity') || r.get('sku') || [1, 2, 3].some((i) => r.option(i, 'value')),
        );
        if (variantRows.length === 0) throw new Error('Missing price');
        if (optionNames.length === 0 && variantRows.length > 1) {
          throw new Error('Several rows for the same product need option columns (e.g. Option1 Name = Taille)');
        }

        const number = (row: Row, field: Field, label: string) => {
          const n = parseLocaleNumber(row.get(field));
          if (n !== null && (Number.isNaN(n) || n < 0)) throw new Error(`Invalid ${label} "${row.get(field)}" (row ${row.line})`);
          return n;
        };

        const variants = variantRows.map((row) => {
          const price = number(row, 'price', 'price');
          if (price === null || price <= 0) throw new Error(`Missing price (row ${row.line})`);
          const characteristics: Record<string, string> = {};
          optionNames.forEach((name, i) => {
            const value = row.option(i + 1, 'value');
            if (!value) throw new Error(`Missing value for option "${name}" (row ${row.line})`);
            characteristics[name] = value;
          });
          return {
            characteristics,
            price,
            compareAtPrice: number(row, 'compareAtPrice', 'compare-at price'),
            costPrice: number(row, 'costPrice', 'cost'),
            quantity: Math.floor(number(row, 'quantity', 'quantity') ?? 0),
            sku: row.get('sku') || null,
          };
        });

        const options = optionNames.map((name) => ({
          name,
          values: [...new Set(variants.map((v) => v.characteristics[name]))],
        }));

        const images = [...new Set(group.map((r) => r.get('image')).filter((url) => /^https?:\/\/\S+$/i.test(url)))];
        if (images.length > MAX_PRODUCT_IMAGES) {
          result.warnings.push(issue(`Only the first ${MAX_PRODUCT_IMAGES} images were kept`));
        }

        const trackRaw = first.get('trackInventory').toLowerCase();
        const trackInventory = trackRaw ? YES.includes(trackRaw) : !tracksColumnIsShopify;

        let status = STATUS[normalize(first.get('status'))] ?? ProductStatus.ACTIVE;
        if (first.get('status') && !STATUS[normalize(first.get('status'))]) {
          result.warnings.push(issue(`Unknown status "${first.get('status')}", imported as active`));
        }
        if (status === ProductStatus.ACTIVE && images.length === 0) {
          status = ProductStatus.DRAFT;
          result.warnings.push(issue('No image: imported as draft'));
        }

        // Category by name, created when missing
        let categoryId: string | null = null;
        const categoryName = first.get('category');
        if (categoryName) {
          let category = categories.find((c) => c.name.toLowerCase() === categoryName.toLowerCase());
          if (!category) {
            category = await this.categoriesRepository.save(this.categoriesRepository.create({ name: categoryName.slice(0, 60), store }));
            categories.push(category);
          }
          categoryId = category.id;
        }

        const dto = plainToInstance(CreateProductPayloadDto, {
          storeId,
          name: title,
          description: first.get('description').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
          status,
          categoryId,
          trackInventory,
          options,
          variants,
        });
        const errors = await validate(dto, { whitelist: true });
        if (errors.length > 0) {
          const messages = errors.flatMap(function collect(e): string[] {
            return [...Object.values(e.constraints ?? {}), ...(e.children ?? []).flatMap(collect)];
          });
          throw new Error(messages.join(', '));
        }

        // Image URLs are kept as-is (like Shopify-synced products)
        await this.productsService.create(dto, images.slice(0, MAX_PRODUCT_IMAGES), user);
        takenTitles.add(title.toLowerCase());
        result.created++;
      } catch (err: any) {
        const message = err?.response?.message ?? err?.message ?? 'Invalid product';
        result.errors.push(issue(Array.isArray(message) ? message.join(', ') : String(message)));
      }
    }

    return result;
  }
}
