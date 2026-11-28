import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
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
import { MaterialCatalogModule } from './modules/material-catalog/material-catalog.module';
import { SupplierModule } from './modules/supplier/supplier.module';
import { WarehouseModule } from './modules/warehouse/warehouse.module';
import { ProjectSiteModule } from './modules/project-site/project-site.module';
import { InventoryJournalModule } from './modules/inventory-journal/inventory-journal.module';
import { StockCardModule } from './modules/stock-card/stock-card.module';
import { StockReportModule } from './modules/stock-report/stock-report.module';
import { PrismaService } from './common/prisma.service';
import { AiAssistantModule } from './modules/ai-assistant/ai-assistant.module';
import {
  parseInventoryReadPolicy,
  PrismaInventoryQuerySource,
} from './modules/inventory-journal/prisma-inventory-query.source';
import { InventoryCoreModule } from './modules/inventory-core/inventory-core.module';
import { InboundVoucherModule } from './modules/inbound-voucher/inbound-voucher.module';
import { AuditLogModule } from './modules/audit-log/audit-log.module';
import { SupplierOrderModule } from './modules/supplier-order/supplier-order.module';
import { SupplierPortalModule } from './modules/supplier-portal/supplier-portal.module';
import { OutboundVoucherModule } from './modules/outbound-voucher/outbound-voucher.module';
import { InternalNotificationModule } from './modules/internal-notification/internal-notification.module';
import { OutboundCatalogAdapter } from './modules/outbound-voucher/prisma-catalog.adapter';
import { OutboundApprovalPolicy } from './modules/outbound-voucher/outbound-approval.policy';
import { StocktakeModule } from './modules/stocktake/stocktake.module';
import { StocktakeCatalogAdapter } from './modules/stocktake/prisma-catalog.adapter';
import { SecurityAlertModule } from './modules/security-alert/security-alert.module';
import { AiReportModule } from './modules/ai-report/ai-report.module';
import { RecoveryModule } from './modules/recovery/recovery.module';
import { CostingModule } from './modules/costing/costing.module';

const inventoryQueryModule = InventoryJournalModule.registerAsync({
  imports: [PrismaModule],
  inject: [PrismaService],
  useFactory: (prisma: PrismaService) =>
    new PrismaInventoryQuerySource(
      prisma,
      parseInventoryReadPolicy(process.env.INVENTORY_QUERY_POLICY),
    ),
});

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration], validate: validateEnvironment }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          // Mo full bang thong API (BA 25/11/2026): default 2000 req/phut.
          // SPA Dashboard + poll 10s/tab + fetchAllPages (~50 req) de vuot 100 req/phut -> 429 hang loat.
          // Login van siet rieng bang login-ip/login-user o duoi + Nginx wms_login.
          { name: 'default', limit: 2000, ttl: 60 * 1000 },
          // 2.1: Chan quet tu mot IP (LOGIN_MAX_ATTEMPTS / LOGIN_WINDOW_MINUTES).
          {
            name: 'login-ip',
            limit: config.get<number>('loginMaxAttempts') ?? 5,
            ttl: (config.get<number>('loginWindowMinutes') ?? 15) * 60 * 1000,
          },
          // 2.1: Chan do mot tai khoan tu nhieu IP, gop theo IP+username.
          {
            name: 'login-user',
            limit: config.get<number>('loginUserMaxAttempts') ?? 20,
            ttl: (config.get<number>('loginUserWindowMinutes') ?? 15) * 60 * 1000,
          },
        ],
        errorMessage: 'Thử quá nhiều lần. Vui lòng đợi rồi thử lại.',
      }),
    }),
    PrismaModule,
    AuthModule,
    UserRoleModule,
    MaterialCatalogModule,
    SupplierModule,
    WarehouseModule,
    ProjectSiteModule,
    inventoryQueryModule,
    StockCardModule.register(inventoryQueryModule),
    StockReportModule.register(inventoryQueryModule),
    InventoryCoreModule,
    AiAssistantModule,
    InboundVoucherModule,
    AuditLogModule,
    InternalNotificationModule,
    SupplierOrderModule,
    SupplierPortalModule,
    OutboundVoucherModule.registerAsync({
      imports: [InternalNotificationModule],
      providers: [OutboundCatalogAdapter, OutboundApprovalPolicy],
      inject: [OutboundCatalogAdapter, OutboundApprovalPolicy],
      useFactory: (catalog: OutboundCatalogAdapter, policy: OutboundApprovalPolicy) => ({
        catalog,
        policy,
      }),
    }),
    StocktakeModule.registerAsync({
      providers: [StocktakeCatalogAdapter],
      inject: [StocktakeCatalogAdapter],
      useFactory: (catalog: StocktakeCatalogAdapter) => ({ catalog }),
    }),
    SecurityAlertModule,
    AiReportModule,
    RecoveryModule,
    CostingModule,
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
