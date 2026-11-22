import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CostingOverviewQueryDto {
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

  @ApiPropertyOptional({ description: 'Lọc theo mã kho (warehouseCode)' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  warehouseCode?: string;

  @ApiPropertyOptional({ description: 'Lọc theo mã vật tư' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  materialCode?: string;

  @ApiPropertyOptional({ description: 'Tìm theo mã/tên vật tư' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class CostingPreviewQueryDto {
  @ApiProperty({ description: 'Mã vật tư cần xem trước điều chỉnh giá' })
  @IsString()
  @MaxLength(50)
  materialCode!: string;

  @ApiProperty({ description: 'Đơn giá mới đề xuất (chuỗi thập phân, ví dụ "12500.50")' })
  @IsString()
  @MaxLength(30)
  newUnitPrice!: string;

  @ApiPropertyOptional({ description: 'Giới hạn phạm vi một kho (warehouseCode)' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  warehouseCode?: string;
}

export class CostingOverviewItemDto {
  @ApiProperty() materialCode!: string;
  @ApiPropertyOptional() materialName?: string;
  @ApiPropertyOptional() unit?: string;
  @ApiPropertyOptional() warehouseCode?: string;
  @ApiProperty() closingStock!: string;
  @ApiPropertyOptional() lastUnitPrice?: string | null;
  @ApiPropertyOptional() stockValue?: string | null;
  @ApiPropertyOptional() priceSource?: string | null;
}

export class CostingOverviewPageDto {
  @ApiProperty({ type: [CostingOverviewItemDto] })
  items!: CostingOverviewItemDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiPropertyOptional() asOf?: string;
  @ApiPropertyOptional() note?: string;
}

export class CostingPreviewDto {
  @ApiProperty() materialCode!: string;
  @ApiPropertyOptional() materialName?: string;
  @ApiProperty() oldUnitPrice!: string;
  @ApiProperty() newUnitPrice!: string;
  @ApiProperty() deltaPerUnit!: string;
  @ApiProperty() closingStock!: string;
  @ApiProperty() totalImpact!: string;
  @ApiPropertyOptional() warehouseCode?: string;
  @ApiProperty() applied!: boolean;
  @ApiProperty() note!: string;
}
