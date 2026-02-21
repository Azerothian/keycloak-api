import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, ExtractJwt } from 'passport-jwt';
import { AuthenticatedUser } from '../types/auth.types';

/**
 * Test JWT payload (matches our mock tokens)
 */
export interface TestJwtPayload {
  sub: string; // User ID
  realm_id: string;
  username: string;
  email?: string;
  roles?: string[];
  permissions?: string[];
}

/**
 * Test JWT Strategy
 *
 * A simplified JWT strategy for integration testing that uses HS256
 * instead of Keycloak's RS256 with JWKS.
 */
@Injectable()
export class TestJwtStrategy extends PassportStrategy(Strategy, 'test-jwt') {
  constructor() {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: 'test-secret-key',
      algorithms: ['HS256'],
    });
  }

  /**
   * Validate JWT payload and transform to AuthenticatedUser
   * Includes realmId and permissions for proper RBAC and realm scoping
   */
  async validate(payload: TestJwtPayload): Promise<AuthenticatedUser & { permissions: string[] }> {
    return {
      keycloakId: payload.sub,
      username: payload.username,
      email: payload.email,
      roles: payload.roles || [],
      permissions: payload.permissions || [],
      realmId: payload.realm_id,
      isServiceAccount: false,
    };
  }
}
