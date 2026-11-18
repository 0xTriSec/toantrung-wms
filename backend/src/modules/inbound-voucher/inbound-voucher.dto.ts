import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsISO8601, IsString, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';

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
  @ApiProperty({ enum: ['DRAFT', 'CONFIRMED', 'CANCELLED'] }) status!: 'DRAFT' | 'CONFIRMED' | 'CANCELLED';
  @ApiProperty() version!: number;
  @ApiProperty() createdBy!: string;
  @ApiPropertyOptional() confirmedBy?: string;
  @ApiPropertyOptional({ format: 'date-time' }) confirmedAt?: string;
  @ApiPropertyOptional() cancelReason?: string;
}
export class InboundVoucherListResponseDto {
  @ApiProperty({ type: [InboundVoucherResponseDto] }) items!: InboundVoucherResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
