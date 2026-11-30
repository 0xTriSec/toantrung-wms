import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class ListRecoveryReturnsDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 20;

  @ApiPropertyOptional({ description: 'Lọc theo trạng thái phiếu thu hồi' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  status?: string;

  @ApiPropertyOptional({ description: 'Lọc theo mã kho thu hồi (warehouseCode)' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  warehouseCode?: string;

  @ApiPropertyOptional({ description: 'Tìm theo số phiếu thu hồi' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class RecoveryReturnLineDto {
  @ApiProperty() materialCode!: string;
  @ApiPropertyOptional() materialName?: string;
  @ApiPropertyOptional() unit?: string;
  @ApiPropertyOptional() lotCode?: string;
  @ApiProperty() quantity!: string;
  @ApiPropertyOptional() materialCondition?: string;
  @ApiPropertyOptional() note?: string;
}

export class RecoveryReturnResponseDto {
  @ApiProperty() id!: string;
  @ApiPropertyOptional() returnNumber?: string;
  @ApiProperty() returnDate!: string;
  @ApiProperty() status!: string;
  @ApiPropertyOptional() warehouseCode?: string;
  @ApiPropertyOptional() warehouseName?: string;
  @ApiPropertyOptional() projectCode?: string;
  @ApiPropertyOptional() projectName?: string;
  @ApiPropertyOptional() note?: string;
  /**
   * Thời điểm TẠO phiếu (ISO-8601) — BA 2026-11-29 lần 3.
   *
   * BỔ SUNG, KHÔNG ĐỔI: mọi field cũ giữ nguyên -> client cũ vẫn chạy.
   * Vì sao cần: `returnDate` chỉ là NGÀY nghiệp vụ (nhiều phiếu cùng ngày),
   * còn số phiếu ("TH6789" / "TH12345") KHÔNG theo thứ tự tạo. Bảng kê
   * phiếu nhập kho cần "mới nhất lên đầu" -> phải so theo thời điểm tạo.
   */
  @ApiPropertyOptional({ description: 'Thời điểm tạo phiếu (ISO-8601)' })
  createdAt?: string;
  @ApiProperty({ type: [RecoveryReturnLineDto] }) lines!: RecoveryReturnLineDto[];
}

export class RecoveryReturnPageDto {
  @ApiProperty({ type: [RecoveryReturnResponseDto] })
  items!: RecoveryReturnResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}

export class RecoverySummaryDto {
  @ApiProperty() total!: number;
  @ApiProperty() byStatus!: Array<{ status: string; count: number }>;
  @ApiProperty({ type: [RecoveryReturnResponseDto] }) recent!: RecoveryReturnResponseDto[];
}

/**
 * Dòng vật tư của phiếu thu hồi (BA 2026-11-29).
 *
 * Vật tư thu hồi về từ công trình, KHÔNG từ nhà cung cấp — nên dòng này
 * KHÔNG có `supplierId` (khác hoàn toàn với dòng phiếu nhập kho).
 */
export class CreateRecoveryReturnLineDto {
  @ApiProperty({ example: 'R_Q2HI_DEMO' })
  @IsString() @Matches(/\S/) @MaxLength(128)
  materialCode!: string;

  @ApiPropertyOptional({ example: 'LO-THUHOI-261129' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @Matches(/\S/) @MaxLength(100)
  lotCode?: string;

  @ApiProperty({
    example: '10',
    description:
      'Số lượng thu hồi; Decimal(18,3) — tối đa 15 chữ số nguyên và 3 chữ số lẻ, > 0',
  })
  @IsString() @Matches(/^(?=.*[1-9])(?:0|[1-9]\d{0,14})(?:\.\d{1,3})?$/)
  quantity!: string;

  @ApiPropertyOptional({
    example: 'usable',
    description:
      "Tình trạng vật tư thu hồi: usable (dùng được) | repair (cần sửa) | discard (loại bỏ)",
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @Matches(/^(usable|repair|discard)$/)
  materialCondition?: string;

  @ApiPropertyOptional()
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @MaxLength(500)
  note?: string;
}

/**
 * Tạo phiếu thu hồi vật tư về kho thu hồi (BA 2026-11-29).
 *
 * Khác biệt cốt lõi so với `POST /inbound-vouchers`:
 *  - KHÔNG có `supplierId` (vật tư thu hồi từ công trình, không từ NCC).
 *  - CÓ `projectId` (bắt buộc) — biết vật tư thu hồi từ công trình nào.
 *  - `warehouseId` phải là kho thu hồi (`warehouse_type = 'RETURNS'`).
 */
export class CreateRecoveryReturnDto {
  @ApiPropertyOptional({ example: 'TH2026000001', description: 'Số phiếu thu hồi (do người dùng nhập)' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @Matches(/\S/) @MaxLength(50)
  returnNumber?: string;

  @ApiProperty({
    example: 'THUHOI',
    description: "Kho nhận vật tư thu hồi; phải là kho có warehouse_type = 'RETURNS'",
  })
  @IsString() @Matches(/\S/) @MaxLength(128)
  warehouseId!: string;

  @ApiProperty({ example: '2026-11-29', format: 'date' })
  @IsISO8601({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/)
  returnDate!: string;

  @ApiProperty({
    example: 'CT_DEMO_001',
    description: 'Mã công trình (Mã SPCT) — bắt buộc để truy vết vật tư thu hồi',
  })
  @IsString() @Matches(/\S/) @MaxLength(128)
  projectId!: string;

  @ApiPropertyOptional()
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @MaxLength(2000)
  note?: string;

  @ApiProperty({ type: [CreateRecoveryReturnLineDto], minItems: 1, maxItems: 200 })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200)
  @ValidateNested({ each: true }) @Type(() => CreateRecoveryReturnLineDto)
  lines!: CreateRecoveryReturnLineDto[];
}

/**
 * Gợi ý vật tư có thể thu hồi (BA 2026-11-29).
 *
 * Trả về vật tư đang có tồn tại kho thu hồi hoặc từng được xuất cho công
 * trình — để Kế toán kho chọn nhanh thay vì tự nhớ mã vật tư.
 */
/**
 * CẬP NHẬT / ĐIỀU CHỈNH phiếu thu hồi (BA 2026-11-29 lần 6).
 *
 * Vì sao cần endpoint riêng (không dùng lại `CreateRecoveryReturnDto`):
 *  - `returnNumber` KHÔNG được đổi — số chứng từ là định danh nghiệp vụ của
 *    chứng từ đã ghi sổ; đổi số = sinh chứng từ khác (đúng cái lỗi BA đang
 *    phản ánh: bấm "Điều chỉnh" lại ra phiếu mới TH12347).
 *  - Phải cho phép đổi NGÀY chứng từ, DIỄN GIẢI và CÁC DÒNG VẬT TƯ
 *    (số lượng / tình trạng) — đó mới là "điều chỉnh".
 *
 * Hợp đồng: `PATCH /recovery/returns/:id` -> sửa TẠI CHỖ phiếu gốc, giữ
 * nguyên `returnNumber`, đồng bộ lại sổ cái tồn kho (đảo bút toán cũ rồi
 * ghi bút toán mới) và ghi `audit_logs` action `RECOVERY_RETURN_UPDATE`.
 */
export class UpdateRecoveryReturnDto {
  @ApiPropertyOptional({
    example: '2026-11-29',
    format: 'date',
    description: 'Ngày chứng từ (mặc định giữ nguyên ngày của phiếu gốc)',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsISO8601({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/)
  returnDate?: string;

  @ApiPropertyOptional({
    example: 'THUHOI',
    description:
      "Kho nhận vật tư thu hồi; phải là kho có warehouse_type = 'RETURNS'",
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @Matches(/\S/) @MaxLength(128)
  warehouseId?: string;

  @ApiPropertyOptional({
    example: 'CT_DEMO_001',
    description: 'Mã công trình (Mã SPCT) — bắt buộc để truy vết vật tư thu hồi',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @Matches(/\S/) @MaxLength(128)
  projectId?: string;

  @ApiPropertyOptional()
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @MaxLength(2000)
  note?: string;

  @ApiProperty({
    type: [CreateRecoveryReturnLineDto],
    minItems: 1,
    maxItems: 200,
    description: 'Danh sách vật tư SAU KHI điều chỉnh (thay thế toàn bộ dòng cũ)',
  })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200)
  @ValidateNested({ each: true }) @Type(() => CreateRecoveryReturnLineDto)
  lines!: CreateRecoveryReturnLineDto[];
}

/**
 * Gợi ý vật tư có thể thu hồi (BA 2026-11-29).
 *
 * Trả về vật tư đang có tồn tại kho thu hồi hoặc từng được xuất cho công
 * trình — để Kế toán kho chọn nhanh thay vì tự nhớ mã vật tư.
 */
export class RecoveryMaterialSuggestionDto {
  @ApiProperty() materialCode!: string;
  @ApiPropertyOptional() materialName?: string;
  @ApiPropertyOptional() unit?: string;
  @ApiPropertyOptional({ example: 'THUHOI', description: 'Mã kho đang có tồn' })
  warehouseCode?: string;
  @ApiPropertyOptional({ example: '10', description: 'Tồn hiện có tại kho thu hồi' })
  availableQuantity?: string;
  @ApiPropertyOptional({ example: 'usable', description: 'Tình trạng gợi ý theo tồn kho' })
  suggestedCondition?: string;
  @ApiPropertyOptional({ example: 'CT_DEMO_001', description: 'Công trình đang gắn với vật tư' })
  projectCode?: string;
  @ApiPropertyOptional() projectName?: string;
}

/**
 * Gợi ý vật tư THU HỒI được cho MỘT CÔNG TRÌNH (BA 2026-11-29).
 *
 * Nguồn sự thật: các vật tư đã XUẤT cho công trình (để thu hồi lại về kho
 * thu hồi) và các vật tư đã NHẬP cho công trình. Kèm số lượng còn thu hồi
 * được = đã xuất − đã thu hồi về, để kế toán không phải tự tính tay.
 */
export class RecoveryProjectMaterialSuggestionDto {
  @ApiProperty() materialCode!: string;
  @ApiPropertyOptional() materialName?: string;
  @ApiPropertyOptional() unit?: string;

  /** Tổng số lượng đã xuất cho công trình. */
  @ApiPropertyOptional({ example: '100' })
  issuedQuantity?: string;

  /** Tổng số lượng đã thu hồi về kho thu hồi từ công trình. */
  @ApiPropertyOptional({ example: '30' })
  returnedQuantity?: string;

  /** Số lượng còn có thể thu hồi = issuedQuantity − returnedQuantity. */
  @ApiPropertyOptional({ example: '70', description: 'Số lượng còn thu hồi được' })
  recoverableQuantity?: string;

  /** Tồn hiện có tại kho thu hồi (nếu vật tư đã về kho rồi). */
  @ApiPropertyOptional({ example: '5' })
  availableQuantity?: string;

  /** Tình trạng gợi ý khi thu hồi. */
  @ApiPropertyOptional({ example: 'usable' })
  suggestedCondition?: string;

  /** Lô gợi ý — vật tư đã xuất theo lô nào thì thu hồi đúng lô đó. */
  @ApiPropertyOptional({ example: 'LO-ABC-01' })
  suggestedLotCode?: string;
}

/** BA 2026-11-30: hủy phiếu thu hồi tại chỗ (giữ số chứng từ, đảo bút toán). */
export class CancelRecoveryReturnDto {
  @ApiPropertyOptional({ example: 'Hủy do thu hồi nhầm công trình', maxLength: 500 })
  @IsOptional()
  @IsString()
  @Matches(/\S/)
  @MaxLength(500)
  reason?: string;
}
