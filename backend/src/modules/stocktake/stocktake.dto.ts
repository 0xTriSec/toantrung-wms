import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class StocktakeSelectionDto {
  @ApiProperty()
  @IsString()
  @Matches(/\S/)
  @MaxLength(50)
  materialCode!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('4') batchId?: string;
}
export class CreateStocktakeDto {
  @ApiProperty() @IsUUID('4') warehouseId!: string;
  @ApiProperty()
  @IsString()
  @Matches(/\S/)
  @MaxLength(50)
  stockTakeNumber!: string;
  @ApiProperty()
  @IsString()
  @Matches(/\S/)
  @MaxLength(50)
  stockTakePeriod!: string;
  @ApiProperty({ example: '2026-11-08' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  stockTakeDate!: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
  @ApiProperty({ type: [StocktakeSelectionDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => StocktakeSelectionDto)
  lines!: StocktakeSelectionDto[];
}
export class StocktakeCountLineDto {
  @ApiProperty() @IsUUID('4') detailId!: string;
  @ApiProperty({
    type: String,
    description: 'Decimal(18,3), non-negative; 0 means counted zero',
  })
  @Matches(/^(?:0|[1-9]\d{0,14})(?:\.\d{1,3})?$/)
  actualQuantity!: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  discrepancyReason?: string;
}
export class RecordStocktakeCountsDto {
  @ApiProperty({ type: [StocktakeCountLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => StocktakeCountLineDto)
  lines!: StocktakeCountLineDto[];
}

export class StocktakeLineResponseDto {
  @ApiProperty({type:String,nullable:true}) countedById!: string | null;
  @ApiProperty({type:String,format:"date-time",nullable:true}) countedAt!: Date | null;
  @ApiProperty() id!: string;
  @ApiProperty() materialCode!: string;
  @ApiProperty({ type: String, nullable: true }) batchId!: string | null;
  @ApiProperty({ type: String }) systemQuantity!: string;
  @ApiProperty() isCounted!: boolean;
  @ApiProperty({ type: String, nullable: true }) actualQuantity!: string | null;
  @ApiProperty({ type: String, nullable: true }) discrepancyQuantity!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) discrepancyReason!:
    string | null;
}
export class StocktakeResponseDto {
  @ApiProperty({type:String,nullable:true}) approvedById!: string | null;
  @ApiProperty({type:String,format:"date-time",nullable:true}) approvedAt!: Date | null;
  @ApiProperty() id!: string;
  @ApiProperty() stockTakeNumber!: string;
  @ApiProperty() warehouseId!: string;
  @ApiProperty() stockTakePeriod!: string;
  @ApiProperty({ type: String, format: 'date-time' }) stockTakeDate!: Date;
  @ApiProperty() stockTakerId!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty({ type: [StocktakeLineResponseDto] })
  lines!: StocktakeLineResponseDto[];
}
export class StocktakePageDto {
  @ApiProperty({ type: [StocktakeResponseDto] }) items!: StocktakeResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
