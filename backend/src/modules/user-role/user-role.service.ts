import { Injectable, ConflictException, ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsString, MinLength, MaxLength, Matches, IsOptional, IsIn } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../common/prisma.service';
import { describeIp } from '../../common/ip.util';
import { hashPassword, verifyPassword } from '../../common/password.util';

export const ROLE_CODES = ['WAREHOUSE_ACCOUNTANT', 'GENERAL_ACCOUNTANT', 'DIRECTOR', 'SALES', 'SUPPLIER'] as const;

/**
 * Tài khoản quản trị gốc (root) — chống leo thang đặc quyền qua admin khác.
 * - Không ai (kể cả GENERAL_ACCOUNTANT khác) được đổi vai trò / sửa / khóa / ngừng sử dụng.
 * - Chỉ chính tài khoản này được sửa họ tên của mình; mọi thay đổi role/status đều bị chặn 403.
 * - approveReset cũng bị chặn để không chiếm quyền bằng mật khẩu tạm.
 * - unlock/enable vẫn cho phép để có đường phục hồi nếu lỡ bị khóa trước khi có fix.
 */
export const PROTECTED_ADMIN_USERNAMES = ['ketoantonghop01'] as const;

export function isProtectedAdminUsername(username?: string | null): boolean {
  return (username ?? '').trim().toLowerCase() === PROTECTED_ADMIN_USERNAMES[0];
}

/** Kết quả phân tích User-Agent thuần (không thêm dependency mới). */
export function parseUserAgent(raw?: string | null): {
  browser: string | null;
  browserVersion: string | null;
  os: string | null;
} {
  if (!raw || typeof raw !== 'string' || !raw.trim()) {
    return { browser: null, browserVersion: null, os: null };
  }
  const ua = raw.trim().slice(0, 500);

  // OS: thứ tự quan trọng (Android chứa Linux, iOS chứa Mac).
  let os: string | null = null;
  const windows = ua.match(/Windows NT ([\d.]+)/i);
  if (/Android/i.test(ua)) {
    const v = ua.match(/Android\s+([\d.]+)/i)?.[1];
    os = v ? `Android ${v}` : 'Android';
  } else if (/iPhone|iPad|iPod/i.test(ua)) {
    const v = ua.match(/OS\s+([\d_]+)/)?.[1]?.replace(/_/g, '.');
    os = v ? `iOS ${v}` : 'iOS';
  } else if (/Mac OS X/i.test(ua)) {
    const v = ua.match(/Mac OS X\s+([\d_]+)/)?.[1]?.replace(/_/g, '.');
    os = v ? `macOS ${v}` : 'macOS';
  } else if (windows) {
    const map: Record<string, string> = {
      '10.0': 'Windows 10/11',
      '6.3': 'Windows 8.1',
      '6.2': 'Windows 8',
      '6.1': 'Windows 7',
    };
    os = map[windows[1]] ?? `Windows NT ${windows[1]}`;
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
  }

  // Browser: Edge chứa Chrome/Safari nên kiểm tra trước.
  let browser: string | null = null;
  let browserVersion: string | null = null;
  const edge = ua.match(/Edg(?:e|A|iOS)?\/([\d.]+)/i);
  const chrome = ua.match(/(?:Chrome|CriOS)\/([\d.]+)/i);
  const firefox = ua.match(/(?:Firefox|FxiOS)\/([\d.]+)/i);
  const safariVer = ua.match(/Version\/([\d.]+).*Safari\//i);
  if (edge) {
    browser = 'Edge';
    browserVersion = edge[1].split('.')[0];
  } else if (firefox) {
    browser = 'Firefox';
    browserVersion = firefox[1].split('.')[0];
  } else if (chrome) {
    browser = 'Chrome';
    browserVersion = chrome[1].split('.')[0];
  } else if (safariVer) {
    browser = 'Safari';
    browserVersion = safariVer[1].split('.')[0];
  } else if (/Safari\//i.test(ua)) {
    browser = 'Safari';
  } else if (/MSIE|Trident\//i.test(ua)) {
    browser = 'IE';
  }
  return { browser, browserVersion, os };
}

export class CreateAccountDto {
  @ApiProperty({ example: 'ncc-abc01' })
  @IsString() @MinLength(4) @MaxLength(50) @Matches(/^[a-z0-9._-]+$/)
  username!: string;

  @ApiProperty({ example: 'Cong ty ABC' })
  @IsString() @MinLength(1) @MaxLength(100)
  fullName!: string;

  @ApiProperty({ example: 'SUPPLIER', enum: ROLE_CODES as unknown as string[] })
  @IsString() @IsIn(ROLE_CODES as unknown as string[])
  roleCode!: string;

  @ApiPropertyOptional({ example: 'KH0012' })
  @IsOptional() @IsString() @MaxLength(50)
  partnerId?: string;

  @ApiProperty({ example: 'MatKhauManh123' })
  @IsString() @MinLength(10) @MaxLength(128)
  initialPassword!: string;
}

export class UpdateAccountDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(1) @MaxLength(100)
  fullName?: string;

  @ApiPropertyOptional({ enum: ROLE_CODES as unknown as string[] }) @IsOptional() @IsString() @IsIn(ROLE_CODES as unknown as string[])
  roleCode?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(50)
  partnerId?: string | null;

  @ApiPropertyOptional({ description: 'Bắt buộc khi đổi roleCode, tối thiểu 5 ký tự' })
  @IsOptional() @IsString() @MinLength(5) @MaxLength(500)
  reason?: string;

  @ApiPropertyOptional({ description: 'Mật khẩu của người thao tác, bắt buộc khi vai trò cũ/mới thuộc nhóm nhạy cảm' })
  @IsOptional() @IsString() @MinLength(1) @MaxLength(128)
  currentPassword?: string;
}

