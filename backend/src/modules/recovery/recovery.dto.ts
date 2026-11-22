import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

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
