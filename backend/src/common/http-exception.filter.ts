import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse();

    if (exception instanceof HttpException) {
      const payload = exception.getResponse() as any;
      const status = exception.getStatus();
      if (typeof payload === 'object' && payload !== null && 'code' in payload) {
        return res.status(status).json(payload);
      }
      return res.status(status).json({
        statusCode: status,
        code: status === 429 ? 'TOO_MANY_ATTEMPTS' : status === 400 ? 'VALIDATION_ERROR' : 'ERROR',
        message: (payload as any)?.message ?? exception.message,
      });
    }

    return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Đã có lỗi xảy ra, vui lòng thử lại sau',
    });
  }
}
