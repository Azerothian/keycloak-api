import { describe, it, expect, vi, beforeEach, Mock } from 'vitest';

// Create mock before anything else
const mockKcAdminClient = {
  auth: vi.fn(),
  setConfig: vi.fn(),
  realmName: 'master',
  realms: {
    find: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    del: vi.fn(),
    getKeys: vi.fn(),
    logoutAll: vi.fn(),
    deleteSession: vi.fn(),
    pushRevocation: vi.fn(),
    findEvents: vi.fn(),
    findAdminEvents: vi.fn(),
    clearEvents: vi.fn(),
    clearAdminEvents: vi.fn(),
  },
  users: {
    find: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    del: vi.fn(),
    count: vi.fn(),
    resetPassword: vi.fn(),
    getCredentials: vi.fn(),
    deleteCredential: vi.fn(),
    listRoleMappings: vi.fn(),
    listCompositeRealmRoleMappings: vi.fn(),
    addRealmRoleMappings: vi.fn(),
    delRealmRoleMappings: vi.fn(),
    listAvailableRealmRoleMappings: vi.fn(),
    listGroups: vi.fn(),
    addToGroup: vi.fn(),
    delFromGroup: vi.fn(),
    listSessions: vi.fn(),
    logout: vi.fn(),
    listConsents: vi.fn(),
    revokeConsent: vi.fn(),
    listFederatedIdentities: vi.fn(),
    sendVerifyEmail: vi.fn(),
    executeActionsEmail: vi.fn(),
  },
  groups: {
    find: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    del: vi.fn(),
    listSubGroups: vi.fn(),
    listMembers: vi.fn(),
    listRoleMappings: vi.fn(),
    addRealmRoleMappings: vi.fn(),
    delRealmRoleMappings: vi.fn(),
    listAvailableRealmRoleMappings: vi.fn(),
    createChildGroup: vi.fn(),
  },
  roles: {
    find: vi.fn(),
    findOneByName: vi.fn(),
    create: vi.fn(),
    updateByName: vi.fn(),
    delByName: vi.fn(),
    findUsersWithRole: vi.fn(),
    getCompositeRoles: vi.fn(),
    createComposite: vi.fn(),
    delCompositeRoles: vi.fn(),
  },
  clients: {
    find: vi.fn(),
    findOne: vi.fn(),
    listSessions: vi.fn(),
  },
  identityProviders: {
    find: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    del: vi.fn(),
    findMappers: vi.fn(),
  },
  components: {
    find: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    del: vi.fn(),
  },
  authenticationManagement: {
    getFlows: vi.fn(),
    getRequiredActions: vi.fn(),
    updateRequiredAction: vi.fn(),
  },
  accessToken: 'mock-access-token',
};

// Mock the keycloak admin client module
vi.mock('@keycloak/keycloak-admin-client', () => ({
  default: vi.fn().mockImplementation(() => mockKcAdminClient),
}));

// Mock ConfigService
const mockConfigGet = vi.fn((key: string, defaultValue?: string) => {
  const config: Record<string, string> = {
    KEYCLOAK_URL: 'http://localhost:8080',
    KEYCLOAK_ADMIN_USERNAME: 'admin',
    KEYCLOAK_ADMIN_PASSWORD: 'admin',
    KEYCLOAK_ADMIN_CLIENT_ID: 'admin-cli',
  };
  return config[key] ?? defaultValue;
});

vi.mock('@nestjs/config', () => ({
  ConfigService: vi.fn().mockImplementation(() => ({
    get: mockConfigGet,
  })),
}));

// Now import the service
import { KeycloakAdminService } from '../admin/keycloak-admin.service';
import { ConfigService } from '@nestjs/config';

