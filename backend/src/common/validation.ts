import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validateSync } from 'class-validator';
import { Prisma } from '@prisma/client';
import type { AuthUser } from './current-user.decorator';

export function fail(code: string, message: string): never {
  throw new ConflictException({ statusCode: 409, code, message });
}

/**
 * Lỗi 400 dạng `{ statusCode, code, message }` — dùng chung để mọi nơi trả
 * lỗi nghiệp vụ có MÃ LỖI ổn định (vd `QUANTITY_MUST_BE_INTEGER`) theo cùng
 * một định dạng, FE map được sang thông điệp tiếng Việt.
 */
export function badRequest(code: string, message: string): BadRequestException {
  return new BadRequestException({ statusCode: 400, code, message });
}
export function missing(code: string): never {
  throw new NotFoundException({
    statusCode: 404,
    code,
    message: 'Không tìm thấy chứng từ',
  });
}
export function authorize(actor: AuthUser, permission: string): void {
  if (!actor?.id)
    throw new UnauthorizedException({
      statusCode: 401,
      code: 'AUTH_REQUIRED',
      message: 'Chưa đăng nhập',
    });
  if (actor.mustChangePassword || !actor.permissions?.includes(permission))
    denied();
}
export function denied(): never {
  throw new ForbiddenException({
    statusCode: 403,
    code: 'PERMISSION_DENIED',
    message: 'Không có quyền truy cập',
  });
}
export function validated<T extends object>(
  type: ClassConstructor<T>,
  input: unknown,
): T {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid();
  const dto = plainToInstance(type, input);
  if (validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }).length)
    invalid();
  return dto;
}
export function invalid(): never {
  throw new BadRequestException({
    statusCode: 400,
    code: 'INVALID_INPUT',
    message: 'Dữ liệu không hợp lệ',
  });
}
// Số lượng tồn: Decimal(18,3) — tối đa 15 số nguyên + 3 số lẻ, > 0, không qua Number.
export function quantity(value: string, allowZero = false): Prisma.Decimal {
  if (
    typeof value !== 'string' ||
    !/^(?:0|[1-9]\d{0,14})(?:\.\d{1,3})?$/.test(value)
  )
    invalid();
  const result = new Prisma.Decimal(value);
  if (allowZero ? result.lessThan(0) : result.lessThanOrEqualTo(0)) invalid();
  return result;
}
export async function write<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002')
        fail('DOCUMENT_EXISTS', 'Số chứng từ đã tồn tại');
      if (['P2034', 'P2028'].includes(error.code))
        fail('TRANSACTION_CONFLICT', 'Giao dịch xung đột, vui lòng thử lại');
      if (['P2003', 'P2025'].includes(error.code))
        fail('REFERENCE_CHANGED', 'Dữ liệu liên quan đã thay đổi');
    }
    throw error;
  }
}
