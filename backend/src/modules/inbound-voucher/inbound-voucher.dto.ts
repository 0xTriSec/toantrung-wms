import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsISO8601, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';

export class InboundLineDto {
  @ApiProperty({ example: 'material-demo' })
  @IsString() @Matches(/\S/) @MaxLength(128)
  materialId!: string;

  @ApiPropertyOptional({ example: 'lot-demo' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @Matches(/\S/) @MaxLength(128)
  lotId?: string;

  @ApiPropertyOptional({ example: 'Colorlight A2K', description: 'Tên vật tư hiển thị (server tự điền, client không cần gửi)' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @MaxLength(200)
  materialName?: string;

  @ApiPropertyOptional({ example: 'Cái', description: 'Đơn vị tính hiển thị (server tự điền)' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @MaxLength(50)
  unit?: string;

  @ApiPropertyOptional({ example: 'LO-KCTY-261117', description: 'Mã lô hiển thị (server tự điền từ batch_code)' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @Matches(/\S/) @MaxLength(100)
  lotCode?: string;

  @ApiProperty({ example: '100', description: 'Positive decimal string; 15 integer and 3 fractional digits maximum (Decimal 18,3)' })
  @IsString() @Matches(/^(?=.*[1-9])(?:0|[1-9]\d{0,14})(?:\.\d{1,3})?$/)
  quantity!: string;

  @ApiPropertyOptional({ example: '12500.50', description: 'Đơn giá mua (Decimal 18,2); dùng để tính thành tiền = số lượng x đơn giá' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @Matches(/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/)
  @MaxLength(20)
  unitPrice?: string;
}

export class CreateInboundVoucherDto {
  @ApiPropertyOptional({ example: 'PNK2026000001', description: 'Số chứng từ do người dùng nhập (MH/PNK + số)' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @Matches(/\S/) @MaxLength(50)
  receiptNumber?: string;

  @ApiProperty({ example: 'warehouse-demo', description: 'Kho nhận hàng' })
  @IsString() @Matches(/\S/) @MaxLength(128)
  warehouseId!: string;

  @ApiProperty({ example: '2026-11-02', format: 'date' })
  @IsISO8601({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/)
  receivedDate!: string;

  @ApiProperty({ example: 'supplier-demo' })
  @IsString() @Matches(/\S/) @MaxLength(128)
  supplierId!: string;

  @ApiPropertyOptional({ example: 'project-demo' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @Matches(/\S/) @MaxLength(128)
  projectId?: string;

  @ApiPropertyOptional()
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @MaxLength(2000)
  note?: string;

  @ApiProperty({ type: [InboundLineDto], minItems: 1, maxItems: 200 })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200)
  @ValidateNested({ each: true }) @Type(() => InboundLineDto)
  lines!: InboundLineDto[];
}

export class UpdateInboundVoucherDto extends CreateInboundVoucherDto {
  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt() @Min(1) @Max(Number.MAX_SAFE_INTEGER)
  version!: number;
}
export class ConfirmInboundVoucherDto {
  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt() @Min(1) @Max(Number.MAX_SAFE_INTEGER)
  version!: number;
}

/**
 * Chuyển trạng thái vòng đời phiếu nhập (BA 2026-11-22):
 * DRAFT -> ORDERED (NCC nhận đơn) -> DELIVERING (NCC giao hàng / kho kiểm tra)
 * -> CONFIRMED (nhập kho thành công, tự ghi tồn).
 * Endpoint này KHÔNG ghi tồn; chuyển sang CONFIRMED dùng POST /:id/confirm.
 */
export class TransitionInboundVoucherDto {
  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt() @Min(1) @Max(Number.MAX_SAFE_INTEGER)
  version!: number;

  @ApiProperty({
    example: 'ORDERED',
    enum: ['DRAFT', 'ORDERED', 'DELIVERING'],
    description:
      'Trạng thái đích. CONFIRMED dùng endpoint /:id/confirm (ghi tồn). DRAFT là đường quay về nháp khi thiếu SL / QC chưa đạt.',
  })
  @IsString() @Matches(/^(DRAFT|ORDERED|DELIVERING)$/)
  status!: 'DRAFT' | 'ORDERED' | 'DELIVERING';

  /**
   * Lý do chuyển trạng thái (H2 — BA 2026-12-06).
   *
   * Vì sao cần: khi kho trả phiếu về nháp vì hàng chưa đủ SL / chất lượng chưa đạt,
   * kế toán đọc nhật ký cần biết LÝ DO, không chỉ biết "đã chuyển trạng thái".
   *
   * Không bắt buộc (để không chặn luồng cũ), nhưng nếu có thì lưu vào
   * `detail.statusChange.reason` của `audit_logs` để UI mở rộng hiển thị.
   */
  @ApiPropertyOptional({
    description: 'Lý do chuyển trạng thái (VD: hàng chưa đủ số lượng, QC chưa đạt)',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
/**
 * Hủy phiếu nhập ở mọi trạng thái (DESIGN DECISION 2026-11-18).
 * DRAFT hủy trực tiếp; CONFIRMED đã ghi sổ chỉ KTT (journal:cancel) được hủy —
 * backend tự đảo tồn bằng bút toán REVERSE_IN rồi chuyển sang CANCELLED.
 */
export class CancelInboundVoucherDto {
  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt() @Min(1) @Max(Number.MAX_SAFE_INTEGER)
  version!: number;

  @ApiProperty({ example: 'Nhập trùng chứng từ của NCC, hủy để nhập lại', minLength: 5, maxLength: 500 })
  @IsString() @Matches(/\S/) @MaxLength(500)
  cancelReason!: string;
}
export class ListInboundVouchersDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @Type(() => Number) @IsInt() @Min(1) @Max(Number.MAX_SAFE_INTEGER)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @Type(() => Number) @IsInt() @Min(1) @Max(100)
  pageSize = 20;
}

export class InboundVoucherResponseDto extends CreateInboundVoucherDto {
  @ApiProperty() id!: string;
  @ApiPropertyOptional() receiptNumber?: string;
  @ApiPropertyOptional({ description: 'Mã kho hiển thị (warehouse_code)' })
  warehouseCode?: string;
  @ApiPropertyOptional({ description: 'Tên kho hiển thị' })
  warehouseName?: string;
  @ApiPropertyOptional({ description: 'Mã NCC hiển thị (supplier code)' })
  supplierCode?: string;
  @ApiPropertyOptional({ description: 'Tên NCC hiển thị' })
  supplierName?: string;
  @ApiProperty({
    enum: ['DRAFT', 'ORDERED', 'DELIVERING', 'CONFIRMED', 'CANCELLED'],
    description:
      'Vòng đời phiếu nhập: DRAFT (nháp) -> ORDERED (NCC nhận đơn) -> ' +
      'DELIVERING (NCC giao hàng / kho kiểm tra) -> CONFIRMED (nhập kho thành công) | CANCELLED',
  })
  status!: 'DRAFT' | 'ORDERED' | 'DELIVERING' | 'CONFIRMED' | 'CANCELLED';
  @ApiProperty() version!: number;
  @ApiProperty() createdBy!: string;
  @ApiPropertyOptional({ description: 'Tên tài khoản lập phiếu (fullName/username)' })
  createdByName?: string;
  @ApiPropertyOptional({ format: 'date-time', description: 'Ngày giờ lập phiếu (createdAt)' })
  createdAt?: string;
  @ApiPropertyOptional() confirmedBy?: string;
  @ApiPropertyOptional({ description: 'Tên người xác nhận (fullName/username)' })
  confirmedByName?: string;
  @ApiPropertyOptional({ format: 'date-time' }) confirmedAt?: string;
  @ApiPropertyOptional() cancelReason?: string;
}
export class InboundVoucherListResponseDto {
  @ApiProperty({ type: [InboundVoucherResponseDto] }) items!: InboundVoucherResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