export class StatusActionDto {
  @ApiPropertyOptional({ description: 'Bắt buộc khi disable, tối thiểu 5 ký tự' })
  @IsOptional() @IsString() @MinLength(5) @MaxLength(500)
  reason?: string;

  @ApiPropertyOptional({ description: 'Mật khẩu của người thao tác, bắt buộc khi tài khoản thuộc nhóm nhạy cảm' })
  @IsOptional() @IsString() @MinLength(1) @MaxLength(128)
  currentPassword?: string;
}

export class RejectDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}

export const ACCOUNT_STATUSES = ['ACTIVE', 'LOCKED', 'DISABLED'] as const;

function tempPassword(): string {
  // Mật khẩu tạm >= 16 ký tự: tiền tố Tmp- + 12 ký tự base64url (72 bit entropy)
  return 'Tmp-' + randomBytes(9).toString('base64url');
}

@Injectable()
export class UserRoleService {
  constructor(
    private prisma: PrismaService,
    private config?: ConfigService,
  ) {}

  private async record(type: string, accountId?: string | null, detail?: any) {
    try {
      await this.prisma.authEvent.create({ data: { type, accountId: accountId ?? null, detail: detail ?? undefined } });
    } catch { /* bỏ qua */ }
  }

  private stepUpAttempts = new Map<string, { count: number; resetAt: number }>();

  private get sensitiveRoles(): string[] {
    return (
      this.config?.get<string[]>('sensitiveRoles') ?? ['GENERAL_ACCOUNTANT', 'DIRECTOR']
    );
  }

  private isSensitiveRole(roleCode: string): boolean {
    return this.sensitiveRoles.includes(roleCode);
  }

