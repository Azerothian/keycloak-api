import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';

// Mock jwks-rsa - must be before any imports that use it
vi.mock('jwks-rsa', () => {
  const mockGetSigningKeys = vi.fn();
  const mockGetSigningKey = vi.fn();
  return {
    JwksClient: vi.fn().mockImplementation(() => ({
      getSigningKeys: mockGetSigningKeys,
      getSigningKey: mockGetSigningKey,
    })),
    // Export for test access
    __mockGetSigningKeys: mockGetSigningKeys,
    __mockGetSigningKey: mockGetSigningKey,
  };
});

// Mock passport-jwt
vi.mock('passport-jwt', () => ({
  Strategy: class MockStrategy {
    constructor() {}
  },
  ExtractJwt: {
    fromAuthHeaderAsBearerToken: vi.fn().mockReturnValue(() => 'mock-token'),
  },
}));

// Mock @nestjs/passport
vi.mock('@nestjs/passport', () => ({
  PassportStrategy: (Strategy: any) => {
    return class extends Strategy {
      constructor(...args: any[]) {
        super(...args);
      }
    };
  },
}));

// Import after mocks are set up
import { KeycloakStrategy } from '../auth/keycloak.strategy';
import { KeycloakTokenPayload } from '../types/auth.types';
import { JwksClient } from 'jwks-rsa';

