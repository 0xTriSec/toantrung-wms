import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import configuration, { validateEnvironment } from './config/configuration';
import { AuthThrottlerGuard } from './common/auth-throttler.guard';
import { PrismaModule } from './common/prisma.module';
import { JwtStrategy } from './common/jwt.strategy';
import { JwtAuthGuard } from './common/jwt-auth.guard';
import { PermissionsGuard } from './common/permissions.guard';
import { MustChangePasswordGuard } from './common/must-change-password.guard';
import { AuthModule } from './modules/auth/auth.module';
import { UserRoleModule } from './modules/user-role/user-role.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['../.env', '.env'],
      load: [configuration],
      validate: validateEnvironment,
    }),
    ThrottlerModule.forRootAsync({
      useFactory: () => ({
        throttlers: [{ name: 'default', limit: 100, ttl: 60 * 1000 }],
        errorMessage: 'Thử quá nhiều lần. Vui lòng đợi rồi thử lại.',
      }),
    }),
    PrismaModule,
    AuthModule,
    UserRoleModule,
  ],
  providers: [
    JwtStrategy,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: MustChangePasswordGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: AuthThrottlerGuard },
  ],
})
export class AppModule {}
