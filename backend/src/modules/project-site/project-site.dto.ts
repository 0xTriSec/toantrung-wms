import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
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
}

export class UpdateProjectSiteDto extends PartialType(CreateProjectSiteDto, {
  skipNullProperties: false,
}) {}

export class ProjectSiteResponseDto extends CatalogResponseDto {
  @ApiProperty({ type: String, nullable: true }) address!: string | null;
}

export class ProjectSitePageDto extends CatalogPageDto {
  @ApiProperty({ type: [ProjectSiteResponseDto] })
  items!: ProjectSiteResponseDto[];
}
