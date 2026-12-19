import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/auth/current-user.decorator.js';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.interface.js';
import { PlatformAuthorizationGuard } from '../../common/auth/platform-authorization.guard.js';
import { RequirePlatformPermission } from '../../common/decorators/require-platform-permission.decorator.js';
import { AdminService } from './admin.service.js';
import { AssignRoleDto } from './dto/assign-role.dto.js';

@ApiTags('Admin')
@ApiBearerAuth()
@Controller('admin')
@UseGuards(PlatformAuthorizationGuard)
export class AdminController {
  constructor(private readonly service: AdminService) {}

  @Get('dashboard')
  @RequirePlatformPermission('platform.admin.view')
  @ApiOperation({ summary: 'Admin dashboard (read-only)' })
  async dashboard(): Promise<unknown> {
    return this.service.dashboard();
  }

  @Get('users')
  @RequirePlatformPermission('platform.admin.view')
  @ApiOperation({ summary: 'List users (admin view)' })
  async users(): Promise<unknown> {
    return this.service.listUsers();
  }

  @Get('users/:id')
  @RequirePlatformPermission('platform.admin.view')
  @ApiOperation({ summary: 'Get user (admin view)' })
  async user(@Param('id', new ParseUUIDPipe({ version: 7 })) id: string): Promise<unknown> {
    return this.service.getUser(id);
  }

  @Get('users/:id/roles')
  @RequirePlatformPermission('platform.users.manage')
  @ApiOperation({ summary: 'Get user roles and permissions (admin view)' })
  async userRoles(@Param('id', new ParseUUIDPipe({ version: 7 })) id: string): Promise<unknown> {
    return this.service.getUserWithRoles(id);
  }

  @Post('users/:id/roles')
  @RequirePlatformPermission('platform.users.manage')
  @ApiOperation({ summary: 'Assign a platform role to a user' })
  async assignRole(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
    @Body() dto: AssignRoleDto,
  ): Promise<unknown> {
    return this.service.assignPlatformRole(user.userId, id, dto.roleKey);
  }

  @Delete('users/:id/roles/:roleKey')
  @RequirePlatformPermission('platform.users.manage')
  @ApiOperation({ summary: 'Remove a platform role from a user' })
  async removeRole(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
    @Param('roleKey') roleKey: string,
  ): Promise<unknown> {
    return this.service.removePlatformRole(user.userId, id, roleKey);
  }

  @Get('platform-roles')
  @RequirePlatformPermission('platform.users.manage')
  @ApiOperation({ summary: 'List platform roles and their permissions' })
  async platformRoles(): Promise<unknown> {
    return this.service.listPlatformRoles();
  }

  @Post('users/:id/convert-to-vendor')
  @RequirePlatformPermission('platform.vendors.manage')
  @ApiOperation({ summary: 'Convert a customer account to a vendor (admin onboarding)' })
  async convertToVendor(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
  ): Promise<unknown> {
    return this.service.convertToVendor(user.userId, id);
  }

  @Post('users/:id/suspend')
  @RequirePlatformPermission('platform.admin.manage')
  @ApiOperation({ summary: 'Suspend user (admin manage)' })
  async suspend(@CurrentUser() user: AuthenticatedUser, @Param('id', new ParseUUIDPipe({ version: 7 })) id: string): Promise<unknown> {
    return this.service.suspendUser(user.userId, id);
  }

  @Post('users/:id/reactivate')
  @RequirePlatformPermission('platform.admin.manage')
  @ApiOperation({ summary: 'Reactivate user (admin manage)' })
  async reactivate(@CurrentUser() user: AuthenticatedUser, @Param('id', new ParseUUIDPipe({ version: 7 })) id: string): Promise<unknown> {
    return this.service.reactivateUser(user.userId, id);
  }

  @Get('vendors')
  @RequirePlatformPermission('platform.admin.view')
  @ApiOperation({ summary: 'List vendors (admin view)' })
  async vendors(): Promise<unknown> {
    return this.service.listVendors();
  }

  @Get('orders')
  @RequirePlatformPermission('platform.admin.view')
  @ApiOperation({ summary: 'List orders (admin view)' })
  async orders(): Promise<unknown> {
    return this.service.listOrders();
  }

  @Get('payments')
  @RequirePlatformPermission('platform.admin.view')
  @ApiOperation({ summary: 'List payments (admin view)' })
  async payments(): Promise<unknown> {
    return this.service.listPayments();
  }

  @Get('refunds')
  @RequirePlatformPermission('platform.admin.view')
  @ApiOperation({ summary: 'List refunds (admin view)' })
  async refunds(): Promise<unknown> {
    return this.service.listRefunds();
  }

  @Get('shipments')
  @RequirePlatformPermission('platform.admin.view')
  @ApiOperation({ summary: 'List shipments (admin view)' })
  async shipments(): Promise<unknown> {
    return this.service.listShipments();
  }

  @Get('catalog')
  @RequirePlatformPermission('platform.admin.view')
  @ApiOperation({ summary: 'Catalog visibility (admin view)' })
  async catalog(): Promise<unknown> {
    return this.service.listCatalogVisibility();
  }

  @Get('security-events')
  @RequirePlatformPermission('platform.admin.view')
  @ApiOperation({ summary: 'Security events (admin view)' })
  async securityEvents(): Promise<unknown> {
    return this.service.listSecurityEvents();
  }
}