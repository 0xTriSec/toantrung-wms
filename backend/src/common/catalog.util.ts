import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

// Prisma contains uses LIKE; escape pattern characters for literal code/name searches.
export function escapeCatalogSearch(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function requireCatalogUpdate(dto: object): void {
  if (Object.keys(dto).length === 0) {
    throw new BadRequestException({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Cần ít nhất một trường cập nhật',
    });
  }
}

export function catalogNotFound(resource: string): never {
  throw new NotFoundException({
    statusCode: 404,
    code: 'NOT_FOUND',
    message: `Không tìm thấy ${resource}`,
  });
}

// Catch the database constraint itself so simultaneous requests cannot bypass uniqueness.
export function handleCatalogWriteError(
  error: unknown,
  resource: string,
): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      throw new ConflictException({
        statusCode: 409,
        code: 'CODE_EXISTS',
        message: `Mã ${resource} đã tồn tại`,
      });
    }
    if (error.code === 'P2025') catalogNotFound(resource);
    if (error.code === 'P2003') {
      throw new ConflictException({
        statusCode: 409,
        code: 'RECORD_IN_USE',
        message: `${resource} đang được tham chiếu`,
      });
    }
  }
  throw error;
}
