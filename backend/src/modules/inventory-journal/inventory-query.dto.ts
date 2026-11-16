import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class InventoryQueryDto {
  @ApiPropertyOptional({
    example: '2026-11-01',
    description: 'Ngày bắt đầu, bao gồm ngày này (giờ Việt Nam)',
  })
  @ValidateIf((_o, v) => v !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-11-30',
    description:
      'Ngày kết thúc, bao gồm ngày này; mặc định hôm nay (giờ Việt Nam)',
  })
  @ValidateIf((_o, v) => v !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  to?: string;

  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  materialCode?: string;

  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lotCode?: string;

  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  warehouseCode?: string;

  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  projectCode?: string;

  @ApiPropertyOptional({ enum: ['MATERIAL', 'TOOL', 'RECOVERED'] })
  @ValidateIf((_o, v) => v !== undefined)
  @IsIn(['MATERIAL', 'TOOL', 'RECOVERED'])
  stockType?: 'MATERIAL' | 'TOOL' | 'RECOVERED';

  @ApiPropertyOptional({ default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;

  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 20;
}

export class JournalQueryDto extends InventoryQueryDto {
  @ApiPropertyOptional({
    description: 'Mã nghiệp vụ chính xác từ Inventory Core',
  })
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  operationType?: string;

  @ApiPropertyOptional({
    description: 'Từ khóa tìm nhanh: số CT, mã VT, tên VT, mã lô, đối tượng, SPCT, diễn giải',
  })
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: ['IN', 'OUT'], description: 'Chiều nhập/xuất' })
  @ValidateIf((_o, v) => v !== undefined)
  @IsIn(['IN', 'OUT'])
  direction?: 'IN' | 'OUT';
}