describe('KeycloakAdminService', () => {
  let service: KeycloakAdminService;

  beforeEach(async () => {
    // Reset all mocks
    vi.clearAllMocks();

    // Reset config mock to default values
    mockConfigGet.mockImplementation((key: string, defaultValue?: string) => {
      const config: Record<string, string> = {
        KEYCLOAK_URL: 'http://localhost:8080',
        KEYCLOAK_ADMIN_USERNAME: 'admin',
        KEYCLOAK_ADMIN_PASSWORD: 'admin',
        KEYCLOAK_ADMIN_CLIENT_ID: 'admin-cli',
      };
      return config[key] ?? defaultValue;
    });

    // Create service directly
    const configService = new ConfigService();
    service = new KeycloakAdminService(configService);

    // Set token expiry to future to avoid re-authentication in tests
    (service as any).tokenExpiry = Date.now() + 60000;
  });

  describe('onModuleInit', () => {
    it('should authenticate on module initialization', async () => {
      // Reset token expiry to trigger auth
      (service as any).tokenExpiry = 0;

      await service.onModuleInit();

      expect(mockKcAdminClient.auth).toHaveBeenCalledWith({
        grantType: 'password',
        username: 'admin',
        password: 'admin',
        clientId: 'admin-cli',
      });
    });
  });

  describe('authentication', () => {
    it('should use client credentials when client secret is provided', async () => {
      mockConfigGet.mockImplementation((key: string) => {
        const config: Record<string, string> = {
          KEYCLOAK_URL: 'http://localhost:8080',
          KEYCLOAK_ADMIN_CLIENT_ID: 'admin-cli',
          KEYCLOAK_ADMIN_CLIENT_SECRET: 'secret',
        };
        return config[key];
      });

      // Reset token expiry to trigger auth
      (service as any).tokenExpiry = 0;

      await service.onModuleInit();

      expect(mockKcAdminClient.auth).toHaveBeenCalledWith({
        grantType: 'client_credentials',
        clientId: 'admin-cli',
        clientSecret: 'secret',
      });
    });

    it('should throw error when no credentials are provided', async () => {
      mockConfigGet.mockImplementation((key: string) => {
        const config: Record<string, string> = {
          KEYCLOAK_URL: 'http://localhost:8080',
          KEYCLOAK_ADMIN_CLIENT_ID: 'admin-cli',
        };
        return config[key];
      });

      // Reset token expiry to trigger auth
      (service as any).tokenExpiry = 0;

      await expect(service.onModuleInit()).rejects.toThrow(
        'Either KEYCLOAK_ADMIN_CLIENT_SECRET or KEYCLOAK_ADMIN_USERNAME/PASSWORD must be configured'
      );
    });
  });

  describe('setRealm', () => {
    it('should set realm context', () => {
      service.setRealm('test-realm');

      expect(mockKcAdminClient.setConfig).toHaveBeenCalledWith({ realmName: 'test-realm' });
    });
  });

  // =====================================================
  // REALM MANAGEMENT TESTS
  // =====================================================
  describe('Realm Management', () => {
    describe('getRealms', () => {
      it('should return all realms', async () => {
        const mockRealms = [{ realm: 'master' }, { realm: 'test' }];
        mockKcAdminClient.realms.find.mockResolvedValue(mockRealms);

        const result = await service.getRealms();

        expect(result).toEqual(mockRealms);
        expect(mockKcAdminClient.realms.find).toHaveBeenCalled();
      });
    });

    describe('getRealm', () => {
      it('should return a specific realm', async () => {
        const mockRealm = { realm: 'test', displayName: 'Test Realm' };
        mockKcAdminClient.realms.findOne.mockResolvedValue(mockRealm);

        const result = await service.getRealm('test');

        expect(result).toEqual(mockRealm);
        expect(mockKcAdminClient.realms.findOne).toHaveBeenCalledWith({ realm: 'test' });
      });
    });

    describe('createRealm', () => {
      it('should create a new realm', async () => {
        const newRealm = { realm: 'new-realm', enabled: true };

        await service.createRealm(newRealm);

        expect(mockKcAdminClient.realms.create).toHaveBeenCalledWith(newRealm);
      });
    });

    describe('updateRealm', () => {
      it('should update an existing realm', async () => {
        const updates = { displayName: 'Updated Realm' };

        await service.updateRealm('test', updates);

        expect(mockKcAdminClient.realms.update).toHaveBeenCalledWith(
          { realm: 'test' },
          { ...updates, realm: 'test' }
        );
      });
    });

    describe('deleteRealm', () => {
      it('should delete a realm', async () => {
        await service.deleteRealm('test');

        expect(mockKcAdminClient.realms.del).toHaveBeenCalledWith({ realm: 'test' });
      });
    });

    describe('getRealmKeys', () => {
      it('should return realm keys', async () => {
        const mockKeys = { active: { RSA: 'key-id' } };
        mockKcAdminClient.realms.getKeys.mockResolvedValue(mockKeys);

        const result = await service.getRealmKeys('test');

        expect(result).toEqual(mockKeys);
      });
    });
  });

  // =====================================================
  // USER MANAGEMENT TESTS
  // =====================================================
  describe('User Management', () => {
    describe('getUsers', () => {
      it('should return users with default options', async () => {
        const mockUsers = [{ id: '1', username: 'user1' }];
        mockKcAdminClient.users.find.mockResolvedValue(mockUsers);

        const result = await service.getUsers('test');

        expect(result).toEqual(mockUsers);
        expect(mockKcAdminClient.setConfig).toHaveBeenCalledWith({ realmName: 'test' });
      });

      it('should return users with search options', async () => {
        const mockUsers = [{ id: '1', username: 'john' }];
        mockKcAdminClient.users.find.mockResolvedValue(mockUsers);

        await service.getUsers('test', { search: 'john', first: 0, max: 10 });

        expect(mockKcAdminClient.users.find).toHaveBeenCalledWith({ search: 'john', first: 0, max: 10 });
      });
    });

    describe('countUsers', () => {
      it('should return user count', async () => {
        mockKcAdminClient.users.count.mockResolvedValue(42);

        const result = await service.countUsers('test');

        expect(result).toBe(42);
      });
    });

    describe('getUser', () => {
      it('should return a specific user', async () => {
        const mockUser = { id: '123', username: 'testuser' };
        mockKcAdminClient.users.findOne.mockResolvedValue(mockUser);

        const result = await service.getUser('test', '123');

        expect(result).toEqual(mockUser);
        expect(mockKcAdminClient.users.findOne).toHaveBeenCalledWith({ id: '123' });
      });
    });

    describe('createUser', () => {
      it('should create a new user', async () => {
        const newUser = { username: 'newuser', email: 'new@test.com' };
        mockKcAdminClient.users.create.mockResolvedValue({ id: 'new-id' });

        const result = await service.createUser('test', newUser);

        expect(result).toEqual({ id: 'new-id' });
        expect(mockKcAdminClient.users.create).toHaveBeenCalledWith(newUser);
      });
    });

    describe('updateUser', () => {
      it('should update a user', async () => {
        const updates = { firstName: 'Updated' };

        await service.updateUser('test', '123', updates);

        expect(mockKcAdminClient.users.update).toHaveBeenCalledWith({ id: '123' }, updates);
      });
    });

    describe('deleteUser', () => {
      it('should delete a user', async () => {
        await service.deleteUser('test', '123');

        expect(mockKcAdminClient.users.del).toHaveBeenCalledWith({ id: '123' });
      });
    });

    describe('resetPassword', () => {
      it('should reset user password', async () => {
        await service.resetPassword('test', '123', 'newpassword', false);

        expect(mockKcAdminClient.users.resetPassword).toHaveBeenCalledWith({
          id: '123',
          credential: {
            type: 'password',
            value: 'newpassword',
            temporary: false,
          },
        });
      });

      it('should reset password as temporary', async () => {
        await service.resetPassword('test', '123', 'temppass', true);

        expect(mockKcAdminClient.users.resetPassword).toHaveBeenCalledWith({
          id: '123',
          credential: {
            type: 'password',
            value: 'temppass',
            temporary: true,
          },
        });
      });
    });

    describe('getUserRoleMappings', () => {
      it('should return user role mappings', async () => {
        const mockMappings = { realmMappings: [{ name: 'admin' }] };
        mockKcAdminClient.users.listRoleMappings.mockResolvedValue(mockMappings);

        const result = await service.getUserRoleMappings('test', '123');

        expect(result).toEqual(mockMappings);
      });
    });

    describe('getEffectiveRealmRoles', () => {
      it('should return effective realm roles including composites', async () => {
        const mockRoles = [{ name: 'admin' }, { name: 'default-roles-wirenet' }];
        mockKcAdminClient.users.listCompositeRealmRoleMappings.mockResolvedValue(mockRoles);

        const result = await service.getEffectiveRealmRoles('test', '123');

        expect(result).toEqual(mockRoles);
        expect(mockKcAdminClient.users.listCompositeRealmRoleMappings).toHaveBeenCalledWith({ id: '123' });
      });
    });

    describe('addUserRealmRoles', () => {
      it('should add realm roles to user', async () => {
        const roles = [{ id: 'role1', name: 'admin' }];

        await service.addUserRealmRoles('test', '123', roles);

        expect(mockKcAdminClient.users.addRealmRoleMappings).toHaveBeenCalledWith({
          id: '123',
          roles: [{ id: 'role1', name: 'admin' }],
        });
      });
    });

    describe('removeUserRealmRoles', () => {
      it('should remove realm roles from user', async () => {
        const roles = [{ id: 'role1', name: 'admin' }];

        await service.removeUserRealmRoles('test', '123', roles);

        expect(mockKcAdminClient.users.delRealmRoleMappings).toHaveBeenCalledWith({
          id: '123',
          roles: [{ id: 'role1', name: 'admin' }],
        });
      });
    });

    describe('getUserGroups', () => {
      it('should return user groups', async () => {
        const mockGroups = [{ id: 'g1', name: 'group1' }];
        mockKcAdminClient.users.listGroups.mockResolvedValue(mockGroups);

        const result = await service.getUserGroups('test', '123');

        expect(result).toEqual(mockGroups);
      });
    });

    describe('addUserToGroup', () => {
      it('should add user to group', async () => {
        await service.addUserToGroup('test', '123', 'group1');

        expect(mockKcAdminClient.users.addToGroup).toHaveBeenCalledWith({
          id: '123',
          groupId: 'group1',
        });
      });
    });

    describe('removeUserFromGroup', () => {
      it('should remove user from group', async () => {
        await service.removeUserFromGroup('test', '123', 'group1');

        expect(mockKcAdminClient.users.delFromGroup).toHaveBeenCalledWith({
          id: '123',
          groupId: 'group1',
        });
      });
    });

    describe('logoutUser', () => {
      it('should logout user', async () => {
        await service.logoutUser('test', '123');

        expect(mockKcAdminClient.users.logout).toHaveBeenCalledWith({ id: '123' });
      });
    });

    describe('sendVerifyEmail', () => {
      it('should send verify email', async () => {
        await service.sendVerifyEmail('test', '123');

        expect(mockKcAdminClient.users.sendVerifyEmail).toHaveBeenCalledWith({ id: '123' });
      });
    });
  });

  // =====================================================
  // GROUP MANAGEMENT TESTS
  // =====================================================
  describe('Group Management', () => {
    describe('getGroups', () => {
      it('should return groups', async () => {
        const mockGroups = [{ id: 'g1', name: 'group1' }];
        mockKcAdminClient.groups.find.mockResolvedValue(mockGroups);

        const result = await service.getGroups('test');

        expect(result).toEqual(mockGroups);
      });
    });

    describe('getGroup', () => {
      it('should return a specific group', async () => {
        const mockGroup = { id: 'g1', name: 'group1' };
        mockKcAdminClient.groups.findOne.mockResolvedValue(mockGroup);

        const result = await service.getGroup('test', 'g1');

        expect(result).toEqual(mockGroup);
      });
    });

    describe('createGroup', () => {
      it('should create a group', async () => {
        const newGroup = { name: 'new-group' };
        mockKcAdminClient.groups.create.mockResolvedValue({ id: 'new-id' });

        const result = await service.createGroup('test', newGroup);

        expect(result).toEqual({ id: 'new-id' });
      });
    });

    describe('updateGroup', () => {
      it('should update a group', async () => {
        const updates = { name: 'updated-group' };

        await service.updateGroup('test', 'g1', updates);

        expect(mockKcAdminClient.groups.update).toHaveBeenCalledWith({ id: 'g1' }, updates);
      });
    });

    describe('deleteGroup', () => {
      it('should delete a group', async () => {
        await service.deleteGroup('test', 'g1');

        expect(mockKcAdminClient.groups.del).toHaveBeenCalledWith({ id: 'g1' });
      });
    });

    describe('getGroupMembers', () => {
      it('should return group members', async () => {
        const mockMembers = [{ id: 'u1', username: 'user1' }];
        mockKcAdminClient.groups.listMembers.mockResolvedValue(mockMembers);

        const result = await service.getGroupMembers('test', 'g1');

        expect(result).toEqual(mockMembers);
      });
    });

    describe('createChildGroup', () => {
      it('should create child group', async () => {
        const childGroup = { name: 'child-group' };
        mockKcAdminClient.groups.createChildGroup.mockResolvedValue({ id: 'child-id' });

        const result = await service.createChildGroup('test', 'parent-id', childGroup);

        expect(result).toEqual({ id: 'child-id' });
      });
    });
  });

  // =====================================================
  // ROLE MANAGEMENT TESTS
  // =====================================================
  describe('Role Management', () => {
    describe('getRealmRoles', () => {
      it('should return realm roles', async () => {
        const mockRoles = [{ id: 'r1', name: 'admin' }];
        mockKcAdminClient.roles.find.mockResolvedValue(mockRoles);

        const result = await service.getRealmRoles('test');

        expect(result).toEqual(mockRoles);
      });
    });

    describe('getRealmRole', () => {
      it('should return a specific role', async () => {
        const mockRole = { id: 'r1', name: 'admin' };
        mockKcAdminClient.roles.findOneByName.mockResolvedValue(mockRole);

        const result = await service.getRealmRole('test', 'admin');

        expect(result).toEqual(mockRole);
      });
    });

    describe('createRealmRole', () => {
      it('should create a realm role', async () => {
        const newRole = { name: 'new-role', description: 'A new role' };

        await service.createRealmRole('test', newRole);

        expect(mockKcAdminClient.roles.create).toHaveBeenCalledWith(newRole);
      });
    });

    describe('updateRealmRole', () => {
      it('should update a realm role', async () => {
        const updates = { description: 'Updated description' };

        await service.updateRealmRole('test', 'admin', updates);

        expect(mockKcAdminClient.roles.updateByName).toHaveBeenCalledWith({ name: 'admin' }, updates);
      });
    });

    describe('deleteRealmRole', () => {
      it('should delete a realm role', async () => {
        await service.deleteRealmRole('test', 'admin');

        expect(mockKcAdminClient.roles.delByName).toHaveBeenCalledWith({ name: 'admin' });
      });
    });

    describe('getUsersWithRole', () => {
      it('should return users with role', async () => {
        const mockUsers = [{ id: 'u1', username: 'admin-user' }];
        mockKcAdminClient.roles.findUsersWithRole.mockResolvedValue(mockUsers);

        const result = await service.getUsersWithRole('test', 'admin');

        expect(result).toEqual(mockUsers);
      });
    });

    describe('getCompositeRoles', () => {
      it('should return composite roles', async () => {
        const mockRole = { id: 'r1', name: 'super-admin' };
        const mockComposites = [{ id: 'r2', name: 'admin' }];
        mockKcAdminClient.roles.findOneByName.mockResolvedValue(mockRole);
        mockKcAdminClient.roles.getCompositeRoles.mockResolvedValue(mockComposites);

        const result = await service.getCompositeRoles('test', 'super-admin');

        expect(result).toEqual(mockComposites);
      });

      it('should return empty array if role not found', async () => {
        mockKcAdminClient.roles.findOneByName.mockResolvedValue(undefined);

        const result = await service.getCompositeRoles('test', 'nonexistent');

        expect(result).toEqual([]);
      });
    });
  });

  // =====================================================
  // SESSION MANAGEMENT TESTS
  // =====================================================
  describe('Session Management', () => {
    describe('getRealmSessions', () => {
      it('should return all realm sessions', async () => {
        const mockClients = [{ id: 'c1' }, { id: 'c2' }];
        const mockSessions = [
          { id: 's1', username: 'user1' },
          { id: 's2', username: 'user2' },
        ];
        mockKcAdminClient.clients.find.mockResolvedValue(mockClients);
        mockKcAdminClient.clients.listSessions.mockResolvedValue(mockSessions);

        const result = await service.getRealmSessions('test');

        expect(result.length).toBe(2);
      });

      it('should handle clients that do not support sessions', async () => {
        const mockClients = [{ id: 'c1' }];
        mockKcAdminClient.clients.find.mockResolvedValue(mockClients);
        mockKcAdminClient.clients.listSessions.mockRejectedValue(new Error('Not supported'));

        const result = await service.getRealmSessions('test');

        expect(result).toEqual([]);
      });
    });

    describe('logoutAllSessions', () => {
      it('should logout all sessions in realm', async () => {
        await service.logoutAllSessions('test');

        expect(mockKcAdminClient.realms.logoutAll).toHaveBeenCalledWith({ realm: 'test' });
      });
    });

    describe('deleteSession', () => {
      it('should delete a specific session', async () => {
        await service.deleteSession('test', 'session-id');

        expect(mockKcAdminClient.realms.deleteSession).toHaveBeenCalledWith({
          realm: 'test',
          session: 'session-id',
          isOffline: false,
        });
      });
    });
  });

  // =====================================================
  // EVENTS TESTS
  // =====================================================
  describe('Events', () => {
    describe('getUserEvents', () => {
      it('should return user events', async () => {
        const mockEvents = [{ id: 'e1', type: 'LOGIN' }];
        mockKcAdminClient.realms.findEvents.mockResolvedValue(mockEvents);

        const result = await service.getUserEvents('test');

        expect(result).toEqual(mockEvents);
      });
    });

    describe('getAdminEvents', () => {
      it('should return admin events', async () => {
        const mockEvents = [{ id: 'e1', operationType: 'CREATE' }];
        mockKcAdminClient.realms.findAdminEvents.mockResolvedValue(mockEvents);

        const result = await service.getAdminEvents('test');

        expect(result).toEqual(mockEvents);
      });
    });

    describe('getEventConfig', () => {
      it('should return event configuration', async () => {
        const mockRealm = {
          eventsEnabled: true,
          eventsExpiration: 86400,
          eventsListeners: ['jboss-logging'],
          enabledEventTypes: ['LOGIN', 'LOGOUT'],
          adminEventsEnabled: true,
          adminEventsDetailsEnabled: true,
        };
        mockKcAdminClient.realms.findOne.mockResolvedValue(mockRealm);

        const result = await service.getEventConfig('test');

        expect(result.eventsEnabled).toBe(true);
        expect(result.adminEventsEnabled).toBe(true);
      });
    });

    describe('clearUserEvents', () => {
      it('should clear user events', async () => {
        await service.clearUserEvents('test');

        expect(mockKcAdminClient.realms.clearEvents).toHaveBeenCalledWith({ realm: 'test' });
      });
    });

    describe('clearAdminEvents', () => {
      it('should clear admin events', async () => {
        await service.clearAdminEvents('test');

        expect(mockKcAdminClient.realms.clearAdminEvents).toHaveBeenCalledWith({ realm: 'test' });
      });
    });
  });

  // =====================================================
  // AUTHENTICATION CONFIGURATION TESTS
  // =====================================================
  describe('Authentication Configuration', () => {
    describe('getAuthFlows', () => {
      it('should return authentication flows', async () => {
        const mockFlows = [{ id: 'f1', alias: 'browser' }];
        mockKcAdminClient.authenticationManagement.getFlows.mockResolvedValue(mockFlows);

        const result = await service.getAuthFlows('test');

        expect(result).toEqual(mockFlows);
      });
    });

    describe('getAuthFlow', () => {
      it('should return a specific auth flow', async () => {
        const mockFlows = [
          { id: 'f1', alias: 'browser' },
          { id: 'f2', alias: 'direct' },
        ];
        mockKcAdminClient.authenticationManagement.getFlows.mockResolvedValue(mockFlows);

        const result = await service.getAuthFlow('test', 'browser');

        expect(result).toEqual({ id: 'f1', alias: 'browser' });
      });
    });

    describe('getRequiredActions', () => {
      it('should return required actions', async () => {
        const mockActions = [{ alias: 'VERIFY_EMAIL', name: 'Verify Email' }];
        mockKcAdminClient.authenticationManagement.getRequiredActions.mockResolvedValue(mockActions);

        const result = await service.getRequiredActions('test');

        expect(result).toEqual(mockActions);
      });
    });

    describe('getPasswordPolicy', () => {
      it('should return and parse password policy', async () => {
        const mockRealm = {
          passwordPolicy: 'length(8) and digits(1) and upperCase(1)',
        };
        mockKcAdminClient.realms.findOne.mockResolvedValue(mockRealm);

        const result = await service.getPasswordPolicy('test');

        expect(result.policy).toBe(mockRealm.passwordPolicy);
        expect(result.parsed?.length).toBe(8);
        expect(result.parsed?.digits).toBe(1);
        expect(result.parsed?.upperCase).toBe(1);
      });

      it('should handle empty password policy', async () => {
        mockKcAdminClient.realms.findOne.mockResolvedValue({});

        const result = await service.getPasswordPolicy('test');

        expect(result.policy).toBe('');
      });
    });

    describe('getOtpPolicy', () => {
      it('should return OTP policy', async () => {
        const mockRealm = {
          otpPolicyType: 'totp',
          otpPolicyAlgorithm: 'HmacSHA1',
          otpPolicyDigits: 6,
          otpPolicyPeriod: 30,
        };
        mockKcAdminClient.realms.findOne.mockResolvedValue(mockRealm);

        const result = await service.getOtpPolicy('test');

        expect(result.type).toBe('totp');
        expect(result.digits).toBe(6);
      });
    });
  });

  // =====================================================
  // IDENTITY PROVIDERS TESTS
  // =====================================================
  describe('Identity Providers', () => {
    describe('getIdentityProviders', () => {
      it('should return identity providers', async () => {
        const mockIdps = [{ alias: 'google', providerId: 'google' }];
        mockKcAdminClient.identityProviders.find.mockResolvedValue(mockIdps);

        const result = await service.getIdentityProviders('test');

        expect(result).toEqual(mockIdps);
      });
    });

    describe('getIdentityProvider', () => {
      it('should return a specific identity provider', async () => {
        const mockIdp = { alias: 'google', providerId: 'google' };
        mockKcAdminClient.identityProviders.findOne.mockResolvedValue(mockIdp);

        const result = await service.getIdentityProvider('test', 'google');

        expect(result).toEqual(mockIdp);
      });
    });

    describe('createIdentityProvider', () => {
      it('should create identity provider', async () => {
        const newIdp = { alias: 'github', providerId: 'github', enabled: true };

        await service.createIdentityProvider('test', newIdp);

        expect(mockKcAdminClient.identityProviders.create).toHaveBeenCalledWith(newIdp);
      });
    });

    describe('deleteIdentityProvider', () => {
      it('should delete identity provider', async () => {
        await service.deleteIdentityProvider('test', 'google');

        expect(mockKcAdminClient.identityProviders.del).toHaveBeenCalledWith({ alias: 'google' });
      });
    });
  });

  // =====================================================
  // USER FEDERATION TESTS
  // =====================================================
  describe('User Federation', () => {
    describe('getUserFederationProviders', () => {
      it('should return user federation providers', async () => {
        const mockProviders = [{ id: 'ldap1', name: 'LDAP' }];
        mockKcAdminClient.components.find.mockResolvedValue(mockProviders);

        const result = await service.getUserFederationProviders('test');

        expect(result).toEqual(mockProviders);
      });
    });

    describe('createUserFederationProvider', () => {
      it('should create federation provider', async () => {
        const newProvider = { name: 'LDAP', providerId: 'ldap' };

        await service.createUserFederationProvider('test', newProvider);

        expect(mockKcAdminClient.components.create).toHaveBeenCalledWith(newProvider);
      });
    });

    describe('deleteUserFederationProvider', () => {
      it('should delete federation provider', async () => {
        await service.deleteUserFederationProvider('test', 'ldap1');

        expect(mockKcAdminClient.components.del).toHaveBeenCalledWith({ id: 'ldap1' });
      });
    });

    describe('syncUserFederationProvider', () => {
      it('should trigger full sync', async () => {
        (global.fetch as Mock).mockResolvedValue({
          ok: true,
          json: () => Promise.resolve({ added: 5, updated: 2 }),
        });

        const result = await service.syncUserFederationProvider('test', 'ldap1', 'triggerFullSync');

        expect(global.fetch).toHaveBeenCalledWith(
          'http://localhost:8080/admin/realms/test/user-storage/ldap1/sync?action=triggerFullSync',
          expect.objectContaining({
            method: 'POST',
          })
        );
        expect(result).toEqual({ added: 5, updated: 2 });
      });

      it('should throw error on failed sync', async () => {
        (global.fetch as Mock).mockResolvedValue({
          ok: false,
          statusText: 'Internal Server Error',
        });

        await expect(
          service.syncUserFederationProvider('test', 'ldap1', 'triggerFullSync')
        ).rejects.toThrow('Failed to sync federation provider: Internal Server Error');
      });
    });
  });

  // =====================================================
  // CLIENTS TESTS
  // =====================================================
  describe('Clients', () => {
    describe('getClients', () => {
      it('should return clients', async () => {
        const mockClients = [{ id: 'c1', clientId: 'app1' }];
        mockKcAdminClient.clients.find.mockResolvedValue(mockClients);

        const result = await service.getClients('test');

        expect(result).toEqual(mockClients);
      });
    });

    describe('getClient', () => {
      it('should return a specific client', async () => {
        const mockClient = { id: 'c1', clientId: 'app1' };
        mockKcAdminClient.clients.findOne.mockResolvedValue(mockClient);

        const result = await service.getClient('test', 'c1');

        expect(result).toEqual(mockClient);
      });
    });

    describe('getAvailableRealmRolesForUser', () => {
      it('should return available roles for user', async () => {
        const mockRoles = [{ id: 'r1', name: 'user' }];
        mockKcAdminClient.users.listAvailableRealmRoleMappings.mockResolvedValue(mockRoles);

        const result = await service.getAvailableRealmRolesForUser('test', 'user1');

        expect(result).toEqual(mockRoles);
      });
    });

    describe('getAvailableRealmRolesForGroup', () => {
      it('should return available roles for group', async () => {
        const mockRoles = [{ id: 'r1', name: 'user' }];
        mockKcAdminClient.groups.listAvailableRealmRoleMappings.mockResolvedValue(mockRoles);

        const result = await service.getAvailableRealmRolesForGroup('test', 'group1');

        expect(result).toEqual(mockRoles);
      });
    });
  });

  // =====================================================
  // TOKEN REFRESH TESTS
  // =====================================================
  describe('Token Refresh', () => {
    it('should refresh token when expired', async () => {
      // Set token as expired
      (service as any).tokenExpiry = Date.now() - 1000;

      mockKcAdminClient.realms.find.mockResolvedValue([]);

      await service.getRealms();

      expect(mockKcAdminClient.auth).toHaveBeenCalled();
    });

    it('should not refresh token when still valid', async () => {
      // Set token expiry far in the future
      (service as any).tokenExpiry = Date.now() + 60000;

      // Clear the mock
      mockKcAdminClient.auth.mockClear();

      mockKcAdminClient.realms.find.mockResolvedValue([]);

      await service.getRealms();

      expect(mockKcAdminClient.auth).not.toHaveBeenCalled();
    });
  });
});
