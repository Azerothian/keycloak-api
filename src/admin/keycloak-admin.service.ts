import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import KcAdminClient from '@keycloak/keycloak-admin-client';
import type UserRepresentation from '@keycloak/keycloak-admin-client/lib/defs/userRepresentation';
import type GroupRepresentation from '@keycloak/keycloak-admin-client/lib/defs/groupRepresentation';
import type RoleRepresentation from '@keycloak/keycloak-admin-client/lib/defs/roleRepresentation';
import type RealmRepresentation from '@keycloak/keycloak-admin-client/lib/defs/realmRepresentation';
import type ClientRepresentation from '@keycloak/keycloak-admin-client/lib/defs/clientRepresentation';
import type IdentityProviderRepresentation from '@keycloak/keycloak-admin-client/lib/defs/identityProviderRepresentation';
import type ComponentRepresentation from '@keycloak/keycloak-admin-client/lib/defs/componentRepresentation';
import type AuthenticationFlowRepresentation from '@keycloak/keycloak-admin-client/lib/defs/authenticationFlowRepresentation';
import type RequiredActionProviderRepresentation from '@keycloak/keycloak-admin-client/lib/defs/requiredActionProviderRepresentation';
import {
  KeycloakSession,
  KeycloakEvent,
  KeycloakAdminEvent,
  PasswordPolicy,
  OtpPolicy,
  EventConfig,
} from '../types/admin.types';

/**
 * Keycloak Admin Service
 *
 * Provides comprehensive access to Keycloak Admin REST API for:
 * - Realm management
 * - User management
 * - Group management
 * - Role management
 * - Session management
 * - Event viewing
 * - Authentication configuration
 * - Identity providers
 * - User federation
 */
@Injectable()
export class KeycloakAdminService implements OnModuleInit {
  private readonly logger = new Logger(KeycloakAdminService.name);
  private client: KcAdminClient;
  private tokenExpiry: number = 0;
  private readonly tokenRefreshBuffer = 30000; // 30 seconds before expiry

  constructor(private configService: ConfigService) {
    this.client = new KcAdminClient({
      baseUrl: this.configService.get<string>('KEYCLOAK_URL'),
      realmName: 'master', // Admin operations use master realm for auth
    });
  }

  async onModuleInit() {
    await this.authenticate();
  }

  /**
   * Authenticate with Keycloak using service account credentials
   */
  private async authenticate(): Promise<void> {
    try {
      // Always authenticate against master realm (admin-cli lives there)
      const currentRealm = this.client.realmName;
      this.client.setConfig({ realmName: 'master' });

      const username = this.configService.get<string>('KEYCLOAK_ADMIN_USERNAME');
      const password = this.configService.get<string>('KEYCLOAK_ADMIN_PASSWORD');
      const clientId = this.configService.get<string>('KEYCLOAK_ADMIN_CLIENT_ID', 'admin-cli');
      const clientSecret = this.configService.get<string>('KEYCLOAK_ADMIN_CLIENT_SECRET');

      // Debug logging
      this.logger.log(`Auth debug - clientId: ${clientId}, hasUsername: ${!!username}, hasPassword: ${!!password}, hasClientSecret: ${!!clientSecret}`);
      this.logger.log(`Auth debug - baseUrl: ${this.client.baseUrl}`);

      try {
        if (clientSecret) {
          // Client credentials flow
          await this.client.auth({
            grantType: 'client_credentials',
            clientId,
            clientSecret,
          });
        } else if (username && password) {
          // Password grant flow
          await this.client.auth({
            grantType: 'password',
            username,
            password,
            clientId,
          });
        } else {
          throw new Error(
            'Either KEYCLOAK_ADMIN_CLIENT_SECRET or KEYCLOAK_ADMIN_USERNAME/PASSWORD must be configured'
          );
        }
      } finally {
        // Restore the previous realm context after authentication
        if (currentRealm && currentRealm !== 'master') {
          this.client.setConfig({ realmName: currentRealm });
        }
      }

      // Set token expiry (default 60 seconds for admin-cli)
      this.tokenExpiry = Date.now() + 55000;
      this.logger.log('Keycloak Admin Client authenticated successfully');
    } catch (error) {
      this.logger.error('Failed to authenticate with Keycloak Admin API', error);
      throw error;
    }
  }

  /**
   * Ensure token is valid, refresh if needed
   */
  private async ensureAuthenticated(): Promise<void> {
    if (Date.now() >= this.tokenExpiry - this.tokenRefreshBuffer) {
      await this.authenticate();
    }
  }

  /**
   * Set the realm context for subsequent operations
   */
  setRealm(realmName: string): void {
    this.client.setConfig({ realmName });
  }

