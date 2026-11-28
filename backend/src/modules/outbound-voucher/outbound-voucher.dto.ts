import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const trimRecipientText = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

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

/**
 * Từ chối phiếu xuất (Giám đốc) — Giai đoạn 2 (P0.1).
 *
 * Lý do từ chối là BẮT BUỘC (>= 5 ký tự, <= 500 ký tự): nội dung này được
 * gửi tới chuông realtime của Kế toán tổng hợp + Kế toán kho và ghi vào
 * Nhật ký hoạt động để truy vết.
 */
export class RejectOutboundVoucherDto {
  @ApiProperty({
    example: 'Số lượng xuất vượt quá biên bản kiểm kê, vui lòng đối chiếu lại',
    minLength: 5,
    maxLength: 500,
  })
  @IsString()
  @Matches(/\S/)
  @MinLength(5)
  @MaxLength(500)
  rejectReason!: string;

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
  @ApiPropertyOptional({ type: String, nullable: true }) createdByName?: string | null;
  @ApiProperty({ type: String, nullable: true }) approvedById!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  approvedAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) cancelReason!: string | null;
  /** Lý do Giám đốc từ chối phiếu xuất (chỉ có khi status = REJECTED). */
  @ApiProperty({ type: String, nullable: true }) rejectedReason!: string | null;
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
  @ApiProperty({ example: 'KH-001', maxLength: 50 })
  @Transform(trimRecipientText)
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  @Matches(/^[^\u0000-\u001f\u007f]+$/u, {
    message: 'code không được chứa ký tự điều khiển',
  })
  code!: string;

  @ApiProperty({ example: 'Công trình / khách hàng nhận', maxLength: 200 })
  @Transform(trimRecipientText)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;
}

export class UpdateRecipientDto {
  @ApiProperty({ example: 'Công trình / khách hàng nhận', maxLength: 200 })
  @Transform(trimRecipientText)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({ default: true })
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}

export class RecipientResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
}

export class RecipientPageDto {
  @ApiProperty({ type: [RecipientResponseDto] }) items!: RecipientResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
