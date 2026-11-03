import { HttpException, HttpStatus } from '@nestjs/common';

export class AppException extends HttpException {
  constructor(
    status: number,
    code: string,
    message: string,
    details?: Array<{ field: string; messages: string[] }>,
  ) {
    super(
      { statusCode: status, code, message, ...(details ? { details } : {}) },
      status,
    );
  }
}

export class BusinessException extends AppException {
  constructor(
    code: string,
    message: string,
    status = HttpStatus.UNPROCESSABLE_ENTITY,
  ) {
    super(status, code, message);
  }
}

export class ResourceNotFoundException extends AppException {
  constructor(resource: string) {
    super(
      HttpStatus.NOT_FOUND,
      'RESOURCE_NOT_FOUND',
      `${resource} was not found`,
    );
  }
}

export class ConflictException extends AppException {
  constructor(code: string, message: string) {
    super(HttpStatus.CONFLICT, code, message);
  }
}