  // =====================================================
  // REALM MANAGEMENT
  // =====================================================

  /**
   * Get all realms
   */
  async getRealms(): Promise<RealmRepresentation[]> {
    await this.ensureAuthenticated();
    return this.client.realms.find();
  }

  /**
   * Get a specific realm by name
   */
  async getRealm(realmName: string): Promise<RealmRepresentation | undefined> {
    await this.ensureAuthenticated();
    return this.client.realms.findOne({ realm: realmName });
  }

  /**
   * Create a new realm
   */
  async createRealm(realm: RealmRepresentation): Promise<void> {
    await this.ensureAuthenticated();
    // Set default token lifespans (2 hours for access token)
    const realmWithDefaults: RealmRepresentation = {
      ...realm,
      accessTokenLifespan: realm.accessTokenLifespan ?? 7200, // 2 hours default
      ssoSessionIdleTimeout: realm.ssoSessionIdleTimeout ?? 1800, // 30 min idle timeout
      ssoSessionMaxLifespan: realm.ssoSessionMaxLifespan ?? 36000, // 10 hours max session
    };
    await this.client.realms.create(realmWithDefaults);
  }

  /**
   * Update a realm
   */
  async updateRealm(realmName: string, realm: Partial<RealmRepresentation>): Promise<void> {
    await this.ensureAuthenticated();
    await this.client.realms.update({ realm: realmName }, { ...realm, realm: realmName });
  }

  /**
   * Delete a realm
   */
  async deleteRealm(realmName: string): Promise<void> {
    await this.ensureAuthenticated();
    await this.client.realms.del({ realm: realmName });
  }

