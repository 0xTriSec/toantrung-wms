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

  @ApiProperty({ example: '100', description: 'Positive decimal string; 15 integer and 3 fractional digits maximum (Decimal 18,3)' })
  @IsString() @Matches(/^(?=.*[1-9])(?:0|[1-9]\d{0,14})(?:\.\d{1,3})?$/)
  quantity!: string;
}

export class CreateInboundVoucherDto {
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
  @ApiProperty({ enum: ['DRAFT', 'CONFIRMED'] }) status!: 'DRAFT' | 'CONFIRMED';
  @ApiProperty() version!: number;
  @ApiProperty() createdBy!: string;
  @ApiPropertyOptional() confirmedBy?: string;
  @ApiPropertyOptional({ format: 'date-time' }) confirmedAt?: string;
}
export class InboundVoucherListResponseDto {
  @ApiProperty({ type: [InboundVoucherResponseDto] }) items!: InboundVoucherResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
