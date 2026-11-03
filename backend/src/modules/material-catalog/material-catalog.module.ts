import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { MaterialCatalogController } from './material-catalog.controller';
import { MaterialCatalogService } from './material-catalog.service';

@Module({
  imports: [PrismaModule],
  controllers: [MaterialCatalogController],
  providers: [MaterialCatalogService],
  exports: [MaterialCatalogService],
})
export class MaterialCatalogModule {}