  private async checkStepUp(actorId: string, currentPassword?: string) {
    const maxAttempts = this.config?.get<number>('stepUpMaxAttempts') ?? 5;
    const windowMs = 15 * 60 * 1000;
    const now = Date.now();
    const entry = this.stepUpAttempts.get(actorId);
    if (entry && now > entry.resetAt) this.stepUpAttempts.delete(actorId);
    const cur = this.stepUpAttempts.get(actorId);
    if (cur && cur.count >= maxAttempts && now <= cur.resetAt) {
      throw new ForbiddenException({
        statusCode: 429,
        code: 'TOO_MANY_ATTEMPTS',
        message: 'Nhập sai mật khẩu xác nhận quá nhiều lần. Vui lòng đợi rồi thử lại',
      });
    }
    const actor = await this.prisma.account.findUnique({ where: { id: actorId } });
    if (!actor || !currentPassword) {
      this.bumpStepUp(actorId, windowMs);
      throw new ForbiddenException({
        statusCode: 403,
        code: 'STEP_UP_FAILED',
        message: 'Mật khẩu xác nhận của người thao tác không đúng',
      });
    }
    const ok = await verifyPassword(actor.passwordHash, currentPassword);
    if (!ok) {
      this.bumpStepUp(actorId, windowMs);
      await this.record('STEP_UP_FAILED', actorId, { targetHint: 'sensitive-action' });
      throw new ForbiddenException({
        statusCode: 403,
        code: 'STEP_UP_FAILED',
        message: 'Mật khẩu xác nhận của người thao tác không đúng',
      });
    }
    this.stepUpAttempts.delete(actorId);
  }

  private bumpStepUp(actorId: string, windowMs: number) {
    const now = Date.now();
    const cur = this.stepUpAttempts.get(actorId);
    if (!cur || now > cur.resetAt) {
      this.stepUpAttempts.set(actorId, { count: 1, resetAt: now + windowMs });
    } else {
      cur.count += 1;
    }
  }

