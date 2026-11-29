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

/**
 * Vật tư đã gắn với công trình (BA 2026-11-29).
 *
 * Nhu cầu BA: "ở trang Danh mục công trình, khi bấm Xem, thông tin hiển thị
 * rất nhỏ, khó biết công trình này họ nhập gì?" — nên cần bảng vật tư.
 *
 * Nguồn sự thật:
 *  - `issuedQuantity`  = tổng đã XUẤT cho công trình (phiếu xuất).
 *  - `receivedQuantity`= tổng đã NHẬP cho công trình (phiếu nhập).
 *  - `returnedQuantity`= tổng đã THU HỒI về từ công trình.
 *  - `recoverableQuantity` = còn thu hồi được (đã xuất − đã thu hồi).
 */
export class ProjectMaterialResponseDto {
  @ApiProperty() materialCode!: string;
  @ApiPropertyOptional() materialName?: string;
  @ApiPropertyOptional() unit?: string;
  @ApiPropertyOptional({ example: '100', description: 'Tổng đã xuất cho công trình' })
  issuedQuantity!: string;
  @ApiPropertyOptional({ example: '20', description: 'Tổng đã nhập cho công trình' })
  receivedQuantity!: string;
  @ApiPropertyOptional({ example: '30', description: 'Tổng đã thu hồi về từ công trình' })
  returnedQuantity!: string;
  @ApiPropertyOptional({ example: '70', description: 'Còn thu hồi được' })
  recoverableQuantity!: string;
  @ApiPropertyOptional({ description: 'Số phiếu xuất đã phát sinh vật tư này' })
  issueCount?: number;
  @ApiPropertyOptional({ description: 'Số phiếu nhập đã phát sinh vật tư này' })
  receiptCount?: number;
}

export class ProjectMaterialPageDto {
  @ApiProperty({ type: [ProjectMaterialResponseDto] })
  items!: ProjectMaterialResponseDto[];
  @ApiProperty() total!: number;
}
