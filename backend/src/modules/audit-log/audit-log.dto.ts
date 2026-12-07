import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class ListAuditLogsDto {
  @ApiPropertyOptional({ default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 20;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  action?: string;

  @ApiPropertyOptional({
    description:
      'Nhóm hành động (H2 — BA 2026-12-06). Khi có, sẽ khớp theo DANH SÁCH đầy đủ ' +
      'của nhóm, ví dụ `inbound` khớp cả `INBOUND_UPDATE` (bản ghi cũ) lẫn ' +
      '`INBOUND_STATUS_CHANGE` (mới) — bộ lọc coi cả hai như một nhóm nghiệp vụ.',
    enum: [
      'inbound',
      'outbound',
      'recovery',
      'stocktake',
    ],
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  actionGroup?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  entity?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  entityId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  actorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
