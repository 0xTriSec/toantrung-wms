import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

export class ListSupplierOrdersDto {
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
}

export class SupplierOrderLineDto {
  @ApiProperty() materialCode!: string;
  @ApiPropertyOptional() materialName?: string;
  @ApiPropertyOptional() unit?: string;
  @ApiPropertyOptional() lotCode?: string;
  @ApiProperty() quantity!: string;
}

export class SupplierOrderResponseDto {
  @ApiProperty() id!: string;
  @ApiPropertyOptional() receiptNumber?: string;
  @ApiProperty() receivedDate!: string;
  @ApiPropertyOptional() warehouseCode?: string;
  @ApiPropertyOptional() warehouseName?: string;
  @ApiPropertyOptional() supplierCode?: string;
  @ApiPropertyOptional() supplierName?: string;
  @ApiProperty({ enum: ['DRAFT', 'CONFIRMED', 'CANCELLED'] })
  status!: 'DRAFT' | 'CONFIRMED' | 'CANCELLED';
  @ApiPropertyOptional() note?: string;
  @ApiProperty({ type: [SupplierOrderLineDto] }) lines!: SupplierOrderLineDto[];
}

export class SupplierOrderPageDto {
  @ApiProperty({ type: [SupplierOrderResponseDto] })
  items!: SupplierOrderResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
