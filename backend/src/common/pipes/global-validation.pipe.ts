import { ValidationPipe } from '@nestjs/common';
import { GlobalHttpExceptionFilter } from '../http-exception.filter';

export function createGlobalValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    exceptionFactory: (errors) =>
      GlobalHttpExceptionFilter.validationException(errors),
  });
}
