import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaModule } from '../../common/prisma.module';
import { JwtStrategy } from '../../common/jwt.strategy';
import { LoginThrottleService } from '../../common/login-throttle.service';
import { getJwtSecret } from '../../config/configuration';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SessionCleanupService } from './session-cleanup.service';
import { SecurityAlertModule } from '../security-alert/security-alert.module';

@Module({
  imports: [
    PrismaModule,
    SecurityAlertModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: getJwtSecret(config),
        signOptions: {
          expiresIn: config.get<number>('accessTokenTtlSeconds') ?? 900,
          algorithm: 'HS256',
          issuer: config.get<string>('jwtIssuer') ?? 'toantrung-wms-auth',
          audience: config.get<string>('jwtAudience') ?? 'toantrung-wms-fe',
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, SessionCleanupService, JwtStrategy, LoginThrottleService],
  exports: [AuthService, JwtStrategy],
})
export class AuthModule {}
