import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

/**
 * Kho là danh mục hệ thống (được seed/migration quản lý), không phải dữ liệu
 * người dùng tự nhập. Vì vậy module này chỉ có API đọc.
 *
 * `id` là UUID mà các DTO phiếu (CreateInboundVoucherDto.warehouseId,
 * CreateOutboundVoucherDto.warehouseId) yêu cầu — FE cần endpoint này để
 * lấy đúng UUID thay vì đoán từ warehouseCode.
 */
export class WarehouseResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'KCTY' }) warehouseCode!: string;
  @ApiProperty({ example: 'Kho công trình' }) warehouseName!: string;
  @ApiProperty({
    example: 'NORMAL',
    description:
      'NORMAL=kho vật tư, TOOLS=thiết bị, RETURNS=kho thu hồi (THUHOI)',
  })
  warehouseType!: string;
}

export class WarehouseListDto {
  @ApiProperty({ type: [WarehouseResponseDto] }) items!: WarehouseResponseDto[];
}

export class WarehouseQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 500 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  pageSize = 50;

  @ApiPropertyOptional({
    description: 'Lọc theo mã kho hoặc tên kho',
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @Max(100)
  q?: string;

  @ApiPropertyOptional({
    description: 'Lọc theo loại kho (NORMAL/TOOLS/RETURNS)',
    maxLength: 50,
  })
  @IsOptional()
  @IsString()
  @Max(50)
  warehouseType?: string;
}
