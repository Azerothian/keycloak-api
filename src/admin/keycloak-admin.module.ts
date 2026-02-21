import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { KeycloakAdminService } from './keycloak-admin.service';

/**
 * Keycloak Admin Module
 *
 * Provides only the KeycloakAdminService for Keycloak Admin API access.
 * This is separate from AuthModule to allow importing admin functionality
 * without registering authentication strategies/guards.
 *
 * Use this module when you need:
 * - Keycloak realm management
 * - User/group/role administration
 * - Identity provider configuration
 *
 * Use AuthModule when you need:
 * - JWT authentication
 * - Permission/realm guards
 */
@Module({
  imports: [ConfigModule],
  providers: [KeycloakAdminService],
  exports: [KeycloakAdminService],
})
export class KeycloakAdminModule {}
