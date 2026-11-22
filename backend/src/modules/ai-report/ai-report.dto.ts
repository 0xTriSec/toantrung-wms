import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class AiReportSummaryQuery {
  @IsOptional() @IsString() @MaxLength(20) from?: string;
  @IsOptional() @IsString() @MaxLength(20) to?: string;
  @IsOptional() @IsString() @MaxLength(50) warehouseCode?: string;
  @IsOptional() @IsString() @MaxLength(50) materialCode?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export class AiReportRestockQuery {
  @IsOptional() @IsString() @MaxLength(50) warehouseCode?: string;
  @IsOptional() @IsString() @MaxLength(50) materialCode?: string;
  @IsOptional() @IsString() @MaxLength(100) status?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export class AiReportReuseQuery {
  @IsOptional() @IsString() @MaxLength(50) warehouseCode?: string;
  @IsOptional() @IsString() @MaxLength(50) materialCode?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export class AiReportActivityQuery {
  @IsOptional() @IsString() @MaxLength(50) action?: string;
  @IsOptional() @IsString() @MaxLength(50) entity?: string;
  @IsOptional() @IsString() @MaxLength(100) actorId?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsString() @MaxLength(20) from?: string;
  @IsOptional() @IsString() @MaxLength(20) to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export class UpsertThresholdDto {
  @IsString() @MaxLength(50) materialCode!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1000000000) manualThreshold?: number | null;
}
