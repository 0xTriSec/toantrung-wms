import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query, Req, UseGuards, UsePipes, ValidationPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiBadRequestResponse, ApiConflictResponse, ApiCreatedResponse, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { CreateInboundVoucherDto, UpdateInboundVoucherDto, ConfirmInboundVoucherDto, ListInboundVouchersDto, InboundVoucherResponseDto, InboundVoucherListResponseDto } from './inbound-voucher.dto';
import { InboundAuthenticationGuard, type InboundRequest } from './inbound-voucher.guard';
import { InboundVoucherService } from './inbound-voucher.service';

@ApiTags('Inbound vouchers')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Authentication required' })
@ApiForbiddenResponse({ description: 'Permission denied' })
@ApiBadRequestResponse({ description: 'Invalid input' })
@Controller('inbound-vouchers')
@UseGuards(InboundAuthenticationGuard)
@UsePipes(new ValidationPipe({transform: true, whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true}))
export class InboundVoucherController {
  constructor(@Inject(InboundVoucherService) private readonly service: InboundVoucherService) {}
  @Get()
  @ApiOkResponse({ type: InboundVoucherListResponseDto })
  list(@Req() req: InboundRequest, @Query() query: ListInboundVouchersDto) { return this.service.list(req.inboundActor, query); }
  @Get(':id')
  @ApiOkResponse({ type: InboundVoucherResponseDto })
  @ApiNotFoundResponse()
  get(@Req() req: InboundRequest, @Param('id') id: string) { return this.service.get(req.inboundActor, id); }
  @Post()
  @ApiCreatedResponse({ type: InboundVoucherResponseDto })
  create(@Req() req: InboundRequest, @Body() dto: CreateInboundVoucherDto) { return this.service.create(req.inboundActor, dto); }
  @Put(':id')
  @ApiOkResponse({ type: InboundVoucherResponseDto })
  @ApiNotFoundResponse() @ApiConflictResponse()
  update(@Req() req: InboundRequest, @Param('id') id: string, @Body() dto: UpdateInboundVoucherDto) { return this.service.update(req.inboundActor, id, dto); }
  @Post(':id/confirm') @HttpCode(200)
  @ApiOkResponse({ type: InboundVoucherResponseDto })
  @ApiNotFoundResponse() @ApiConflictResponse()
  confirm(@Req() req: InboundRequest, @Param('id') id: string, @Body() dto: ConfirmInboundVoucherDto) { return this.service.confirm(req.inboundActor, id, dto); }
}
