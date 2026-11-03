import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { ProjectSiteController } from './project-site.controller';
import { ProjectSiteService } from './project-site.service';

@Module({
  imports: [PrismaModule],
  controllers: [ProjectSiteController],
  providers: [ProjectSiteService],
  exports: [ProjectSiteService],
})
export class ProjectSiteModule {}
