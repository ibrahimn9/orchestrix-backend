import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { promises as fs } from 'fs';
import { join, normalize, sep } from 'path';
import { catchError, Observable, throwError } from 'rxjs';

const UPLOADS_ROOT = join(process.cwd(), 'uploads');
const logger = new Logger('UploadUtils');

/**
 * Delete a file previously stored under ./uploads, given its public path
 * (e.g. "/uploads/stores/123.png"). Paths outside ./uploads and missing files
 * are ignored, so this is safe to call with stored DB values.
 */
export async function removeUploadedFile(
  publicPath?: string | null,
): Promise<void> {
  if (!publicPath || !publicPath.startsWith('/uploads/')) return;
  const fullPath = normalize(join(process.cwd(), publicPath));
  if (!fullPath.startsWith(UPLOADS_ROOT + sep)) return;
  try {
    await fs.unlink(fullPath);
  } catch (err: any) {
    if (err?.code !== 'ENOENT')
      logger.warn(`Could not delete ${publicPath}: ${err?.message}`);
  }
}

/**
 * Multer writes uploads to disk before validation and the handler run, so a
 * rejected request (400/403/...) would leave an orphaned file. This removes
 * the uploaded file whenever the request fails.
 */
@Injectable()
export class CleanupUploadOnErrorInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest();
    return next.handle().pipe(
      catchError((err) => {
        const file: Express.Multer.File | undefined = req.file;
        if (file?.path) {
          fs.unlink(file.path).catch(() => undefined);
        }
        return throwError(() => err);
      }),
    );
  }
}
