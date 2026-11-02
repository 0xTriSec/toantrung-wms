import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { UserRoleController, RoleReadController } from './user-role.controller';
import { UserRoleService } from './user-role.service';

@Module({
  imports: [PrismaModule],
  controllers: [UserRoleController, RoleReadController],
  providers: [UserRoleService],
  exports: [UserRoleService],
})
export class UserRoleModule {}
