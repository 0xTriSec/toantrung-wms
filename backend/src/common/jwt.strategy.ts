import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from './prisma.service';
import { getJwtSecret } from '../config/configuration';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  private permCache = new Map<string, { permissions: string[]; at: number }>();
  private readonly CACHE_TTL_MS = 60 * 1000;

  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(config),
      algorithms: ['HS256'],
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
    // MUST_CHANGE check handled by interceptor/guard at controller level; expose flag
    let permissions: string[] | undefined;
    const cached = this.permCache.get(account.roleId);
    if (cached && Date.now() - cached.at < this.CACHE_TTL_MS) {
      permissions = cached.permissions;
    } else {
      permissions = account.role.permissions.map((rp) => rp.permission.code);
      this.permCache.set(account.roleId, { permissions, at: Date.now() });
    }
    return {
      id: account.id,
      username: account.username,
      role: account.role.code,
      partnerId: account.partnerId,
      permissions,
      mustChangePassword: account.mustChangePassword,
    };
  }

  clearCache(roleId?: string) {
    if (roleId) this.permCache.delete(roleId);
    else this.permCache.clear();
  }
}
