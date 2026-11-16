import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  CatalogPageDto,
  CatalogResponseDto,
  CreateCatalogDto,
  trimText,
} from '../../common/catalog.dto';

export class CreateProjectSiteDto extends CreateCatalogDto {
  @ApiPropertyOptional({ nullable: true, maxLength: 500 })
  @Transform(trimText)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string | null;

  /**
   * Số hợp đồng/báo giá. Bắt buộc về nghiệp vụ khi duyệt phiếu xuất:
   * `outbound-approval.policy` chỉ cấp digest khi công trình có
   * `contractNumber` và đang active.
   */
  @ApiPropertyOptional({
    nullable: true,
    maxLength: 100,
    example: '22512/2025/HĐCCTB',
  })
  @Transform(trimText)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  contractNumber?: string | null;

  /** Công trình nội bộ (không gắn với khách hàng). */
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isInternal?: boolean;

  @ApiPropertyOptional({
    nullable: true,
    maxLength: 50,
    example: 'IN_PROGRESS',
    description:
      'PLANNED | IN_PROGRESS | COMPLETED | CANCELLED — quy ước trạng thái công trình',
  })
  @Transform(trimText)
  @IsOptional()
  @IsString()
  @MaxLength(50)
  status?: string | null;
}

export class UpdateProjectSiteDto extends PartialType(CreateProjectSiteDto, {
  skipNullProperties: false,
}) {}

export class ProjectSiteResponseDto extends CatalogResponseDto {
  @ApiProperty({ type: String, nullable: true }) address!: string | null;
  @ApiProperty({ type: String, nullable: true }) contractNumber!: string | null;
  @ApiProperty() isInternal!: boolean;
  @ApiProperty({ type: String, nullable: true }) status!: string | null;
}

export class ProjectSitePageDto extends CatalogPageDto {
  @ApiProperty({ type: [ProjectSiteResponseDto] }) items!: ProjectSiteResponseDto[];
}
