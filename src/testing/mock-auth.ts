import { JwtService } from '@nestjs/jwt';

/**
 * Mock JWT authentication helpers for integration tests
 * Creates valid JWT tokens without requiring Keycloak
 */

export interface MockJwtPayload {
  sub: string; // User ID
  realm_id?: string;
  username?: string;
  preferred_username?: string;
  email?: string;
  roles?: string[];
  permissions?: string[];
  realm_access?: { roles: string[] };
  resource_access?: Record<string, { roles: string[] }>;
  iat?: number;
  exp?: number;
}

/**
 * Create a mock JWT token for testing
 * @param payload - Token payload with user claims
 * @param jwtSecret - JWT secret key
 * @returns Signed JWT token string
 */
export function createMockJwtToken(
  payload: MockJwtPayload,
  jwtSecret: string = 'test-secret-key',
): string {
  const jwtService = new JwtService({
    secret: jwtSecret,
  });

  // Provide iat and exp in payload, don't use expiresIn option
  const fullPayload = {
    ...payload,
    iat: payload.iat || Math.floor(Date.now() / 1000),
    exp: payload.exp || Math.floor(Date.now() / 1000) + 3600,
  };

  // Sign without any options to avoid expiresIn conflict
  return jwtService.sign(fullPayload);
}

/**
 * Create an admin user token with all permissions
 */
export function createAdminToken(
  userId: string,
  realmId: string,
  username: string = 'admin',
): string {
  return createMockJwtToken({
    sub: userId,
    realm_id: realmId,
    username,
    email: `${username}@example.com`,
    roles: ['admin'],
    permissions: [
      'networks:read',
      'networks:write',
      'networks:create',
      'networks:update',
      'networks:delete',
      'servers:read',
      'servers:write',
      'servers:create',
      'servers:update',
      'servers:delete',
      'devices:read',
      'devices:write',
      'devices:create',
      'devices:update',
      'devices:delete',
      'users:read',
      'users:write',
      'groups:read_all',
      'groups:manage',
      'config:read',
      'config:write',
      'config_events_all',
    ],
  });
}

/**
 * Create a regular user token with limited permissions
 */
export function createUserToken(
  userId: string,
  realmId: string,
  username: string = 'user',
): string {
  return createMockJwtToken({
    sub: userId,
    realm_id: realmId,
    username,
    email: `${username}@example.com`,
    roles: ['user'],
    permissions: [
      'devices:read_own',
      'devices:create',
      'devices:update',
      'devices:delete',
      'networks:read_own',
      'servers:read_own',
      'sessions:read_own',
      'sessions:terminate_own',
      'config:read',
      'config:download',
    ],
  });
}

/**
 * Create a power user token with elevated permissions
 */
export function createPowerUserToken(
  userId: string,
  realmId: string,
  username: string = 'poweruser',
): string {
  return createMockJwtToken({
    sub: userId,
    realm_id: realmId,
    username,
    email: `${username}@example.com`,
    roles: ['power_user'],
    permissions: [
      'networks:read',
      'servers:read',
      'devices:read',
      'devices:write',
      'config:read',
      'config_events_all',
    ],
  });
}

/**
 * Create a service account token for endpoint services
 */
export function createServiceAccountToken(
  serviceAccountId: string,
  realmId: string,
  clientId: string = 'wirenet-endpoint',
): string {
  return createMockJwtToken({
    sub: serviceAccountId,
    realm_id: realmId,
    username: clientId,
    roles: ['service_account'],
    permissions: [
      'servers:read',
      'servers:update',
      'devices:read',
      'config:read',
    ],
  });
}

/**
 * Create a superadmin token with full system permissions
 */
export function createSuperadminToken(
  userId: string,
  realmId: string,
  username: string = 'superadmin',
): string {
  return createMockJwtToken({
    sub: userId,
    realm_id: realmId,
    username,
    email: `${username}@example.com`,
    roles: ['superadmin', 'admin'],
    permissions: [
      '*',
      'realms:*',
      'superadmin:*',
      'realm-admin:*',
      'networks:*',
      'servers:*',
      'devices:*',
      'users:*',
      'groups:*',
      'roles:*',
      'audit:*',
    ],
  });
}
