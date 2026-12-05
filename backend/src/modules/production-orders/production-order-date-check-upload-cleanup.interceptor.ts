import { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { catchError } from 'rxjs';
import { removeUploadedDateCheckFiles } from './production-order-date-check-upload.config';

export class DateCheckUploadCleanupInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(
      catchError(async (error: unknown) => {
        const request = context.switchToHttp().getRequest<{
          files?: Record<string, Express.Multer.File[]>;
        }>();
        await removeUploadedDateCheckFiles(Object.values(request.files ?? {}).flat());
        throw error;
      }),
    );
  }
}
