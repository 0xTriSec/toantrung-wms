import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ValidationError } from 'class-validator';
import { Request, Response } from 'express';

interface ErrorEnvelope {
  statusCode: number;
  code: string;
  message: string | string[];
  path: string;
  timestamp: string;
  details?: Array<{ field: string; messages: string[] }>;
}

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalHttpExceptionFilter.name);

  static validationException(errors: ValidationError[]): HttpException {
    const details: NonNullable<ErrorEnvelope['details']> = [];
    const collect = (items: ValidationError[], parentPath = ''): void => {
      for (const error of items) {
        const field = parentPath
          ? `${parentPath}.${error.property}`
          : error.property;
        const messages = Object.values(error.constraints ?? {});
        if (messages.length > 0) details.push({ field, messages });
        collect(error.children ?? [], field);
      }
    };
    collect(errors);

    return new HttpException(
      {
        statusCode: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details,
      },
      HttpStatus.BAD_REQUEST,
    );
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();
    const isHttpException = exception instanceof HttpException;
    const statusCode = isHttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;
    const raw = isHttpException ? exception.getResponse() : undefined;
    const payload =
      typeof raw === 'object' && raw !== null && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : undefined;
    const messageValue =
      payload?.message ??
      raw ??
      (isHttpException ? exception.message : undefined);
    const message = this.safeMessage(
      statusCode,
      messageValue,
      request.url,
      request.path,
    );
    const code =
      typeof payload?.code === 'string'
        ? payload.code
        : this.defaultCode(statusCode);
    const details = this.safeDetails(payload?.details);

    if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      const name =
        exception instanceof Error ? exception.name : 'UnknownException';
      this.logger.error(
        `Unhandled ${name} for ${request.method} ${request.path}`,
      );
    }

    const body: ErrorEnvelope = {
      statusCode,
      code,
      message,
      path: request.path,
      timestamp: new Date().toISOString(),
      ...(details ? { details } : {}),
    };
    response.status(statusCode).json(body);
  }

  private safeMessage(
    statusCode: number,
    value: unknown,
    requestUrl: string,
    requestPath: string,
  ): string | string[] {
    if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR)
      return 'Đã có lỗi xảy ra, vui lòng thử lại sau';
    const sanitize = (message: string): string =>
      requestUrl !== requestPath
        ? message.split(requestUrl).join(requestPath)
        : message;
    if (
      Array.isArray(value) &&
      value.every((item) => typeof item === 'string')
    ) {
      return value.map(sanitize);
    }
    return typeof value === 'string' ? sanitize(value) : 'Request failed';
  }

  private defaultCode(statusCode: number): string {
    switch (statusCode) {
      case HttpStatus.BAD_REQUEST:
        return 'BAD_REQUEST';
      case HttpStatus.UNAUTHORIZED:
        return 'UNAUTHORIZED';
      case HttpStatus.FORBIDDEN:
        return 'FORBIDDEN';
      case HttpStatus.NOT_FOUND:
        return 'NOT_FOUND';
      case HttpStatus.CONFLICT:
        return 'CONFLICT';
      case HttpStatus.TOO_MANY_REQUESTS:
        return 'TOO_MANY_ATTEMPTS';
      default:
        return statusCode >= 500 ? 'INTERNAL_ERROR' : 'HTTP_ERROR';
    }
  }

  private safeDetails(value: unknown): ErrorEnvelope['details'] {
    if (!Array.isArray(value)) return undefined;
    const details = value.filter(
      (item): item is { field: string; messages: string[] } => {
        if (typeof item !== 'object' || item === null) return false;
        const detail = item as Record<string, unknown>;
        return (
          typeof detail.field === 'string' &&
          Array.isArray(detail.messages) &&
          detail.messages.every((message) => typeof message === 'string')
        );
      },
    );
    return details.length > 0 ? details : undefined;
  }
}
