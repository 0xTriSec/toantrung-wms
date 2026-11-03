import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import {
  CatalogPageDto,
  CatalogQueryDto,
  CatalogResponseDto,
  CreateCatalogDto,
  trimText,
} from '../../common/catalog.dto';

export class CreateMaterialDto extends CreateCatalogDto {
  @ApiProperty({ example: 'Thiết bị viễn thông', maxLength: 100 })
  @Transform(trimText)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  category!: string;

  @ApiProperty({ example: 'Cái', maxLength: 50 })
  @Transform(trimText)
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  unit!: string;

  @ApiPropertyOptional({
    nullable: true,
    maxLength: 100,
    example: 'SPCT-HD-001',
    description: 'Mã SPCT theo hợp đồng, nhập thủ công; chưa sinh tự động',
  })
  @Transform(trimText)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  spctCode?: string | null;
}

export class UpdateMaterialDto extends PartialType(CreateMaterialDto, {
  skipNullProperties: false,
}) {}

export class MaterialQueryDto extends CatalogQueryDto {
  @ApiPropertyOptional({
    description: 'Lọc chính xác mã SPCT, không phân biệt hoa thường',
    maxLength: 100,
  })
  @Transform(trimText)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  spctCode?: string;

  @ApiPropertyOptional({
    description: 'Lọc chính xác chủng loại, không phân biệt hoa thường',
  })
  @Transform(trimText)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  category?: string;

  @ApiPropertyOptional({
    description: 'Lọc chính xác đơn vị tính, không phân biệt hoa thường',
  })
  @Transform(trimText)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  unit?: string;
}

export class MaterialResponseDto extends CatalogResponseDto {
  @ApiProperty() category!: string;
  @ApiProperty() unit!: string;
  @ApiProperty({ type: String, nullable: true }) spctCode!: string | null;
}

export class MaterialPageDto extends CatalogPageDto {
  @ApiProperty({ type: [MaterialResponseDto] }) items!: MaterialResponseDto[];
}