describe('KeycloakStrategy', () => {
  let strategy: KeycloakStrategy;
  let mockConfigService: ConfigService;
  let mockGetSigningKeys: ReturnType<typeof vi.fn>;

  const mockConfig: Record<string, string> = {
    KEYCLOAK_URL: 'http://localhost:8080',
    KEYCLOAK_REALM: 'wirenet',
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    // Get the mock function from the mocked module
    const jwksRsa = await import('jwks-rsa');
    mockGetSigningKeys = (jwksRsa as any).__mockGetSigningKeys;

    mockConfigService = {
      get: vi.fn((key: string) => mockConfig[key]),
    } as unknown as ConfigService;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('constructor', () => {
    it('should throw error if KEYCLOAK_URL is not set', () => {
      const badConfigService = {
        get: vi.fn((key: string) => {
          if (key === 'KEYCLOAK_URL') return undefined;
          return mockConfig[key];
        }),
      } as unknown as ConfigService;

      expect(() => new KeycloakStrategy(badConfigService)).toThrow(
        'KEYCLOAK_URL and KEYCLOAK_REALM must be set in environment variables'
      );
    });

    it('should throw error if KEYCLOAK_REALM is not set', () => {
      const badConfigService = {
        get: vi.fn((key: string) => {
          if (key === 'KEYCLOAK_REALM') return undefined;
          return mockConfig[key];
        }),
      } as unknown as ConfigService;

      expect(() => new KeycloakStrategy(badConfigService)).toThrow(
        'KEYCLOAK_URL and KEYCLOAK_REALM must be set in environment variables'
      );
    });

    it('should create strategy with valid config', () => {
      strategy = new KeycloakStrategy(mockConfigService);
      expect(strategy).toBeDefined();
    });

    it('should configure JwksClient with higher rate limit for burst handling', () => {
      strategy = new KeycloakStrategy(mockConfigService);

      expect(JwksClient).toHaveBeenCalledWith(
        expect.objectContaining({
          jwksUri: 'http://localhost:8080/realms/wirenet/protocol/openid-connect/certs',
          cache: true,
          cacheMaxAge: 600000,
          rateLimit: true,
          jwksRequestsPerMinute: 60,
        })
      );
    });
  });

  describe('onModuleInit - JWKS cache pre-warming', () => {
    beforeEach(() => {
      strategy = new KeycloakStrategy(mockConfigService);
    });

    it('should pre-warm JWKS cache on startup', async () => {
      const mockKeys = [{ kid: 'key1' }, { kid: 'key2' }];
      mockGetSigningKeys.mockResolvedValue(mockKeys);

      await strategy.onModuleInit();

      expect(mockGetSigningKeys).toHaveBeenCalled();
    });

    it('should not throw when cache warming succeeds', async () => {
      const mockKeys = [{ kid: 'key1' }];
      mockGetSigningKeys.mockResolvedValue(mockKeys);

      await expect(strategy.onModuleInit()).resolves.not.toThrow();
    });

    it('should handle JWKS fetch failure gracefully without throwing', async () => {
      mockGetSigningKeys.mockRejectedValue(new Error('Connection refused'));

      // Should not throw - just logs warning
      await expect(strategy.onModuleInit()).resolves.not.toThrow();
    });

    it('should handle non-Error exceptions gracefully', async () => {
      mockGetSigningKeys.mockRejectedValue('Unknown error string');

      // Should not throw - handles non-Error types
      await expect(strategy.onModuleInit()).resolves.not.toThrow();
    });

    it('should handle network timeout gracefully', async () => {
      mockGetSigningKeys.mockRejectedValue(new Error('ETIMEDOUT'));

      await expect(strategy.onModuleInit()).resolves.not.toThrow();
    });
  });

  describe('validate', () => {
    beforeEach(() => {
      strategy = new KeycloakStrategy(mockConfigService);
    });

    it('should throw UnauthorizedException if subject is missing', async () => {
      const payload = {} as KeycloakTokenPayload;

      await expect(strategy.validate(payload)).rejects.toThrow(
        UnauthorizedException
      );
      await expect(strategy.validate(payload)).rejects.toThrow(
        'Invalid token: missing subject'
      );
    });

    it('should return authenticated user with basic info', async () => {
      const payload: KeycloakTokenPayload = {
        sub: 'user-123',
        preferred_username: 'testuser',
        email: 'test@example.com',
      };

      const result = await strategy.validate(payload);

      expect(result.keycloakId).toBe('user-123');
      expect(result.username).toBe('testuser');
      expect(result.email).toBe('test@example.com');
      expect(result.isServiceAccount).toBe(false);
    });

    it('should extract realm roles', async () => {
      const payload: KeycloakTokenPayload = {
        sub: 'user-123',
        preferred_username: 'testuser',
        realm_access: {
          roles: ['admin', 'user'],
        },
      };

      const result = await strategy.validate(payload);

      expect(result.roles).toContain('admin');
      expect(result.roles).toContain('user');
    });

    it('should combine realm and client roles', async () => {
      const payload: KeycloakTokenPayload = {
        sub: 'user-123',
        preferred_username: 'testuser',
        realm_access: {
          roles: ['realm-role'],
        },
        resource_access: {
          'my-client': {
            roles: ['client-role'],
          },
        },
      };

      const result = await strategy.validate(payload);

      expect(result.roles).toContain('realm-role');
      expect(result.roles).toContain('client-role');
    });

    it('should deduplicate roles from multiple sources', async () => {
      const payload: KeycloakTokenPayload = {
        sub: 'user-123',
        preferred_username: 'testuser',
        realm_access: {
          roles: ['common-role', 'realm-only'],
        },
        resource_access: {
          'client-1': {
            roles: ['common-role', 'client-1-role'],
          },
          'client-2': {
            roles: ['common-role', 'client-2-role'],
          },
        },
      };

      const result = await strategy.validate(payload);

      // common-role should appear only once
      const commonRoleCount = result.roles.filter(r => r === 'common-role').length;
      expect(commonRoleCount).toBe(1);
      expect(result.roles.length).toBe(4); // common-role, realm-only, client-1-role, client-2-role
    });

    it('should detect service account by username prefix', async () => {
      const payload: KeycloakTokenPayload = {
        sub: 'service-123',
        preferred_username: 'service-account-my-client',
      };

      const result = await strategy.validate(payload);

      expect(result.isServiceAccount).toBe(true);
    });

    it('should not detect regular user as service account', async () => {
      const payload: KeycloakTokenPayload = {
        sub: 'user-123',
        preferred_username: 'regularuser',
      };

      const result = await strategy.validate(payload);

      expect(result.isServiceAccount).toBe(false);
    });

    it('should extract permissions from token', async () => {
      const payload: KeycloakTokenPayload = {
        sub: 'user-123',
        preferred_username: 'testuser',
        permissions: ['read:users', 'write:users'],
      };

      const result = await strategy.validate(payload);

      expect(result.permissions).toEqual(['read:users', 'write:users']);
    });

    it('should extract client ID (azp)', async () => {
      const payload: KeycloakTokenPayload = {
        sub: 'user-123',
        preferred_username: 'testuser',
        azp: 'wirenet-frontend',
      };

      const result = await strategy.validate(payload);

      expect(result.clientId).toBe('wirenet-frontend');
    });

    it('should extract realm ID from token', async () => {
      const payload: KeycloakTokenPayload = {
        sub: 'user-123',
        preferred_username: 'testuser',
        realm_id: 'realm-456',
      };

      const result = await strategy.validate(payload);

      expect(result.realmId).toBe('realm-456');
    });

    it('should handle missing optional fields with defaults', async () => {
      const payload: KeycloakTokenPayload = {
        sub: 'user-123',
        preferred_username: 'testuser',
      };

      const result = await strategy.validate(payload);

      expect(result.email).toBeUndefined();
      expect(result.roles).toEqual([]);
      expect(result.permissions).toEqual([]);
      expect(result.clientId).toBeUndefined();
      expect(result.realmId).toBeUndefined();
    });
  });
});
