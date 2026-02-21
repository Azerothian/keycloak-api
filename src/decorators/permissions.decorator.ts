import { SetMetadata } from '@nestjs/common';

/**
 * Permissions Decorator
 *
 * Defines required permissions for a route.
 * Used with PermissionGuard to enforce RBAC.
 *
 * @example
 * ```typescript
 * @Post('networks')
 * @Permissions('networks:create')
 * createNetwork(@Body() dto: CreateNetworkDto) {
 *   return this.networksService.create(dto);
 * }
 * ```
 */
export const PERMISSIONS_KEY = 'permissions';
export const Permissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
