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
 * GĐ3 cổng NCC (read-only, đúng phạm vi BA đã chốt).
 * - Danh tính chỉ từ @CurrentUser().partnerId, KHÔNG nhận supplierId từ client.
 * - Mặc định chỉ CONFIRMED/CANCELLED (ẩn nháp nội bộ DRAFT/PENDING).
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

  @ApiPropertyOptional({ enum: ['CONFIRMED', 'CANCELLED'] })
  @IsOptional()
  @IsIn(['CONFIRMED', 'CANCELLED'])
  status?: 'CONFIRMED' | 'CANCELLED';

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
}

export class SupplierPortalOrderDto {
  @ApiProperty() id!: string;
  @ApiPropertyOptional() receiptNumber?: string;
  @ApiProperty() receivedDate!: string;
  @ApiPropertyOptional() warehouseCode?: string;
  @ApiPropertyOptional() warehouseName?: string;
  @ApiPropertyOptional() supplierCode?: string;
  @ApiPropertyOptional() supplierName?: string;
  @ApiProperty({ enum: ['CONFIRMED', 'CANCELLED'] })
  status!: 'CONFIRMED' | 'CANCELLED';
  @ApiPropertyOptional() note?: string;
  @ApiProperty({ type: [SupplierPortalOrderLineDto] })
  lines!: SupplierPortalOrderLineDto[];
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
  @ApiProperty({ type: [SupplierPortalOrderDto] })
  recent!: SupplierPortalOrderDto[];
}
