import { Controller, Get } from '@nestjs/common';
import { RequirePermissions } from '../src/common/require-permissions.decorator';

// Controller chỉ dùng cho kiểm thử GĐ3: mỗi endpoint yêu cầu đúng một quyền.
// Không đưa vào AppModule sản phẩm, chỉ gắn thêm trong test E2E ma trận 5x21.
@Controller('test-matrix')
export class MatrixTestController {
  @Get('catalog-view')
  @RequirePermissions('catalog:view')
  catalogView() { return { ok: true }; }

  @Get('catalog-manage')
  @RequirePermissions('catalog:manage')
  catalogManage() { return { ok: true }; }

  @Get('inbound-manage')
  @RequirePermissions('inbound:manage')
  inboundManage() { return { ok: true }; }

  @Get('outbound-view')
  @RequirePermissions('outbound:view')
  outboundView() { return { ok: true }; }

  @Get('outbound-create')
  @RequirePermissions('outbound:create')
  outboundCreate() { return { ok: true }; }

  @Get('outbound-confirm')
  @RequirePermissions('outbound:confirm')
  outboundConfirm() { return { ok: true }; }

  @Get('outbound-approve')
  @RequirePermissions('outbound:approve')
  outboundApprove() { return { ok: true }; }

  @Get('outbound-reject')
  @RequirePermissions('outbound:reject')
  outboundReject() { return { ok: true }; }

  @Get('journal-view')
  @RequirePermissions('journal:view')
  journalView() { return { ok: true }; }

  @Get('journal-update')
  @RequirePermissions('journal:update')
  journalUpdate() { return { ok: true }; }

  @Get('journal-cancel')
  @RequirePermissions('journal:cancel')
  journalCancel() { return { ok: true }; }

  @Get('history-view')
  @RequirePermissions('history:view')
  historyView() { return { ok: true }; }

  @Get('stock-view')
  @RequirePermissions('stock:view')
  stockView() { return { ok: true }; }

  @Get('stocktake-manage')
  @RequirePermissions('stocktake:manage')
  stocktakeManage() { return { ok: true }; }

  @Get('stocktake-approve')
  @RequirePermissions('stocktake:approve')
  stocktakeApprove() { return { ok: true }; }

  @Get('recovery-manage')
  @RequirePermissions('recovery:manage')
  recoveryManage() { return { ok: true }; }

  @Get('ccdc-manage')
  @RequirePermissions('ccdc:manage')
  ccdcManage() { return { ok: true }; }

  @Get('costing-adjust')
  @RequirePermissions('costing:adjust')
  costingAdjust() { return { ok: true }; }

  @Get('supplier-order-view-own')
  @RequirePermissions('supplier-order:view-own')
  supplierOrderViewOwn() { return { ok: true }; }

  @Get('report-export')
  @RequirePermissions('report:export')
  reportExport() { return { ok: true }; }

  @Get('user-manage')
  @RequirePermissions('user:manage')
  userManage() { return { ok: true }; }

  @Get('ai-use')
  @RequirePermissions('ai:use')
  aiUse() { return { ok: true }; }
}
