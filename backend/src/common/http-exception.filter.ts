import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { Logger } from '@nestjs/common';

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  // BA 2026-11-29: lỗi 500 trước đây bị nuốt hoàn toàn (không log, không
  // stack) nên rất khó truy nguyên. Luôn log lỗi gốc + ngữ cảnh request
  // để kỹ sư vận hành đọc được từ `docker compose logs backend`.
  private readonly logger = new Logger('HttpException');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse();

    if (exception instanceof HttpException) {
      const payload = exception.getResponse() as any;
      const status = exception.getStatus();
      if (status >= 500) {
        this.logInternal(exception, host);
      }
      if (typeof payload === 'object' && payload !== null && 'code' in payload) {
        return res.status(status).json(payload);
      }
      return res.status(status).json({
        statusCode: status,
        code: status === 429 ? 'TOO_MANY_ATTEMPTS' : status === 400 ? 'VALIDATION_ERROR' : 'ERROR',
        message: (payload as any)?.message ?? exception.message,
      });
    }

    this.logInternal(exception, host);
    return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Đã có lỗi xảy ra, vui lòng thử lại sau',
    });
  }

  /** Ghi log lỗi gốc kèm method + path để truy nguyên nhanh. */
  private logInternal(exception: unknown, host: ArgumentsHost): void {
    try {
      const req = host.switchToHttp().getRequest();
      const method = req?.method ?? '?';
      const url = req?.originalUrl ?? req?.url ?? '?';
      const stack = exception instanceof Error ? exception.stack : String(exception);
      this.logger.error(`${method} ${url} — ${stack}`);
    } catch {
      // Không để lỗi logging che mất lỗi gốc.
      this.logger.error(String(exception));
    }
  }
}
