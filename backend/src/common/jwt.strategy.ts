import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from './prisma.service';
import { getJwtSecret } from '../config/configuration';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(config),
      // Ghim thuật toán, chống downgrade sang none
      algorithms: ['HS256'],
      issuer: config.get<string>('jwtIssuer') ?? 'toantrung-wms-auth',
      audience: config.get<string>('jwtAudience') ?? 'toantrung-wms-fe',
    });
  }

  async validate(payload: { sub: string; role: string; partnerId?: string | null }) {
    const account = await this.prisma.account.findUnique({
      where: { id: payload.sub },
      include: { role: { include: { permissions: { include: { permission: true } } } } },
    });
    if (!account || account.status !== 'ACTIVE') {
      return null;
    }
    // Đọc quyền trực tiếp từ DB mỗi lần để đổi vai trò có hiệu lực ngay,
    // không dùng cache (tránh trễ 60 giây khi đổi vai trò hoặc ma trận quyền).
    const permissions = account.role.permissions.map((rp) => rp.permission.code);
    return {
      id: account.id,
      username: account.username,
      fullName: account.fullName,
      role: account.role.code,
      partnerId: account.partnerId,
      permissions,
      mustChangePassword: account.mustChangePassword,
    };
  }

  clearCache() {
    // Giữ lại để tương thích: trước đây có cache theo roleId, nay đã đọc trực tiếp từ DB.
  }
}