  /**
   * Get realm keys
   */
  async getRealmKeys(realmName: string): Promise<any> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.realms.getKeys({ realm: realmName });
  }

  // =====================================================
  // USER MANAGEMENT
  // =====================================================

  /**
   * Get users with optional filtering
   */
  async getUsers(
    realmName: string,
    options?: {
      search?: string;
      email?: string;
      username?: string;
      firstName?: string;
      lastName?: string;
      enabled?: boolean;
      first?: number;
      max?: number;
    }
  ): Promise<UserRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.users.find(options);
  }

  /**
   * Count users
   */
  async countUsers(realmName: string, options?: { search?: string }): Promise<number> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.users.count(options);
  }

  /**
   * Get a specific user by ID
   */
  async getUser(realmName: string, userId: string): Promise<UserRepresentation | undefined> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.users.findOne({ id: userId });
  }

  /**
   * Create a new user
   */
  async createUser(realmName: string, user: UserRepresentation): Promise<{ id: string }> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.users.create(user);
  }

  /**
   * Update a user
   */
  async updateUser(realmName: string, userId: string, user: Partial<UserRepresentation>): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.users.update({ id: userId }, user);
  }

  /**
   * Delete a user
   */
  async deleteUser(realmName: string, userId: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.users.del({ id: userId });
  }

  /**
   * Reset user password
   */
  async resetPassword(
    realmName: string,
    userId: string,
    password: string,
    temporary: boolean = false
  ): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.users.resetPassword({
      id: userId,
      credential: {
        type: 'password',
        value: password,
        temporary,
      },
    });
  }

  /**
   * Get user credentials
   */
  async getUserCredentials(realmName: string, userId: string): Promise<any[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.users.getCredentials({ id: userId });
  }

  /**
   * Delete user credential
   */
  async deleteUserCredential(realmName: string, userId: string, credentialId: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.users.deleteCredential({ id: userId, credentialId });
  }

  /**
   * Get user role mappings
   */
  async getUserRoleMappings(realmName: string, userId: string): Promise<{
    realmMappings?: RoleRepresentation[];
    clientMappings?: Record<string, { id: string; client: string; mappings: RoleRepresentation[] }>;
  }> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.users.listRoleMappings({ id: userId });
  }

  /**
   * Get effective realm roles for a user (includes direct assignments + inherited through composites/defaults)
   */
  async getEffectiveRealmRoles(realmName: string, userId: string): Promise<RoleRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.users.listCompositeRealmRoleMappings({ id: userId });
  }

  /**
   * Add realm role mappings to user
   */
  async addUserRealmRoles(realmName: string, userId: string, roles: RoleRepresentation[]): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    const roleMappings = roles.filter(r => r.id && r.name).map(r => ({ id: r.id!, name: r.name! }));
    await this.client.users.addRealmRoleMappings({ id: userId, roles: roleMappings });
  }

  /**
   * Remove realm role mappings from user
   */
  async removeUserRealmRoles(realmName: string, userId: string, roles: RoleRepresentation[]): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    const roleMappings = roles.filter(r => r.id && r.name).map(r => ({ id: r.id!, name: r.name! }));
    await this.client.users.delRealmRoleMappings({ id: userId, roles: roleMappings });
  }

  /**
   * Get user groups
   */
  async getUserGroups(realmName: string, userId: string): Promise<GroupRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.users.listGroups({ id: userId });
  }

  /**
   * Add user to group
   */
  async addUserToGroup(realmName: string, userId: string, groupId: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.users.addToGroup({ id: userId, groupId });
  }

  /**
   * Remove user from group
   */
  async removeUserFromGroup(realmName: string, userId: string, groupId: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.users.delFromGroup({ id: userId, groupId });
  }

  /**
   * Get user sessions
   */
  async getUserSessions(realmName: string, userId: string): Promise<KeycloakSession[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.users.listSessions({ id: userId }) as Promise<KeycloakSession[]>;
  }

  /**
   * Logout user (all sessions)
   */
  async logoutUser(realmName: string, userId: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.users.logout({ id: userId });
  }

  /**
   * Get user consents
   */
  async getUserConsents(realmName: string, userId: string): Promise<any[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.users.listConsents({ id: userId });
  }

  /**
   * Revoke user consent
   */
  async revokeUserConsent(realmName: string, userId: string, clientId: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.users.revokeConsent({ id: userId, clientId });
  }

  /**
   * Get user federated identities
   */
  async getUserFederatedIdentities(realmName: string, userId: string): Promise<any[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.users.listFederatedIdentities({ id: userId });
  }

  /**
   * Send verify email
   */
  async sendVerifyEmail(realmName: string, userId: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.users.sendVerifyEmail({ id: userId });
  }

  /**
   * Execute actions email (e.g., update password, verify email)
   */
  async executeActionsEmail(
    realmName: string,
    userId: string,
    actions: string[],
    lifespan?: number
  ): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.users.executeActionsEmail({
      id: userId,
      actions,
      lifespan,
    });
  }

  // =====================================================
  // GROUP MANAGEMENT
  // =====================================================

  /**
   * Get all groups (with optional search)
   */
  async getGroups(
    realmName: string,
    options?: { search?: string; first?: number; max?: number; briefRepresentation?: boolean }
  ): Promise<GroupRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.groups.find(options);
  }

  /**
   * Get a specific group
   */
  async getGroup(realmName: string, groupId: string): Promise<GroupRepresentation | undefined> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.groups.findOne({ id: groupId });
  }

  /**
   * Create a group
   */
  async createGroup(realmName: string, group: GroupRepresentation): Promise<{ id: string }> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.groups.create(group);
  }

  /**
   * Update a group
   */
  async updateGroup(realmName: string, groupId: string, group: Partial<GroupRepresentation>): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.groups.update({ id: groupId }, group);
  }

  /**
   * Delete a group
   */
  async deleteGroup(realmName: string, groupId: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.groups.del({ id: groupId });
  }

  /**
   * Get child groups of a parent group
   */
  async getChildGroups(realmName: string, parentGroupId: string): Promise<GroupRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.groups.listSubGroups({ parentId: parentGroupId, briefRepresentation: false });
  }

  /**
   * Get group members
   */
  async getGroupMembers(
    realmName: string,
    groupId: string,
    options?: { first?: number; max?: number }
  ): Promise<UserRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.groups.listMembers({ id: groupId, ...options });
  }

  /**
   * Get group role mappings
   */
  async getGroupRoleMappings(realmName: string, groupId: string): Promise<{
    realmMappings?: RoleRepresentation[];
    clientMappings?: Record<string, { id: string; client: string; mappings: RoleRepresentation[] }>;
  }> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.groups.listRoleMappings({ id: groupId });
  }

  /**
   * Add realm role mappings to group
   */
  async addGroupRealmRoles(realmName: string, groupId: string, roles: RoleRepresentation[]): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    const roleMappings = roles.filter(r => r.id && r.name).map(r => ({ id: r.id!, name: r.name! }));
    await this.client.groups.addRealmRoleMappings({ id: groupId, roles: roleMappings });
  }

  /**
   * Remove realm role mappings from group
   */
  async removeGroupRealmRoles(realmName: string, groupId: string, roles: RoleRepresentation[]): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    const roleMappings = roles.filter(r => r.id && r.name).map(r => ({ id: r.id!, name: r.name! }));
    await this.client.groups.delRealmRoleMappings({ id: groupId, roles: roleMappings });
  }

  /**
   * Create child group
   */
  async createChildGroup(realmName: string, parentGroupId: string, group: GroupRepresentation): Promise<{ id: string }> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.groups.createChildGroup({ id: parentGroupId }, group);
  }

  // =====================================================
  // ROLE MANAGEMENT
  // =====================================================

  /**
   * Get all realm roles
   */
  async getRealmRoles(
    realmName: string,
    options?: { search?: string; first?: number; max?: number; briefRepresentation?: boolean }
  ): Promise<RoleRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.roles.find(options);
  }

  /**
   * Get a specific realm role
   */
  async getRealmRole(realmName: string, roleName: string): Promise<RoleRepresentation | undefined> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.roles.findOneByName({ name: roleName });
  }

  /**
   * Create a realm role
   */
  async createRealmRole(realmName: string, role: RoleRepresentation): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.roles.create(role);
  }

  /**
   * Update a realm role
   */
  async updateRealmRole(realmName: string, roleName: string, role: Partial<RoleRepresentation>): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.roles.updateByName({ name: roleName }, role);
  }

  /**
   * Delete a realm role
   */
  async deleteRealmRole(realmName: string, roleName: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.roles.delByName({ name: roleName });
  }

  /**
   * Get users with a specific role
   */
  async getUsersWithRole(
    realmName: string,
    roleName: string,
    options?: { first?: number; max?: number }
  ): Promise<UserRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.roles.findUsersWithRole({ name: roleName, ...options });
  }

  /**
   * Get composite roles for a role
   */
  async getCompositeRoles(realmName: string, roleName: string): Promise<RoleRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    const role = await this.client.roles.findOneByName({ name: roleName });
    if (!role?.id) return [];
    return this.client.roles.getCompositeRoles({ id: role.id });
  }

  /**
   * Add composite roles to a role
   */
  async addCompositeRoles(realmName: string, roleName: string, roles: RoleRepresentation[]): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    const role = await this.client.roles.findOneByName({ name: roleName });
    if (role?.id) {
      await this.client.roles.createComposite({ roleId: role.id }, roles);
    }
  }

  /**
   * Remove composite roles from a role
   */
  async removeCompositeRoles(realmName: string, roleName: string, roles: RoleRepresentation[]): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    const role = await this.client.roles.findOneByName({ name: roleName });
    if (role?.id) {
      await this.client.roles.delCompositeRoles({ id: role.id }, roles);
    }
  }

  // =====================================================
  // SESSION MANAGEMENT
  // =====================================================

  /**
   * Get active sessions for a realm
   */
  async getRealmSessions(realmName: string): Promise<KeycloakSession[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);

    // Get all clients to fetch their sessions
    const clients = await this.client.clients.find({ realm: realmName });
    const allSessions: KeycloakSession[] = [];
    const seenSessionIds = new Set<string>();

    // Fetch sessions for each client
    for (const client of clients) {
      if (!client.id) continue;
      try {
        const sessions = await this.client.clients.listSessions({ id: client.id, max: 100 });
        for (const session of sessions) {
          // Avoid duplicate sessions (same user might have sessions across multiple clients)
          if (session.id && !seenSessionIds.has(session.id)) {
            seenSessionIds.add(session.id);
            allSessions.push(session as KeycloakSession);
          }
        }
      } catch {
        // Some clients may not support sessions, skip them
      }
    }

    return allSessions;
  }

  /**
   * Get sessions by client
   */
  async getClientSessions(
    realmName: string,
    clientId: string,
    options?: { first?: number; max?: number }
  ): Promise<KeycloakSession[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.clients.listSessions({ id: clientId, ...options }) as Promise<KeycloakSession[]>;
  }

  /**
   * Logout all sessions in realm
   */
  async logoutAllSessions(realmName: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.realms.logoutAll({ realm: realmName });
  }

  /**
   * Delete a specific session
   */
  async deleteSession(realmName: string, sessionId: string, isOffline = false): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.realms.deleteSession({ realm: realmName, session: sessionId, isOffline });
  }

  /**
   * Push not-before revocation policy
   */
  async pushRevocation(realmName: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.realms.pushRevocation({ realm: realmName });
  }

  // =====================================================
  // EVENTS
  // =====================================================

  /**
   * Get user events
   */
  async getUserEvents(
    realmName: string,
    options?: {
      type?: string;
      client?: string;
      user?: string;
      dateFrom?: string;
      dateTo?: string;
      first?: number;
      max?: number;
    }
  ): Promise<KeycloakEvent[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    const queryOptions: any = { realm: realmName };
    if (options?.type) queryOptions.type = options.type;
    if (options?.client) queryOptions.client = options.client;
    if (options?.user) queryOptions.user = options.user;
    if (options?.dateFrom) queryOptions.dateFrom = options.dateFrom;
    if (options?.dateTo) queryOptions.dateTo = options.dateTo;
    if (options?.first !== undefined) queryOptions.first = options.first;
    if (options?.max !== undefined) queryOptions.max = options.max;
    return this.client.realms.findEvents(queryOptions) as Promise<KeycloakEvent[]>;
  }

  /**
   * Get admin events
   */
  async getAdminEvents(
    realmName: string,
    options?: {
      operationTypes?: string;
      resourceTypes?: string;
      authClient?: string;
      authUser?: string;
      authRealm?: string;
      dateFrom?: string;
      dateTo?: string;
      first?: number;
      max?: number;
    }
  ): Promise<KeycloakAdminEvent[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    const queryOptions: any = { realm: realmName };
    if (options?.operationTypes) queryOptions.operationTypes = options.operationTypes;
    if (options?.resourceTypes) queryOptions.resourceTypes = options.resourceTypes;
    if (options?.authClient) queryOptions.authClient = options.authClient;
    if (options?.authUser) queryOptions.authUser = options.authUser;
    if (options?.authRealm) queryOptions.authRealm = options.authRealm;
    if (options?.dateFrom) queryOptions.dateFrom = new Date(options.dateFrom);
    if (options?.dateTo) queryOptions.dateTo = new Date(options.dateTo);
    if (options?.first !== undefined) queryOptions.first = options.first;
    if (options?.max !== undefined) queryOptions.max = options.max;
    return this.client.realms.findAdminEvents(queryOptions) as Promise<KeycloakAdminEvent[]>;
  }

  /**
   * Get event configuration
   */
  async getEventConfig(realmName: string): Promise<EventConfig> {
    await this.ensureAuthenticated();
    const realm = await this.client.realms.findOne({ realm: realmName });
    return {
      eventsEnabled: realm?.eventsEnabled,
      eventsExpiration: realm?.eventsExpiration,
      eventsListeners: realm?.eventsListeners,
      enabledEventTypes: realm?.enabledEventTypes,
      adminEventsEnabled: realm?.adminEventsEnabled,
      adminEventsDetailsEnabled: realm?.adminEventsDetailsEnabled,
    };
  }

  /**
   * Update event configuration
   */
  async updateEventConfig(realmName: string, config: EventConfig): Promise<void> {
    await this.ensureAuthenticated();
    await this.client.realms.update({ realm: realmName }, { ...config, realm: realmName });
  }

  /**
   * Clear user events
   */
  async clearUserEvents(realmName: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.realms.clearEvents({ realm: realmName });
  }

  /**
   * Clear admin events
   */
  async clearAdminEvents(realmName: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.realms.clearAdminEvents({ realm: realmName });
  }

  // =====================================================
  // AUTHENTICATION CONFIGURATION
  // =====================================================

  /**
   * Get authentication flows
   */
  async getAuthFlows(realmName: string): Promise<AuthenticationFlowRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.authenticationManagement.getFlows();
  }

  /**
   * Get authentication flow by alias
   */
  async getAuthFlow(realmName: string, flowAlias: string): Promise<AuthenticationFlowRepresentation | undefined> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    const flows = await this.client.authenticationManagement.getFlows();
    return flows.find((f) => f.alias === flowAlias);
  }

  /**
   * Get required actions
   */
  async getRequiredActions(realmName: string): Promise<RequiredActionProviderRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.authenticationManagement.getRequiredActions();
  }

  /**
   * Update required action
   */
  async updateRequiredAction(
    realmName: string,
    alias: string,
    action: Partial<RequiredActionProviderRepresentation>
  ): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.authenticationManagement.updateRequiredAction({ alias }, action);
  }

  /**
   * Get password policy
   */
  async getPasswordPolicy(realmName: string): Promise<PasswordPolicy> {
    await this.ensureAuthenticated();
    const realm = await this.client.realms.findOne({ realm: realmName });
    const policy = realm?.passwordPolicy || '';

    // Parse password policy string (e.g., "length(8) and digits(1)")
    const parsed: PasswordPolicy['parsed'] = {};
    if (policy) {
      const lengthMatch = policy.match(/length\((\d+)\)/);
      if (lengthMatch) parsed.length = parseInt(lengthMatch[1], 10);

      const digitsMatch = policy.match(/digits\((\d+)\)/);
      if (digitsMatch) parsed.digits = parseInt(digitsMatch[1], 10);

      const upperMatch = policy.match(/upperCase\((\d+)\)/);
      if (upperMatch) parsed.upperCase = parseInt(upperMatch[1], 10);

      const lowerMatch = policy.match(/lowerCase\((\d+)\)/);
      if (lowerMatch) parsed.lowerCase = parseInt(lowerMatch[1], 10);

      const specialMatch = policy.match(/specialChars\((\d+)\)/);
      if (specialMatch) parsed.specialChars = parseInt(specialMatch[1], 10);

      if (policy.includes('notUsername')) parsed.notUsername = true;
      if (policy.includes('notEmail')) parsed.notEmail = true;

      const historyMatch = policy.match(/passwordHistory\((\d+)\)/);
      if (historyMatch) parsed.passwordHistory = parseInt(historyMatch[1], 10);

      const hashMatch = policy.match(/hashIterations\((\d+)\)/);
      if (hashMatch) parsed.hashIterations = parseInt(hashMatch[1], 10);

      const expireMatch = policy.match(/forceExpiredPasswordChange\((\d+)\)/);
      if (expireMatch) parsed.forceExpiredPasswordChange = parseInt(expireMatch[1], 10);

      const ageMatch = policy.match(/maxAuthAge\((\d+)\)/);
      if (ageMatch) parsed.maxAuthAge = parseInt(ageMatch[1], 10);
    }

    return { policy, parsed };
  }

  /**
   * Update password policy
   */
  async updatePasswordPolicy(realmName: string, policy: string): Promise<void> {
    await this.ensureAuthenticated();
    await this.client.realms.update({ realm: realmName }, { passwordPolicy: policy, realm: realmName });
  }

  /**
   * Get OTP policy
   */
  async getOtpPolicy(realmName: string): Promise<OtpPolicy> {
    await this.ensureAuthenticated();
    const realm = await this.client.realms.findOne({ realm: realmName });
    return {
      type: realm?.otpPolicyType,
      algorithm: realm?.otpPolicyAlgorithm,
      initialCounter: realm?.otpPolicyInitialCounter,
      digits: realm?.otpPolicyDigits,
      lookAheadWindow: realm?.otpPolicyLookAheadWindow,
      period: realm?.otpPolicyPeriod,
      codeReusable: realm?.otpPolicyCodeReusable,
    };
  }

  /**
   * Update OTP policy
   */
  async updateOtpPolicy(realmName: string, policy: OtpPolicy): Promise<void> {
    await this.ensureAuthenticated();
    await this.client.realms.update(
      { realm: realmName },
      {
        realm: realmName,
        otpPolicyType: policy.type,
        otpPolicyAlgorithm: policy.algorithm,
        otpPolicyInitialCounter: policy.initialCounter,
        otpPolicyDigits: policy.digits,
        otpPolicyLookAheadWindow: policy.lookAheadWindow,
        otpPolicyPeriod: policy.period,
        otpPolicyCodeReusable: policy.codeReusable,
      }
    );
  }

  // =====================================================
  // IDENTITY PROVIDERS
  // =====================================================

  /**
   * Get identity providers
   */
  async getIdentityProviders(realmName: string): Promise<IdentityProviderRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.identityProviders.find();
  }

  /**
   * Get identity provider by alias
   */
  async getIdentityProvider(realmName: string, alias: string): Promise<IdentityProviderRepresentation | undefined> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.identityProviders.findOne({ alias });
  }

  /**
   * Create identity provider
   */
  async createIdentityProvider(realmName: string, idp: IdentityProviderRepresentation): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.identityProviders.create(idp);
  }

  /**
   * Update identity provider
   */
  async updateIdentityProvider(
    realmName: string,
    alias: string,
    idp: Partial<IdentityProviderRepresentation>
  ): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.identityProviders.update({ alias }, idp);
  }

  /**
   * Delete identity provider
   */
  async deleteIdentityProvider(realmName: string, alias: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.identityProviders.del({ alias });
  }

  /**
   * Get identity provider mappers
   */
  async getIdentityProviderMappers(realmName: string, alias: string): Promise<any[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.identityProviders.findMappers({ alias });
  }

  // =====================================================
  // USER FEDERATION
  // =====================================================

  /**
   * Get user federation providers (components of type user-federation)
   */
  async getUserFederationProviders(realmName: string): Promise<ComponentRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.components.find({
      type: 'org.keycloak.storage.UserStorageProvider',
    });
  }

  /**
   * Get user federation provider by ID
   */
  async getUserFederationProvider(realmName: string, id: string): Promise<ComponentRepresentation | undefined> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.components.findOne({ id });
  }

  /**
   * Create user federation provider
   */
  async createUserFederationProvider(realmName: string, component: ComponentRepresentation): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.components.create(component);
  }

  /**
   * Update user federation provider
   */
  async updateUserFederationProvider(
    realmName: string,
    id: string,
    component: Partial<ComponentRepresentation>
  ): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.components.update({ id }, component);
  }

  /**
   * Delete user federation provider
   */
  async deleteUserFederationProvider(realmName: string, id: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.components.del({ id });
  }

  /**
   * Trigger user federation sync
   */
  async syncUserFederationProvider(
    realmName: string,
    id: string,
    action: 'triggerFullSync' | 'triggerChangedUsersSync' = 'triggerChangedUsersSync'
  ): Promise<any> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    // Use the REST API directly for sync operation
    const baseUrl = this.configService.get<string>('KEYCLOAK_URL');
    const url = `${baseUrl}/admin/realms/${realmName}/user-storage/${id}/sync?action=${action}`;

    // Get access token from client
    const accessToken = await this.getAccessToken();

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to sync federation provider: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Get access token (for direct API calls)
   */
  private async getAccessToken(): Promise<string> {
    await this.ensureAuthenticated();
    return (this.client as any).accessToken;
  }

  // =====================================================
  // CLIENTS (Reference for future expansion)
  // =====================================================

  /**
   * Get clients
   */
  async getClients(realmName: string, options?: { clientId?: string; search?: boolean }): Promise<ClientRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.clients.find(options);
  }

  /**
   * Get client by ID
   */
  async getClient(realmName: string, id: string): Promise<ClientRepresentation | undefined> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.clients.findOne({ id });
  }

  /**
   * Create a client with service account enabled
   * Used for endpoint services to have dedicated credentials
   */
  async createServiceAccountClient(
    realmName: string,
    clientId: string,
    name: string,
    description?: string
  ): Promise<{ id: string; secret: string }> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);

    // Create client with service account enabled
    const clientConfig: ClientRepresentation = {
      clientId,
      name,
      description,
      enabled: true,
      protocol: 'openid-connect',
      publicClient: false,
      serviceAccountsEnabled: true,
      standardFlowEnabled: false,
      directAccessGrantsEnabled: false,
      authorizationServicesEnabled: false,
    };

    await this.client.clients.create(clientConfig);

    // Find the created client to get its ID
    const clients = await this.client.clients.find({ clientId });
    const createdClient = clients.find(c => c.clientId === clientId);

    if (!createdClient?.id) {
      throw new Error(`Failed to find created client ${clientId}`);
    }

    // Get the client secret
    const credentials = await this.client.clients.getClientSecret({ id: createdClient.id });

    if (!credentials?.value) {
      throw new Error(`Failed to get client secret for ${clientId}`);
    }

    this.logger.log(`Created service account client ${clientId} in realm ${realmName}`);

    return {
      id: createdClient.id,
      secret: credentials.value,
    };
  }

  /**
   * Regenerate client secret
   */
  async regenerateClientSecret(realmName: string, clientKeycloakId: string): Promise<string> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);

    const credentials = await this.client.clients.generateNewClientSecret({ id: clientKeycloakId });

    if (!credentials?.value) {
      throw new Error(`Failed to regenerate client secret for ${clientKeycloakId}`);
    }

    this.logger.log(`Regenerated client secret for client ${clientKeycloakId} in realm ${realmName}`);

    return credentials.value;
  }

  /**
   * Delete a client
   */
  async deleteClient(realmName: string, clientKeycloakId: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);

    await this.client.clients.del({ id: clientKeycloakId });
    this.logger.log(`Deleted client ${clientKeycloakId} from realm ${realmName}`);
  }

  /**
   * Get service account user for a client
   * Returns the user associated with the client's service account
   */
  async getServiceAccountUser(realmName: string, clientKeycloakId: string): Promise<UserRepresentation> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);

    const user = await this.client.clients.getServiceAccountUser({ id: clientKeycloakId });

    if (!user) {
      throw new Error(`Failed to get service account user for client ${clientKeycloakId}`);
    }

    return user;
  }

  /**
   * Add realm role mappings to a service account
   * First gets the service account user, then adds realm roles to it
   */
  async addServiceAccountRealmRoles(
    realmName: string,
    clientKeycloakId: string,
    roles: RoleRepresentation[]
  ): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);

    // Get the service account user
    const serviceAccountUser = await this.getServiceAccountUser(realmName, clientKeycloakId);

    if (!serviceAccountUser.id) {
      throw new Error(`Service account user has no ID for client ${clientKeycloakId}`);
    }

    // Add realm roles to the service account user
    await this.addUserRealmRoles(realmName, serviceAccountUser.id, roles);

    this.logger.log(
      `Added ${roles.length} realm role(s) to service account for client ${clientKeycloakId} in realm ${realmName}`
    );
  }

  /**
   * Get available realm roles for a user (roles not yet assigned)
   */
  async getAvailableRealmRolesForUser(realmName: string, userId: string): Promise<RoleRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.users.listAvailableRealmRoleMappings({ id: userId });
  }

  /**
   * Get available realm roles for a group (roles not yet assigned)
   */
  async getAvailableRealmRolesForGroup(realmName: string, groupId: string): Promise<RoleRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.groups.listAvailableRealmRoleMappings({ id: groupId });
  }

  // =====================================================
  // ADDITIONAL CLIENT METHODS
  // =====================================================

  /**
   * Create a client
   */
  async createClient(realmName: string, client: ClientRepresentation): Promise<{ id: string }> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.clients.create(client);
    // Find the created client to return its ID
    const clients = await this.client.clients.find({ clientId: client.clientId });
    const created = clients.find(c => c.clientId === client.clientId);
    if (!created?.id) throw new Error('Failed to find created client');
    return { id: created.id };
  }

  /**
   * Update a client
   */
  async updateClient(realmName: string, id: string, client: Partial<ClientRepresentation>): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.clients.update({ id }, client);
  }

  /**
   * Get client secret
   */
  async getClientSecret(realmName: string, id: string): Promise<string | undefined> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    const credentials = await this.client.clients.getClientSecret({ id });
    return credentials?.value;
  }

  /**
   * Get client roles
   */
  async getClientRoles(realmName: string, clientId: string): Promise<RoleRepresentation[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.clients.listRoles({ id: clientId });
  }

  /**
   * Create a client role
   */
  async createClientRole(realmName: string, clientId: string, role: RoleRepresentation): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.clients.createRole({ id: clientId, name: role.name! });
  }

  // =====================================================
  // CLIENT SCOPE METHODS
  // =====================================================

  /**
   * Get all client scopes
   */
  async getClientScopes(realmName: string): Promise<any[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.clientScopes.find();
  }

  /**
   * Get client scope by ID
   */
  async getClientScope(realmName: string, id: string): Promise<any> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.clientScopes.findOne({ id });
  }

  /**
   * Create client scope
   */
  async createClientScope(realmName: string, scope: any): Promise<{ id: string }> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.clientScopes.create(scope);
  }

  /**
   * Update client scope
   */
  async updateClientScope(realmName: string, id: string, scope: any): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.clientScopes.update({ id }, scope);
  }

  /**
   * Delete client scope
   */
  async deleteClientScope(realmName: string, id: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.clientScopes.del({ id });
  }

  // =====================================================
  // ADDITIONAL AUTHENTICATION FLOW METHODS
  // =====================================================

  /**
   * Create authentication flow
   */
  async createAuthFlow(realmName: string, flow: AuthenticationFlowRepresentation): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.authenticationManagement.createFlow(flow);
  }

  /**
   * Copy/duplicate authentication flow
   */
  async copyAuthFlow(realmName: string, flowAlias: string, newName: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.authenticationManagement.copyFlow({ flow: flowAlias, newName });
  }

  /**
   * Delete authentication flow
   */
  async deleteAuthFlow(realmName: string, flowId: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.authenticationManagement.deleteFlow({ flowId });
  }

  /**
   * Get flow executions
   */
  async getFlowExecutions(realmName: string, flowAlias: string): Promise<any[]> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    return this.client.authenticationManagement.getExecutions({ flow: flowAlias });
  }

  /**
   * Add execution to flow
   */
  async addFlowExecution(realmName: string, flowAlias: string, provider: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.authenticationManagement.addExecution({ flow: flowAlias }, { providerId: provider });
  }

  /**
   * Update flow execution
   */
  async updateFlowExecution(realmName: string, execution: any): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.authenticationManagement.updateExecution({ flow: execution.parentFlow }, execution);
  }

  /**
   * Delete flow execution
   */
  async deleteFlowExecution(realmName: string, executionId: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.authenticationManagement.delExecution({ id: executionId });
  }

  /**
   * Raise execution priority
   */
  async raiseExecutionPriority(realmName: string, executionId: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.authenticationManagement.raisePriorityExecution({ id: executionId });
  }

  /**
   * Lower execution priority
   */
  async lowerExecutionPriority(realmName: string, executionId: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.authenticationManagement.lowerPriorityExecution({ id: executionId });
  }

  /**
   * Raise required action priority
   */
  async raiseRequiredActionPriority(realmName: string, alias: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.authenticationManagement.raiseRequiredActionPriority({ alias });
  }

  /**
   * Lower required action priority
   */
  async lowerRequiredActionPriority(realmName: string, alias: string): Promise<void> {
    await this.ensureAuthenticated();
    this.setRealm(realmName);
    await this.client.authenticationManagement.lowerRequiredActionPriority({ alias });
  }
}
