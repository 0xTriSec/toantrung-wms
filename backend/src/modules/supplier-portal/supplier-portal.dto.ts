import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * Cổng NCC: kho gửi đơn, NCC tự xác nhận + giao hàng.
 * - Danh tính chỉ từ @CurrentUser().partnerId, KHÔNG nhận supplierId từ client.
 * - Thấy ORDERED (chờ NCC giao) / DELIVERING (kho đang kiểm) / CONFIRMED / CANCELLED.
 *   DRAFT là nháp nội bộ chưa gửi -> ẩn hẳn.
 * - DTO phản hồi liệt kê tường minh trường được phép, không trả nguyên model
 *   (không giá vốn, không tồn nội bộ, không người lập nội bộ).
 */
export class ListSupplierPortalOrdersDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize = 20;

  @ApiPropertyOptional({ enum: ['ORDERED', 'DELIVERING', 'CONFIRMED', 'CANCELLED'] })
  @IsOptional()
  @IsIn(['ORDERED', 'DELIVERING', 'CONFIRMED', 'CANCELLED'])
  status?: 'ORDERED' | 'DELIVERING' | 'CONFIRMED' | 'CANCELLED';

  @ApiPropertyOptional({ description: 'Từ ngày (YYYY-MM-DD)' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ description: 'Đến ngày (YYYY-MM-DD)' })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({ description: 'Tìm theo số chứng từ' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  q?: string;
}

export class SupplierPortalOrderLineDto {
  @ApiProperty() materialCode!: string;
  @ApiPropertyOptional() materialName?: string;
  @ApiPropertyOptional() unit?: string;
  @ApiPropertyOptional() lotCode?: string;
  @ApiProperty() quantity!: string;
  @ApiPropertyOptional({ description: 'Đơn giá mua — hiển thị lên phiếu 02-VT đồng bộ kế toán' })
  unitPrice?: string;
}

export class SupplierPortalOrderDto {
  @ApiProperty() id!: string;
  @ApiPropertyOptional() receiptNumber?: string;
  @ApiProperty() receivedDate!: string;
  @ApiPropertyOptional({ format: 'date-time', description: 'Ngày giờ lập đơn (createdAt)' }) createdAt?: string;
  @ApiPropertyOptional() warehouseCode?: string;
  @ApiPropertyOptional() warehouseName?: string;
  @ApiPropertyOptional() supplierCode?: string;
  @ApiPropertyOptional() supplierName?: string;
  @ApiProperty({ enum: ['ORDERED', 'DELIVERING', 'CONFIRMED', 'CANCELLED'] })
  status!: 'ORDERED' | 'DELIVERING' | 'CONFIRMED' | 'CANCELLED';
  @ApiProperty({ description: 'Version optimistic-lock để NCC giao hàng' })
  version!: number;
  @ApiPropertyOptional() note?: string;
  @ApiProperty({ type: [SupplierPortalOrderLineDto] })
  lines!: SupplierPortalOrderLineDto[];
}

export class SupplierPortalDeliverDto {
  @ApiProperty({ example: 1, description: 'Version hiện tại để chống ghi đè' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;
}

export class SupplierPortalPageDto {
  @ApiProperty({ type: [SupplierPortalOrderDto] })
  items!: SupplierPortalOrderDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}

export class SupplierPortalSummaryDto {
  @ApiProperty() total!: number;
  @ApiProperty() confirmed!: number;
  @ApiProperty() cancelled!: number;
  @ApiPropertyOptional({ description: 'Đơn chờ NCC giao (ORDERED)' })
  ordered?: number;
  @ApiPropertyOptional({ description: 'Đơn NCC đã giao, kho đang kiểm (DELIVERING)' })
  delivering?: number;
  @ApiProperty({ type: [SupplierPortalOrderDto] })
  recent!: SupplierPortalOrderDto[];
}