  private async ensureNotLastGeneralAccountant(excludeId?: string) {
    const count = await this.prisma.account.count({
      where: {
        role: { code: 'GENERAL_ACCOUNTANT' },
        status: 'ACTIVE',
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
    if (count <= 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'LAST_GENERAL_ACCOUNTANT',
        message: 'Thao tác làm hệ thống không còn Kế toán tổng hợp đang hoạt động',
      });
    }
  }

  async listUsers(query: { role?: string; status?: string; q?: string; page?: number; pageSize?: number }) {
    const page = Math.max(1, Number(query.page ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? 20)));
    const where: any = {};
    if (query.role) {
      const role = await this.prisma.role.findUnique({ where: { code: query.role } });
      if (role) where.roleId = role.id;
    }
    if (query.status) {
      if (!ACCOUNT_STATUSES.includes(query.status as (typeof ACCOUNT_STATUSES)[number])) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Trạng thái lọc không hợp lệ (ACTIVE | LOCKED | DISABLED)',
        });
      }
      where.status = query.status;
    }
    if (query.q) {
      where.OR = [
        { username: { contains: query.q.toLowerCase() } },
        { fullName: { contains: query.q, mode: 'insensitive' } },
      ];
    }
    const [total, items] = await Promise.all([
      this.prisma.account.count({ where }),
      this.prisma.account.findMany({
        where,
        include: { role: true },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return {
      total,
      page,
      pageSize,
      items: items.map((a) => ({
        id: a.id, username: a.username, fullName: a.fullName,
        role: a.role.code, partnerId: a.partnerId, status: a.status,
        mustChangePassword: a.mustChangePassword, lastLoginAt: a.lastLoginAt, createdAt: a.createdAt,
      })),
    };
  }

  async getUser(id: string) {
    const a = await this.prisma.account.findUnique({ where: { id }, include: { role: true } });
    if (!a) throw new NotFoundException({ statusCode: 404, code: 'NOT_FOUND', message: 'Không tìm thấy tài khoản' });
    return { id: a.id, username: a.username, fullName: a.fullName, role: a.role.code, partnerId: a.partnerId, status: a.status, mustChangePassword: a.mustChangePassword };
  }

  /**
   * Lịch sử đăng nhập (GĐ Lịch sử đăng nhập).
   * - Nguồn: bảng auth_events sẵn có (type LOGIN_SUCCESS / LOGIN_FAILED).
   * - Không ghi mật khẩu/JWT/refresh token: auth_events chỉ có ip/userAgent/username.
   * - IP lấy từ req.ip ở tầng controller (Express đã cấu hình trust proxy đúng
   *   số tầng ở main.ts nên không tin mù quáng X-Forwarded-For do client gửi).
   * - Chỉ Kế toán tổng hợp được gọi: route phủ bởi @RequirePermissions('user:manage').
   */
  async listLoginHistory(query: {
    q?: string;
    status?: string;
    from?: string;
    to?: string;
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(1, Number(query.page ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? 20)));
    const status = String(query.status ?? '').trim().toUpperCase();
    if (status && status !== 'SUCCESS' && status !== 'FAILED') {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Trạng thái lọc không hợp lệ (SUCCESS | FAILED)',
      });
    }
    const where: any = {
      type: status === 'SUCCESS' ? 'LOGIN_SUCCESS' : status === 'FAILED' ? 'LOGIN_FAILED' : { in: ['LOGIN_SUCCESS', 'LOGIN_FAILED'] },
    };
    const keyword = String(query.q ?? '').trim().toLowerCase();
    if (keyword) {
      where.OR = [
        { usernameAttempted: { contains: keyword } },
        { account: { username: { contains: keyword } } },
        { account: { fullName: { contains: keyword, mode: 'insensitive' } } },
      ];
    }
    const fromTime = query.from ? new Date(String(query.from)) : null;
    const toTime = query.to ? new Date(String(query.to)) : null;
    if ((query.from && (!fromTime || Number.isNaN(fromTime.getTime()))) || (query.to && (!toTime || Number.isNaN(toTime.getTime())))) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Khoảng thời gian lọc không hợp lệ',
      });
    }
    if (fromTime || toTime) {
      where.createdAt = {
        ...(fromTime ? { gte: fromTime } : {}),
        ...(toTime ? { lte: toTime } : {}),
      };
    }
    const [total, rows] = await Promise.all([
      this.prisma.authEvent.count({ where }),
      this.prisma.authEvent.findMany({
        where,
        include: { account: { select: { username: true, fullName: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return {
      total,
      page,
      pageSize,
      items: rows.map((r: any) => {
        const parsed = parseUserAgent(r.userAgent);
        const username = r.usernameAttempted ?? r.account?.username ?? null;
        return {
          id: r.id,
          username,
          fullName: r.account?.fullName ?? null,
          createdAt: r.createdAt,
          ...describeIp(r.ip),
          browser: parsed.browser,
          browserVersion: parsed.browserVersion,
          os: parsed.os,
          status: r.type === 'LOGIN_SUCCESS' ? 'SUCCESS' : 'FAILED',
          failReason: r.type === 'LOGIN_SUCCESS' ? null : (r.detail as any)?.reason ?? null,
        };
      }),
    };
  }

  private checkPartnerRule(roleCode: string, partnerId?: string | null) {
    if (roleCode === 'SUPPLIER' && !partnerId) {
      throw new BadRequestException({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Vai trò Nhà cung cấp bắt buộc có partnerId' });
    }
    if (roleCode !== 'SUPPLIER' && partnerId) {
      throw new BadRequestException({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Chỉ vai trò Nhà cung cấp mới có partnerId' });
    }
  }

  async createUser(dto: CreateAccountDto, createdById?: string) {
    const username = dto.username.trim().toLowerCase();
    this.checkPartnerRule(dto.roleCode, dto.partnerId);
    const exists = await this.prisma.account.findUnique({ where: { username } });
    if (exists) throw new ConflictException({ statusCode: 409, code: 'USERNAME_EXISTS', message: 'Tên đăng nhập đã tồn tại' });
    if (dto.roleCode === 'SUPPLIER' && dto.partnerId) {
      const p = await this.prisma.account.findUnique({ where: { partnerId: dto.partnerId } });
      if (p) throw new ConflictException({ statusCode: 409, code: 'PARTNER_ALREADY_HAS_ACCOUNT', message: 'Đối tượng nhập này đã có tài khoản' });
    }
    const role = await this.prisma.role.findUnique({ where: { code: dto.roleCode } });
    if (!role) throw new BadRequestException({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Vai trò không hợp lệ' });
    const a = await this.prisma.account.create({
      data: {
        username,
        passwordHash: await hashPassword(dto.initialPassword),
        fullName: dto.fullName.trim(),
        roleId: role.id,
        partnerId: dto.roleCode === 'SUPPLIER' ? dto.partnerId! : null,
        mustChangePassword: true,
        createdById: createdById ?? null,
      },
      include: { role: true },
    });
    await this.record('ACCOUNT_CREATED', a.id, { username: a.username, role: a.role.code });
    return { id: a.id, username: a.username, fullName: a.fullName, role: a.role.code, partnerId: a.partnerId, status: a.status, mustChangePassword: a.mustChangePassword };
  }

  async updateUser(id: string, dto: UpdateAccountDto, actorId?: string) {
    const a = await this.prisma.account.findUnique({ where: { id }, include: { role: true } });
    if (!a) throw new NotFoundException({ statusCode: 404, code: 'NOT_FOUND', message: 'Không tìm thấy tài khoản' });
    // Bảo vệ root: chỉ chính ketoantonghop01 được chạm vào tài khoản này (kể cả sửa họ tên).
    // Mọi admin khác (kể cả ketoantonghop02) gọi vào đều 403 PROTECTED_ADMIN — chống leo thang.
    if (isProtectedAdminUsername(a.username)) {
      if (!actorId || id !== actorId) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'PROTECTED_ADMIN',
          message: 'Tài khoản ketoantonghop01 là quản trị gốc, chỉ chính tài khoản này được tự đổi tên. Người khác không được sửa',
        });
      }
      const wantRoleChange = !!dto.roleCode && dto.roleCode !== a.role.code;
      if (wantRoleChange) {
        // Giữ nguyên contract API cũ: tự đổi vai trò chính mình luôn trả
        // CANNOT_CHANGE_OWN_ROLE (kể cả với root). Vẫn 403 và vẫn chặn,
        // chỉ ưu tiên mã lỗi cũ để không vỡ E2E/CI hiện tại.
        throw new ForbiddenException({
          statusCode: 403,
          code: 'CANNOT_CHANGE_OWN_ROLE',
          message: 'Không được tự đổi vai trò chính mình',
        });
      }
      if (dto.partnerId !== undefined && dto.partnerId !== a.partnerId) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'PROTECTED_ADMIN',
          message: 'Tài khoản ketoantonghop01 là quản trị gốc, không được đổi partnerId',
        });
      }
    }
    const nextRole = dto.roleCode ?? a.role.code;
    const nextPartner = dto.partnerId !== undefined ? dto.partnerId : a.partnerId;
    const roleChanged = !!dto.roleCode && dto.roleCode !== a.role.code;

    // Không đổi giữa SUPPLIER và vai trò nội bộ, không đổi partnerId (409 ROLE_CHANGE_NOT_ALLOWED).
    const wasSupplier = a.role.code === 'SUPPLIER';
    const willBeSupplier = nextRole === 'SUPPLIER';
    if (wasSupplier !== willBeSupplier) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ROLE_CHANGE_NOT_ALLOWED',
        message: 'Không đổi giữa Nhà cung cấp và vai trò nội bộ. Hãy ngừng sử dụng tài khoản cũ và tạo tài khoản mới',
      });
    }
    if (wasSupplier && willBeSupplier && dto.partnerId !== undefined && dto.partnerId !== a.partnerId) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ROLE_CHANGE_NOT_ALLOWED',
        message: 'Không đổi partnerId. Hãy ngừng sử dụng tài khoản cũ và tạo tài khoản mới',
      });
    }
    this.checkPartnerRule(nextRole, nextPartner);
    if (nextRole === 'SUPPLIER' && nextPartner && nextPartner !== a.partnerId) {
      const p = await this.prisma.account.findUnique({ where: { partnerId: nextPartner } });
      if (p) throw new ConflictException({ statusCode: 409, code: 'PARTNER_ALREADY_HAS_ACCOUNT', message: 'Đối tượng nhập này đã có tài khoản' });
    }
    if (roleChanged) {
      // Không tự đổi vai trò chính mình.
      if (actorId && id === actorId) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'CANNOT_CHANGE_OWN_ROLE',
          message: 'Không được tự đổi vai trò chính mình',
        });
      }
      const reason = dto.reason?.trim() ?? '';
      if (reason.length < 5) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Đổi vai trò bắt buộc có lý do tối thiểu 5 ký tự',
        });
      }
      // Vai trò nhạy cảm cần xác nhận lại mật khẩu người thao tác.
      if (actorId && (this.isSensitiveRole(a.role.code) || this.isSensitiveRole(nextRole))) {
        await this.checkStepUp(actorId, dto.currentPassword);
      } else if (!actorId && (this.isSensitiveRole(a.role.code) || this.isSensitiveRole(nextRole))) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'STEP_UP_FAILED',
          message: 'Mật khẩu xác nhận của người thao tác không đúng',
        });
      }
      // Không hạ vai trò của Kế toán tổng hợp đang hoạt động cuối cùng.
      if (a.role.code === 'GENERAL_ACCOUNTANT' && nextRole !== 'GENERAL_ACCOUNTANT' && a.status === 'ACTIVE') {
        await this.ensureNotLastGeneralAccountant(id);
      }
    }
    let roleId = a.roleId;
    if (roleChanged) {
      const role = await this.prisma.role.findUnique({ where: { code: dto.roleCode } });
      if (!role) throw new BadRequestException({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Vai trò không hợp lệ' });
      roleId = role.id;
    }
    const updated = await this.prisma.account.update({
      where: { id },
      data: {
        fullName: dto.fullName?.trim() ?? undefined,
        roleId,
        partnerId: nextRole === 'SUPPLIER' ? nextPartner : null,
      },
      include: { role: true },
    });
    if (roleChanged) {
      await this.record('ROLE_CHANGED', id, { from: a.role.code, to: dto.roleCode, reason: dto.reason?.trim(), by: actorId ?? null });
      // Đổi vai trò có hiệu lực ngay: thu hồi mọi phiên
      await this.prisma.session.updateMany({ where: { accountId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    return { id: updated.id, username: updated.username, fullName: updated.fullName, role: updated.role.code, partnerId: updated.partnerId, status: updated.status };
  }

  async lockUser(id: string, selfId: string) {
    if (id === selfId) {
      throw new ForbiddenException({ statusCode: 403, code: 'CANNOT_CHANGE_OWN_ROLE', message: 'Không thể tự khóa chính mình' });
    }
    const a = await this.prisma.account.findUnique({ where: { id }, include: { role: true } });
    if (!a) throw new NotFoundException({ statusCode: 404, code: 'NOT_FOUND', message: 'Không tìm thấy tài khoản' });
    // Bảo vệ root: không ai được khóa ketoantonghop01.
    if (isProtectedAdminUsername(a.username)) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'PROTECTED_ADMIN',
        message: 'Tài khoản ketoantonghop01 là quản trị gốc, không thể khóa để chống leo thang đặc quyền',
      });
    }
    if (a.status !== 'ACTIVE') {
      throw new ConflictException({
        statusCode: 409,
        code: 'INVALID_STATUS_TRANSITION',
        message: 'Chỉ khóa được tài khoản đang ACTIVE',
      });
    }
    if (a.role.code === 'GENERAL_ACCOUNTANT') {
      await this.ensureNotLastGeneralAccountant(id);
    }
    await this.prisma.account.update({ where: { id }, data: { status: 'LOCKED' } });
    await this.prisma.session.updateMany({ where: { accountId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.record('ACCOUNT_LOCKED', id, { by: selfId });
    return { id, status: 'LOCKED' };
  }

  async unlockUser(id: string) {
    const a = await this.prisma.account.findUnique({ where: { id } });
    if (!a) throw new NotFoundException({ statusCode: 404, code: 'NOT_FOUND', message: 'Không tìm thấy tài khoản' });
    if (a.status !== 'LOCKED') {
      throw new ConflictException({
        statusCode: 409,
        code: 'INVALID_STATUS_TRANSITION',
        message: 'Chỉ mở khóa được tài khoản đang LOCKED',
      });
    }
    await this.prisma.account.update({ where: { id }, data: { status: 'ACTIVE' } });
    await this.record('ACCOUNT_UNLOCKED', id);
    return { id, status: 'ACTIVE' };
  }

  async disableUser(id: string, selfId: string, dto?: StatusActionDto) {
    if (id === selfId) {
      throw new ForbiddenException({ statusCode: 403, code: 'CANNOT_CHANGE_OWN_ROLE', message: 'Không thể tự ngừng sử dụng chính mình' });
    }
    const a = await this.prisma.account.findUnique({ where: { id }, include: { role: true } });
    if (!a) throw new NotFoundException({ statusCode: 404, code: 'NOT_FOUND', message: 'Không tìm thấy tài khoản' });
    // Bảo vệ root: không ai được ngừng sử dụng ketoantonghop01.
    if (isProtectedAdminUsername(a.username)) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'PROTECTED_ADMIN',
        message: 'Tài khoản ketoantonghop01 là quản trị gốc, không thể ngừng sử dụng để chống leo thang đặc quyền',
      });
    }
    if (a.status !== 'ACTIVE' && a.status !== 'LOCKED') {
      throw new ConflictException({
        statusCode: 409,
        code: 'INVALID_STATUS_TRANSITION',
        message: 'Chỉ ngừng sử dụng được tài khoản đang ACTIVE hoặc LOCKED',
      });
    }
    const reason = dto?.reason?.trim() ?? '';
    if (reason.length < 5) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Ngừng sử dụng bắt buộc có lý do tối thiểu 5 ký tự',
      });
    }
    if (this.isSensitiveRole(a.role.code)) {
      await this.checkStepUp(selfId, dto?.currentPassword);
    }
    if (a.role.code === 'GENERAL_ACCOUNTANT' && a.status === 'ACTIVE') {
      await this.ensureNotLastGeneralAccountant(id);
    }
    await this.prisma.account.update({ where: { id }, data: { status: 'DISABLED' } });
    await this.prisma.session.updateMany({ where: { accountId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.record('ACCOUNT_DISABLED', id, { by: selfId, reason });
    return { id, status: 'DISABLED' };
  }

  async enableUser(id: string) {
    const a = await this.prisma.account.findUnique({ where: { id } });
    if (!a) throw new NotFoundException({ statusCode: 404, code: 'NOT_FOUND', message: 'Không tìm thấy tài khoản' });
    if (a.status !== 'DISABLED') {
      throw new ConflictException({
        statusCode: 409,
        code: 'INVALID_STATUS_TRANSITION',
        message: 'Chỉ kích hoạt lại được tài khoản đang DISABLED',
      });
    }
    await this.prisma.account.update({ where: { id }, data: { status: 'ACTIVE' } });
    await this.record('ACCOUNT_ENABLED', id);
    return { id, status: 'ACTIVE' };
  }

  async listRoles() {
    const roles = await this.prisma.role.findMany({ include: { permissions: { include: { permission: true } } }, orderBy: { code: 'asc' } });
    return roles.map((r) => ({ code: r.code, name: r.name, permissions: r.permissions.map((rp) => rp.permission.code) }));
  }

  async listPermissions() {
    return this.prisma.permission.findMany({ orderBy: { code: 'asc' } });
  }

  async listResetRequests(status?: string) {
    const where: any = {};
    const st = String(status ?? '').trim().toUpperCase();
    if (st && st !== 'ALL') {
      const allowed = ['PENDING', 'APPROVED', 'REJECTED'];
      if (!allowed.includes(st)) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Trạng thái lọc không hợp lệ (ALL | PENDING | APPROVED | REJECTED)',
        });
      }
      where.status = st;
    }
    const items = await this.prisma.passwordResetRequest.findMany({
      where,
      include: { account: true, decidedBy: { select: { username: true, fullName: true } } },
      orderBy: [{ status: 'asc' }, { requestedAt: 'desc' }],
      take: 100,
    });
    return items.map((r) => ({
      id: r.id,
      username: r.account.username,
      accountId: r.accountId,
      status: r.status,
      requestedAt: r.requestedAt,
      requestIp: r.requestIp,
      // Lịch sử quyết định: để Kế toán tổng hợp tra được lý do từ chối.
      decidedAt: r.decidedAt,
      decidedBy: r.decidedBy?.username ?? null,
      decidedByName: r.decidedBy?.fullName ?? null,
      rejectReason: r.rejectReason ?? null,
    }));
  }

  async approveReset(id: string, decidedById: string) {
    const r = await this.prisma.passwordResetRequest.findUnique({ where: { id }, include: { account: true } });
    if (!r) throw new NotFoundException({ statusCode: 404, code: 'NOT_FOUND', message: 'Không tìm thấy yêu cầu' });
    if (r.status !== 'PENDING') throw new ConflictException({ statusCode: 409, code: 'REQUEST_ALREADY_DECIDED', message: 'Yêu cầu đã được xử lý' });
    // Bảo vệ root: không duyệt cấp lại mật khẩu cho ketoantonghop01 qua admin khác.
    if (isProtectedAdminUsername(r.account?.username)) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'PROTECTED_ADMIN',
        message: 'Tài khoản ketoantonghop01 là quản trị gốc, không thể cấp lại mật khẩu qua người khác',
      });
    }
    const tmp = tempPassword();
    // 2.3: Mật khẩu tạm có hạn dùng (mặc định 24h, đọc từ TEMP_PASSWORD_TTL_HOURS).
    // Chỉ lưu bản băm, không log mật khẩu tạm (record chỉ lưu requestId).
    const ttlHours = this.config?.get<number>('tempPasswordTtlHours') ?? 24;
    const tempExpiresAt = new Date(Date.now() + ttlHours * 3600 * 1000);
    await this.prisma.account.update({ where: { id: r.accountId }, data: { passwordHash: await hashPassword(tmp), mustChangePassword: true, tempPasswordExpiresAt: tempExpiresAt } });
    await this.prisma.passwordResetRequest.update({ where: { id }, data: { status: 'APPROVED', decidedById, decidedAt: new Date() } });
    await this.prisma.session.updateMany({ where: { accountId: r.accountId, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.record('PASSWORD_RESET_APPROVED', r.accountId, { requestId: id });
    return { temporaryPassword: tmp, expiresAt: tempExpiresAt.toISOString(), note: 'Chỉ hiển thị một lần. Người dùng phải đổi mật khẩu khi đăng nhập' };
  }

  async rejectReset(id: string, decidedById: string, reason?: string) {
    const r = await this.prisma.passwordResetRequest.findUnique({ where: { id } });
    if (!r) throw new NotFoundException({ statusCode: 404, code: 'NOT_FOUND', message: 'Không tìm thấy yêu cầu' });
    if (r.status !== 'PENDING') throw new ConflictException({ statusCode: 409, code: 'REQUEST_ALREADY_DECIDED', message: 'Yêu cầu đã được xử lý' });
    await this.prisma.passwordResetRequest.update({ where: { id }, data: { status: 'REJECTED', decidedById, decidedAt: new Date(), rejectReason: reason ?? null } });
    await this.record('PASSWORD_RESET_REJECTED', r.accountId, { requestId: id, reason: reason ?? null });
    return { id, status: 'REJECTED' };
  }
}
