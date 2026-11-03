import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  CatalogPageDto,
  CatalogResponseDto,
  CreateCatalogDto,
  trimText,
} from '../../common/catalog.dto';

export class CreateSupplierDto extends CreateCatalogDto {
  @ApiPropertyOptional({ nullable: true, maxLength: 50 })
  @Transform(trimText)
  @IsOptional()
  @IsString()
  @MaxLength(50)
  taxCode?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 500 })
  @Transform(trimText)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 100 })
  @Transform(trimText)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  contactName?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    example: '+84 900 000 001',
    maxLength: 30,
  })
  @Transform(trimText)
  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Matches(/^\+?[0-9][0-9 ().-]{5,29}$/)
  phone?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    example: 'demo@example.com',
    maxLength: 254,
  })
  @Transform(trimText)
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string | null;
}

// Supplier code is Ma KH used by Account.partnerId; editing it would orphan that link.
export class UpdateSupplierDto extends PartialType(
  OmitType(CreateSupplierDto, ['code'] as const),
  { skipNullProperties: false },
) {}

export class SupplierResponseDto extends CatalogResponseDto {
  @ApiProperty({ type: String, nullable: true }) taxCode!: string | null;
  @ApiProperty({ type: String, nullable: true }) address!: string | null;
  @ApiProperty({ type: String, nullable: true }) contactName!: string | null;
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
}

export class SupplierPageDto extends CatalogPageDto {
  @ApiProperty({ type: [SupplierResponseDto] }) items!: SupplierResponseDto[];
}
