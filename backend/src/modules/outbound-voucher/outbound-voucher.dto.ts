import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class VoucherLineDto {
  @ApiProperty()
  @IsString()
  @Matches(/\S/)
  @MaxLength(50)
  materialCode!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  batchId?: string;

  @ApiProperty({
    type: String,
    example: '1.250',
    description: 'Decimal(18,3), strictly positive',
  })
  @Matches(/^(?:0|[1-9]\d{0,14})(?:\.\d{1,3})?$/)
  quantity!: string;
}

export class CreateOutboundVoucherDto {
  @ApiProperty() @IsUUID('4') recipientId!: string;
  @ApiProperty({ example: '2026-11-08' })
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  issueDate!: string;
  @ApiProperty() @IsUUID('4') warehouseId!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('4') projectId?: string;
  @ApiProperty({ type: [VoucherLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => VoucherLineDto)
  lines!: VoucherLineDto[];
}

/**
 * Sửa phiếu nháp: cùng bộ trường với `CreateOutboundVoucherDto` nhưng bắt buộc
 * kèm `version` để chặn ghi đè khi phiếu đã bị người khác duyệt hoặc sửa.
 */
export class UpdateOutboundVoucherDto extends CreateOutboundVoucherDto {
  @ApiProperty({ example: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  version!: number;
}

/**
 * Hủy phiếu chưa ghi sổ (DRAFT hoặc APPROVED). Phiếu đã CONFIRMED đã làm
 * thay đổi tồn nên không hủy được trực tiếp — phải qua phiếu điều chỉnh.
 */
export class CancelOutboundVoucherDto {
  @ApiProperty({
    example: 'Nhập lại số lượng theo biên bản kiểm kê',
    minLength: 5,
    maxLength: 500,
  })
  @IsString()
  @Matches(/\S/)
  @MaxLength(500)
  cancelReason!: string;

  @ApiProperty({ example: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  version!: number;
}

export class VoucherQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;
  @ApiPropertyOptional({ default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 20;
}

export class OutboundLineResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() materialCode!: string;
  @ApiProperty({ type: String, nullable: true }) batchId!: string | null;
  @ApiProperty({ type: String, example: '1.250' }) quantity!: string;
  // G2 SALES (additive, optional): ten hien thi doc tu chinh phieu, khong can catalog:view.
  @ApiPropertyOptional({ type: String, nullable: true }) materialName?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) materialUnit?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) materialGroup?: string | null;
}
export class OutboundVoucherResponseDto {
  @ApiProperty({type:String,nullable:true}) recipientId!: string | null;
  @ApiProperty({type:String,format:"date",nullable:true}) issueDate!: Date | null;
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) issueNumber!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty() warehouseId!: string;
  // G2 SALES (additive, optional): ma/ten kho, cong trinh, doi tuong nhan doc tu chinh phieu.
  @ApiPropertyOptional({ type: String, nullable: true }) warehouseCode?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) warehouseName?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) recipientCode?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) recipientName?: string | null;
  @ApiProperty({ type: String, nullable: true }) projectId!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) projectCode?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) projectName?: string | null;
  @ApiProperty() status!: string;
  @ApiProperty() createdById!: string;
  @ApiProperty({ type: String, nullable: true }) approvedById!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  approvedAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) cancelReason!: string | null;
  @ApiProperty({ example: 1, minimum: 1 }) version!: number;
  @ApiProperty({ type: [OutboundLineResponseDto] })
  lines!: OutboundLineResponseDto[];
}
export class OutboundVoucherPageDto {
  @ApiProperty({ type: [OutboundVoucherResponseDto] })
  items!: OutboundVoucherResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}

export class CreateRecipientDto {
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(50) code!: string;
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(200) name!: string;
}
