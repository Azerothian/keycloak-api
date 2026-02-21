# @azerothian/keycloak-api - API Reference

Complete API documentation for the Keycloak authentication and administration module.

## Table of Contents

- [Authentication (@azerothian/keycloak-api/auth)](#authentication)
- [Admin Service (@azerothian/keycloak-api/admin)](#admin-service)
- [Decorators (@azerothian/keycloak-api/decorators)](#decorators)
- [Types (@azerothian/keycloak-api/types)](#types)
- [Testing (@azerothian/keycloak-api/testing)](#testing)

---

## Authentication

### KeycloakStrategy

Passport strategy for multi-realm JWT validation with automatic JWKS key resolution.

```typescript
import { KeycloakStrategy } from '@azerothian/keycloak-api/auth';

@Injectable()
export class KeycloakStrategy extends PassportStrategy(Strategy, 'keycloak')
```

**Configuration:**
- Reads `KEYCLOAK_URL` and `KEYCLOAK_REALM` from environment
- Extracts issuer from JWT to determine realm
- Maintains per-realm JWKS client cache (10-minute TTL)
- Uses RS256 algorithm for token verification

**Methods:**

#### onModuleInit(): Promise<void>

Pre-warms JWKS cache for the primary realm on application startup. Prevents 401 errors when the API restarts with active sessions.

#### validate(payload: KeycloakTokenPayload): Promise<AuthenticatedUser>

Validates JWT payload and transforms it to `AuthenticatedUser` object.

**Returns:**
- `AuthenticatedUser` with extracted user info, roles, and permissions

### JwtAuthGuard

Route guard for JWT authentication. Respects `@Public()` decorator to allow unauthenticated access.

```typescript
import { JwtAuthGuard } from '@azerothian/keycloak-api/auth';

@UseGuards(JwtAuthGuard)
```

**Usage:**
- Apply to controller or method level
- Automatically extracts and validates JWT from `Authorization: Bearer <token>` header
- Routes marked with `@Public()` bypass authentication
- Stores authenticated user in `request.user`

---

## Admin Service

`KeycloakAdminService` provides 100+ methods for managing realms, users, groups, roles, sessions, events, and authentication configuration.

```typescript
import { KeycloakAdminService } from '@azerothian/keycloak-api/admin';

@Injectable()
export class YourService {
  constructor(private kcAdmin: KeycloakAdminService) {}
}
```

**Configuration:**
- Authenticates using service account credentials (client credentials or password grant)
- Automatically refreshes tokens before expiry
- All methods call `ensureAuthenticated()` to maintain valid session

### Realm Management

#### getRealms(): Promise<RealmRepresentation[]>

Get all realms on the Keycloak instance.

**Returns:** Array of realm objects

#### getRealm(realmName: string): Promise<RealmRepresentation | undefined>

Get a specific realm by name.

**Parameters:**
- `realmName` - Realm identifier

**Returns:** Realm object or undefined if not found

#### createRealm(realm: RealmRepresentation): Promise<void>

Create a new realm with default token lifespans.

**Parameters:**
- `realm` - Realm configuration (sets default 2-hour access token, 30-min idle, 10-hour max session)

#### updateRealm(realmName: string, realm: Partial<RealmRepresentation>): Promise<void>

Update realm configuration.

**Parameters:**
- `realmName` - Realm identifier
- `realm` - Partial realm object with fields to update

#### deleteRealm(realmName: string): Promise<void>

Delete a realm.

**Parameters:**
- `realmName` - Realm identifier

#### getRealmKeys(realmName: string): Promise<any>

Get realm signing keys (JWKS).

**Parameters:**
- `realmName` - Realm identifier

**Returns:** JWKS key set

#### setRealm(realmName: string): void

Set the realm context for subsequent operations. Useful when working with multiple realms.

**Parameters:**
- `realmName` - Realm identifier

### User Management

#### getUsers(realmName: string, options?: UserFilterOptions): Promise<UserRepresentation[]>

Get users with optional filtering.

**Parameters:**
- `realmName` - Realm identifier
- `options.search` - Search by username or email
- `options.email` - Filter by email
- `options.username` - Filter by username
- `options.firstName` - Filter by first name
- `options.lastName` - Filter by last name
- `options.enabled` - Filter by enabled status
- `options.first` - Pagination offset
- `options.max` - Pagination limit

**Returns:** Array of user objects

#### countUsers(realmName: string, options?: { search?: string }): Promise<number>

Count users with optional search filter.

**Parameters:**
- `realmName` - Realm identifier
- `options.search` - Search filter

**Returns:** User count

#### getUser(realmName: string, userId: string): Promise<UserRepresentation | undefined>

Get a specific user by ID.

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID (UUID)

**Returns:** User object or undefined if not found

#### createUser(realmName: string, user: UserRepresentation): Promise<{ id: string }>

Create a new user.

**Parameters:**
- `realmName` - Realm identifier
- `user` - User object with username, email, enabled status, etc.

**Returns:** Created user ID

#### updateUser(realmName: string, userId: string, user: Partial<UserRepresentation>): Promise<void>

Update user information.

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID
- `user` - Partial user object with fields to update

#### deleteUser(realmName: string, userId: string): Promise<void>

Delete a user.

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID

#### resetPassword(realmName: string, userId: string, password: string, temporary?: boolean): Promise<void>

Reset user password.

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID
- `password` - New password
- `temporary` - If true, user must change password on next login (default: false)

#### getUserCredentials(realmName: string, userId: string): Promise<any[]>

Get user credentials (passwords, OTP, etc.).

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID

**Returns:** Array of credential objects

#### deleteUserCredential(realmName: string, userId: string, credentialId: string): Promise<void>

Delete a user credential.

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID
- `credentialId` - Credential ID

#### getUserRoleMappings(realmName: string, userId: string): Promise<RoleMappings>

Get all role mappings (realm and client) for a user.

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID

**Returns:** Object with `realmMappings` and `clientMappings`

#### getEffectiveRealmRoles(realmName: string, userId: string): Promise<RoleRepresentation[]>

Get effective realm roles (includes direct assignments and inherited from composites/defaults).

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID

**Returns:** Array of role objects

#### addUserRealmRoles(realmName: string, userId: string, roles: RoleRepresentation[]): Promise<void>

Add realm roles to a user.

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID
- `roles` - Array of roles with `id` and `name`

#### removeUserRealmRoles(realmName: string, userId: string, roles: RoleRepresentation[]): Promise<void>

Remove realm roles from a user.

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID
- `roles` - Array of roles with `id` and `name`

#### getUserGroups(realmName: string, userId: string): Promise<GroupRepresentation[]>

Get groups a user belongs to.

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID

**Returns:** Array of group objects

#### addUserToGroup(realmName: string, userId: string, groupId: string): Promise<void>

Add user to a group.

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID
- `groupId` - Group ID

#### removeUserFromGroup(realmName: string, userId: string, groupId: string): Promise<void>

Remove user from a group.

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID
- `groupId` - Group ID

#### getUserSessions(realmName: string, userId: string): Promise<KeycloakSession[]>

Get active sessions for a user.

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID

**Returns:** Array of session objects

#### logoutUser(realmName: string, userId: string): Promise<void>

Logout user from all sessions.

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID

#### getUserConsents(realmName: string, userId: string): Promise<any[]>

Get user consents (OAuth client permissions).

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID

**Returns:** Array of consent objects

#### revokeUserConsent(realmName: string, userId: string, clientId: string): Promise<void>

Revoke user consent for a client.

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID
- `clientId` - Client ID

#### getUserFederatedIdentities(realmName: string, userId: string): Promise<any[]>

Get federated identities linked to user (e.g., social logins).

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID

**Returns:** Array of federated identity objects

#### sendVerifyEmail(realmName: string, userId: string): Promise<void>

Send email verification link to user.

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID

#### executeActionsEmail(realmName: string, userId: string, actions: string[], lifespan?: number): Promise<void>

Send action-required email (update password, verify email, etc.).

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID
- `actions` - Array of actions (e.g., `['UPDATE_PASSWORD', 'VERIFY_EMAIL']`)
- `lifespan` - Link validity in seconds (default: realm default)

#### getAvailableRealmRolesForUser(realmName: string, userId: string): Promise<RoleRepresentation[]>

Get realm roles not yet assigned to a user.

**Parameters:**
- `realmName` - Realm identifier
- `userId` - User ID

**Returns:** Array of available role objects

### Group Management

#### getGroups(realmName: string, options?: { search?: string; first?: number; max?: number; briefRepresentation?: boolean }): Promise<GroupRepresentation[]>

Get all groups with optional search.

**Parameters:**
- `realmName` - Realm identifier
- `options.search` - Search by group name
- `options.first` - Pagination offset
- `options.max` - Pagination limit
- `options.briefRepresentation` - Return minimal data

**Returns:** Array of group objects

#### getGroup(realmName: string, groupId: string): Promise<GroupRepresentation | undefined>

Get a specific group.

**Parameters:**
- `realmName` - Realm identifier
- `groupId` - Group ID

**Returns:** Group object or undefined if not found

#### createGroup(realmName: string, group: GroupRepresentation): Promise<{ id: string }>

Create a new group.

**Parameters:**
- `realmName` - Realm identifier
- `group` - Group object with name, description, etc.

**Returns:** Created group ID

#### updateGroup(realmName: string, groupId: string, group: Partial<GroupRepresentation>): Promise<void>

Update group information.

**Parameters:**
- `realmName` - Realm identifier
- `groupId` - Group ID
- `group` - Partial group object

#### deleteGroup(realmName: string, groupId: string): Promise<void>

Delete a group.

**Parameters:**
- `realmName` - Realm identifier
- `groupId` - Group ID

#### getChildGroups(realmName: string, parentGroupId: string): Promise<GroupRepresentation[]>

Get subgroups of a parent group.

**Parameters:**
- `realmName` - Realm identifier
- `parentGroupId` - Parent group ID

**Returns:** Array of child group objects

#### getGroupMembers(realmName: string, groupId: string, options?: { first?: number; max?: number }): Promise<UserRepresentation[]>

Get members of a group.

**Parameters:**
- `realmName` - Realm identifier
- `groupId` - Group ID
- `options.first` - Pagination offset
- `options.max` - Pagination limit

**Returns:** Array of user objects

#### getGroupRoleMappings(realmName: string, groupId: string): Promise<RoleMappings>

Get role mappings for a group.

**Parameters:**
- `realmName` - Realm identifier
- `groupId` - Group ID

**Returns:** Object with realm and client role mappings

#### addGroupRealmRoles(realmName: string, groupId: string, roles: RoleRepresentation[]): Promise<void>

Add realm roles to a group.

**Parameters:**
- `realmName` - Realm identifier
- `groupId` - Group ID
- `roles` - Array of roles

#### removeGroupRealmRoles(realmName: string, groupId: string, roles: RoleRepresentation[]): Promise<void>

Remove realm roles from a group.

**Parameters:**
- `realmName` - Realm identifier
- `groupId` - Group ID
- `roles` - Array of roles

#### createChildGroup(realmName: string, parentGroupId: string, group: GroupRepresentation): Promise<{ id: string }>

Create a subgroup under a parent group.

**Parameters:**
- `realmName` - Realm identifier
- `parentGroupId` - Parent group ID
- `group` - Child group object

**Returns:** Created group ID

#### getAvailableRealmRolesForGroup(realmName: string, groupId: string): Promise<RoleRepresentation[]>

Get realm roles not yet assigned to a group.

**Parameters:**
- `realmName` - Realm identifier
- `groupId` - Group ID

**Returns:** Array of available roles

### Role Management

#### getRealmRoles(realmName: string, options?: { search?: string; first?: number; max?: number; briefRepresentation?: boolean }): Promise<RoleRepresentation[]>

Get all realm roles.

**Parameters:**
- `realmName` - Realm identifier
- `options.search` - Search by role name
- `options.first` - Pagination offset
- `options.max` - Pagination limit

**Returns:** Array of role objects

#### getRealmRole(realmName: string, roleName: string): Promise<RoleRepresentation | undefined>

Get a specific realm role.

**Parameters:**
- `realmName` - Realm identifier
- `roleName` - Role name

**Returns:** Role object or undefined if not found

#### createRealmRole(realmName: string, role: RoleRepresentation): Promise<void>

Create a new realm role.

**Parameters:**
- `realmName` - Realm identifier
- `role` - Role object with name, description, etc.

#### updateRealmRole(realmName: string, roleName: string, role: Partial<RoleRepresentation>): Promise<void>

Update a realm role.

**Parameters:**
- `realmName` - Realm identifier
- `roleName` - Role name
- `role` - Partial role object

#### deleteRealmRole(realmName: string, roleName: string): Promise<void>

Delete a realm role.

**Parameters:**
- `realmName` - Realm identifier
- `roleName` - Role name

#### getUsersWithRole(realmName: string, roleName: string, options?: { first?: number; max?: number }): Promise<UserRepresentation[]>

Get all users with a specific role.

**Parameters:**
- `realmName` - Realm identifier
- `roleName` - Role name
- `options.first` - Pagination offset
- `options.max` - Pagination limit

**Returns:** Array of user objects

#### getCompositeRoles(realmName: string, roleName: string): Promise<RoleRepresentation[]>

Get composite roles (roles that contain this role).

**Parameters:**
- `realmName` - Realm identifier
- `roleName` - Role name

**Returns:** Array of composite role objects

#### addCompositeRoles(realmName: string, roleName: string, roles: RoleRepresentation[]): Promise<void>

Add composite roles to a role.

**Parameters:**
- `realmName` - Realm identifier
- `roleName` - Parent role name
- `roles` - Array of roles to include in the composite

#### removeCompositeRoles(realmName: string, roleName: string, roles: RoleRepresentation[]): Promise<void>

Remove composite roles from a role.

**Parameters:**
- `realmName` - Realm identifier
- `roleName` - Parent role name
- `roles` - Array of roles to remove from the composite

### Session Management

#### getRealmSessions(realmName: string): Promise<KeycloakSession[]>

Get all active sessions in a realm across all clients.

**Parameters:**
- `realmName` - Realm identifier

**Returns:** Array of session objects

#### getClientSessions(realmName: string, clientId: string, options?: { first?: number; max?: number }): Promise<KeycloakSession[]>

Get active sessions for a specific client.

**Parameters:**
- `realmName` - Realm identifier
- `clientId` - Client ID (Keycloak UUID)
- `options.first` - Pagination offset
- `options.max` - Pagination limit

**Returns:** Array of session objects

#### logoutAllSessions(realmName: string): Promise<void>

Logout all sessions in a realm.

**Parameters:**
- `realmName` - Realm identifier

#### deleteSession(realmName: string, sessionId: string, isOffline?: boolean): Promise<void>

Delete a specific session.

**Parameters:**
- `realmName` - Realm identifier
- `sessionId` - Session ID
- `isOffline` - If true, delete offline session (default: false)

#### pushRevocation(realmName: string): Promise<void>

Push not-before revocation policy to all clients in realm.

**Parameters:**
- `realmName` - Realm identifier

### Events

#### getUserEvents(realmName: string, options?: EventFilterOptions): Promise<KeycloakEvent[]>

Get user events (login, registration, etc.).

**Parameters:**
- `realmName` - Realm identifier
- `options.type` - Filter by event type
- `options.client` - Filter by client
- `options.user` - Filter by user ID
- `options.dateFrom` - Filter from date (ISO string)
- `options.dateTo` - Filter to date (ISO string)
- `options.first` - Pagination offset
- `options.max` - Pagination limit

**Returns:** Array of event objects

#### getAdminEvents(realmName: string, options?: AdminEventFilterOptions): Promise<KeycloakAdminEvent[]>

Get admin events (user/role creation, configuration changes, etc.).

**Parameters:**
- `realmName` - Realm identifier
- `options.operationTypes` - Filter by operation (CREATE, UPDATE, DELETE)
- `options.resourceTypes` - Filter by resource (USER, CLIENT, ROLE)
- `options.authClient` - Filter by admin client
- `options.authUser` - Filter by admin user
- `options.authRealm` - Filter by admin realm
- `options.dateFrom` - Filter from date (ISO string)
- `options.dateTo` - Filter to date (ISO string)
- `options.first` - Pagination offset
- `options.max` - Pagination limit

**Returns:** Array of admin event objects

#### getEventConfig(realmName: string): Promise<EventConfig>

Get event configuration for a realm.

**Parameters:**
- `realmName` - Realm identifier

**Returns:** Event configuration object with enabled flags and expiration

#### updateEventConfig(realmName: string, config: EventConfig): Promise<void>

Update event configuration.

**Parameters:**
- `realmName` - Realm identifier
- `config` - Event configuration to apply

#### clearUserEvents(realmName: string): Promise<void>

Clear all user events from a realm.

**Parameters:**
- `realmName` - Realm identifier

#### clearAdminEvents(realmName: string): Promise<void>

Clear all admin events from a realm.

**Parameters:**
- `realmName` - Realm identifier

### Authentication Configuration

#### getAuthFlows(realmName: string): Promise<AuthenticationFlowRepresentation[]>

Get all authentication flows in a realm.

**Parameters:**
- `realmName` - Realm identifier

**Returns:** Array of authentication flow objects

#### getAuthFlow(realmName: string, flowAlias: string): Promise<AuthenticationFlowRepresentation | undefined>

Get a specific authentication flow.

**Parameters:**
- `realmName` - Realm identifier
- `flowAlias` - Flow alias/name

**Returns:** Authentication flow object or undefined if not found

#### getRequiredActions(realmName: string): Promise<RequiredActionProviderRepresentation[]>

Get all required actions (e.g., verify email, update password).

**Parameters:**
- `realmName` - Realm identifier

**Returns:** Array of required action objects

#### updateRequiredAction(realmName: string, alias: string, action: Partial<RequiredActionProviderRepresentation>): Promise<void>

Update a required action.

**Parameters:**
- `realmName` - Realm identifier
- `alias` - Required action alias
- `action` - Partial required action object

#### getPasswordPolicy(realmName: string): Promise<PasswordPolicy>

Get password policy for a realm with parsed constraints.

**Parameters:**
- `realmName` - Realm identifier

**Returns:** Object with raw policy string and parsed constraints (length, digits, upper/lowercase, special chars, etc.)

#### updatePasswordPolicy(realmName: string, policy: string): Promise<void>

Update password policy.

**Parameters:**
- `realmName` - Realm identifier
- `policy` - Policy string (e.g., `"length(8) and digits(1)"`)

#### getOtpPolicy(realmName: string): Promise<OtpPolicy>

Get OTP (TOTP/HOTP) policy for a realm.

**Parameters:**
- `realmName` - Realm identifier

**Returns:** OTP policy object with type, algorithm, digits, period, etc.

#### updateOtpPolicy(realmName: string, policy: OtpPolicy): Promise<void>

Update OTP policy.

**Parameters:**
- `realmName` - Realm identifier
- `policy` - OTP policy object

#### createAuthFlow(realmName: string, flow: AuthenticationFlowRepresentation): Promise<void>

Create a new authentication flow.

**Parameters:**
- `realmName` - Realm identifier
- `flow` - Authentication flow object

#### copyAuthFlow(realmName: string, flowAlias: string, newName: string): Promise<void>

Duplicate an authentication flow.

**Parameters:**
- `realmName` - Realm identifier
- `flowAlias` - Source flow alias
- `newName` - Name for duplicated flow

#### deleteAuthFlow(realmName: string, flowId: string): Promise<void>

Delete an authentication flow.

**Parameters:**
- `realmName` - Realm identifier
- `flowId` - Flow ID

#### getFlowExecutions(realmName: string, flowAlias: string): Promise<any[]>

Get executions within an authentication flow.

**Parameters:**
- `realmName` - Realm identifier
- `flowAlias` - Flow alias

**Returns:** Array of execution objects

#### addFlowExecution(realmName: string, flowAlias: string, provider: string): Promise<void>

Add an execution to a flow.

**Parameters:**
- `realmName` - Realm identifier
- `flowAlias` - Flow alias
- `provider` - Provider ID (e.g., `auth-cookie`, `auth-spnego`)

#### updateFlowExecution(realmName: string, execution: any): Promise<void>

Update an execution.

**Parameters:**
- `realmName` - Realm identifier
- `execution` - Execution object with parentFlow set

#### deleteFlowExecution(realmName: string, executionId: string): Promise<void>

Delete an execution from a flow.

**Parameters:**
- `realmName` - Realm identifier
- `executionId` - Execution ID

#### raiseExecutionPriority(realmName: string, executionId: string): Promise<void>

Increase execution priority (move up in order).

**Parameters:**
- `realmName` - Realm identifier
- `executionId` - Execution ID

#### lowerExecutionPriority(realmName: string, executionId: string): Promise<void>

Decrease execution priority (move down in order).

**Parameters:**
- `realmName` - Realm identifier
- `executionId` - Execution ID

#### raiseRequiredActionPriority(realmName: string, alias: string): Promise<void>

Increase required action priority.

**Parameters:**
- `realmName` - Realm identifier
- `alias` - Required action alias

#### lowerRequiredActionPriority(realmName: string, alias: string): Promise<void>

Decrease required action priority.

**Parameters:**
- `realmName` - Realm identifier
- `alias` - Required action alias

### Identity Providers

#### getIdentityProviders(realmName: string): Promise<IdentityProviderRepresentation[]>

Get all identity providers (social login, SAML, etc.).

**Parameters:**
- `realmName` - Realm identifier

**Returns:** Array of identity provider objects

#### getIdentityProvider(realmName: string, alias: string): Promise<IdentityProviderRepresentation | undefined>

Get a specific identity provider.

**Parameters:**
- `realmName` - Realm identifier
- `alias` - Identity provider alias

**Returns:** Identity provider object or undefined if not found

#### createIdentityProvider(realmName: string, idp: IdentityProviderRepresentation): Promise<void>

Create a new identity provider.

**Parameters:**
- `realmName` - Realm identifier
- `idp` - Identity provider configuration

#### updateIdentityProvider(realmName: string, alias: string, idp: Partial<IdentityProviderRepresentation>): Promise<void>

Update an identity provider.

**Parameters:**
- `realmName` - Realm identifier
- `alias` - Identity provider alias
- `idp` - Partial identity provider object

#### deleteIdentityProvider(realmName: string, alias: string): Promise<void>

Delete an identity provider.

**Parameters:**
- `realmName` - Realm identifier
- `alias` - Identity provider alias

#### getIdentityProviderMappers(realmName: string, alias: string): Promise<any[]>

Get mappers for an identity provider (username/email mapping, etc.).

**Parameters:**
- `realmName` - Realm identifier
- `alias` - Identity provider alias

**Returns:** Array of mapper objects

### User Federation

#### getUserFederationProviders(realmName: string): Promise<ComponentRepresentation[]>

Get all user federation providers (LDAP, Active Directory, custom).

**Parameters:**
- `realmName` - Realm identifier

**Returns:** Array of component objects

#### getUserFederationProvider(realmName: string, id: string): Promise<ComponentRepresentation | undefined>

Get a specific user federation provider.

**Parameters:**
- `realmName` - Realm identifier
- `id` - Component ID

**Returns:** Component object or undefined if not found

#### createUserFederationProvider(realmName: string, component: ComponentRepresentation): Promise<void>

Create a new user federation provider.

**Parameters:**
- `realmName` - Realm identifier
- `component` - Component configuration

#### updateUserFederationProvider(realmName: string, id: string, component: Partial<ComponentRepresentation>): Promise<void>

Update a user federation provider.

**Parameters:**
- `realmName` - Realm identifier
- `id` - Component ID
- `component` - Partial component object

#### deleteUserFederationProvider(realmName: string, id: string): Promise<void>

Delete a user federation provider.

**Parameters:**
- `realmName` - Realm identifier
- `id` - Component ID

#### syncUserFederationProvider(realmName: string, id: string, action?: 'triggerFullSync' | 'triggerChangedUsersSync'): Promise<any>

Trigger user federation sync.

**Parameters:**
- `realmName` - Realm identifier
- `id` - Component ID
- `action` - Sync action (default: `'triggerChangedUsersSync'`)

**Returns:** Sync result object

### Clients

#### getClients(realmName: string, options?: { clientId?: string; search?: boolean }): Promise<ClientRepresentation[]>

Get all clients.

**Parameters:**
- `realmName` - Realm identifier
- `options.clientId` - Filter by client ID
- `options.search` - Enable search mode

**Returns:** Array of client objects

#### getClient(realmName: string, id: string): Promise<ClientRepresentation | undefined>

Get a specific client.

**Parameters:**
- `realmName` - Realm identifier
- `id` - Client ID (Keycloak UUID)

**Returns:** Client object or undefined if not found

#### createClient(realmName: string, client: ClientRepresentation): Promise<{ id: string }>

Create a new client.

**Parameters:**
- `realmName` - Realm identifier
- `client` - Client configuration

**Returns:** Created client ID

#### updateClient(realmName: string, id: string, client: Partial<ClientRepresentation>): Promise<void>

Update a client.

**Parameters:**
- `realmName` - Realm identifier
- `id` - Client ID
- `client` - Partial client object

#### deleteClient(realmName: string, clientKeycloakId: string): Promise<void>

Delete a client.

**Parameters:**
- `realmName` - Realm identifier
- `clientKeycloakId` - Client ID (Keycloak UUID)

#### getClientSecret(realmName: string, id: string): Promise<string | undefined>

Get client secret.

**Parameters:**
- `realmName` - Realm identifier
- `id` - Client ID

**Returns:** Client secret or undefined if not found

#### regenerateClientSecret(realmName: string, clientKeycloakId: string): Promise<string>

Regenerate client secret.

**Parameters:**
- `realmName` - Realm identifier
- `clientKeycloakId` - Client ID

**Returns:** New client secret

#### createServiceAccountClient(realmName: string, clientId: string, name: string, description?: string): Promise<{ id: string; secret: string }>

Create a client with service account enabled.

**Parameters:**
- `realmName` - Realm identifier
- `clientId` - Client ID
- `name` - Display name
- `description` - Description

**Returns:** Client ID and secret

#### getServiceAccountUser(realmName: string, clientKeycloakId: string): Promise<UserRepresentation>

Get service account user for a client.

**Parameters:**
- `realmName` - Realm identifier
- `clientKeycloakId` - Client ID

**Returns:** Service account user object

#### addServiceAccountRealmRoles(realmName: string, clientKeycloakId: string, roles: RoleRepresentation[]): Promise<void>

Add realm roles to a service account.

**Parameters:**
- `realmName` - Realm identifier
- `clientKeycloakId` - Client ID
- `roles` - Array of roles

#### getClientRoles(realmName: string, clientId: string): Promise<RoleRepresentation[]>

Get roles for a client.

**Parameters:**
- `realmName` - Realm identifier
- `clientId` - Client ID

**Returns:** Array of role objects

#### createClientRole(realmName: string, clientId: string, role: RoleRepresentation): Promise<void>

Create a role for a client.

**Parameters:**
- `realmName` - Realm identifier
- `clientId` - Client ID
- `role` - Role object with name

### Client Scopes

#### getClientScopes(realmName: string): Promise<any[]>

Get all client scopes.

**Parameters:**
- `realmName` - Realm identifier

**Returns:** Array of client scope objects

#### getClientScope(realmName: string, id: string): Promise<any>

Get a specific client scope.

**Parameters:**
- `realmName` - Realm identifier
- `id` - Client scope ID

**Returns:** Client scope object

#### createClientScope(realmName: string, scope: any): Promise<{ id: string }>

Create a client scope.

**Parameters:**
- `realmName` - Realm identifier
- `scope` - Client scope object

**Returns:** Created scope ID

#### updateClientScope(realmName: string, id: string, scope: any): Promise<void>

Update a client scope.

**Parameters:**
- `realmName` - Realm identifier
- `id` - Client scope ID
- `scope` - Partial scope object

#### deleteClientScope(realmName: string, id: string): Promise<void>

Delete a client scope.

**Parameters:**
- `realmName` - Realm identifier
- `id` - Client scope ID

---

## Decorators

### CurrentUser

Parameter decorator that extracts the authenticated user from the request.

```typescript
import { CurrentUser } from '@azerothian/keycloak-api/decorators';

@Get('profile')
getProfile(@CurrentUser() user: AuthenticatedUser) {
  // user is the authenticated user object
}
```

**Usage:**
- Returns full `AuthenticatedUser` object when used without parameters
- Returns specific user property when called with property name: `@CurrentUser('username')` returns username string

**Type:** `AuthenticatedUser`

### Public

Marks a route as public (no authentication required).

```typescript
import { Public } from '@azerothian/keycloak-api/decorators';

@Get('health')
@Public()
healthCheck() {
  return { status: 'ok' };
}
```

**Usage:**
- Apply to controller or method
- Bypasses `JwtAuthGuard` validation
- Routes without `@Public()` require valid JWT token

### Permissions

Metadata decorator for defining required permissions.

```typescript
import { Permissions } from '@azerothian/keycloak-api/decorators';

@Post('networks')
@Permissions('networks:create', 'networks:write')
createNetwork(@Body() dto: CreateNetworkDto) {
  // Access requires both permissions
}
```

**Usage:**
- Accepts variable number of permission strings
- Used with custom `PermissionsGuard` to enforce RBAC
- Permissions are extracted from JWT token claim

**Constants:**
- `PERMISSIONS_KEY` - Metadata key for reading permissions from decorator

---

## Types

### AuthenticatedUser

User object populated after JWT validation.

```typescript
interface AuthenticatedUser {
  keycloakId: string;           // Keycloak user ID (sub claim)
  username: string;              // Username (preferred_username claim)
  email?: string;                // Email address
  roles: string[];               // Realm and client roles
  permissions: string[];         // Custom permissions from JWT
  clientId?: string;             // Authorized party (azp claim)
  isServiceAccount: boolean;     // True if service account (username starts with 'service-account-')
  userId?: string;               // Optional: database user ID
  realmId?: string;              // Optional: realm ID from token
}
```

### KeycloakTokenPayload

Raw JWT payload from Keycloak.

```typescript
interface KeycloakTokenPayload {
  iss?: string;                  // Issuer (Keycloak realm URL)
  sub: string;                   // Subject (Keycloak user ID)
  email?: string;
  preferred_username: string;
  realm_access?: {
    roles: string[];
  };
  resource_access?: {
    [client: string]: {
      roles: string[];
    };
  };
  azp?: string;                  // Authorized party (client ID)
  scope?: string;
  permissions?: string[];        // Custom permissions claim
  realm_id?: string;             // Realm ID
}
```

### KeycloakSession

Active session in Keycloak.

```typescript
interface KeycloakSession {
  id: string;                    // Session ID
  username: string;
  userId: string;                // User ID
  ipAddress: string;
  start: number;                 // Session start timestamp
  lastAccess: number;            // Last activity timestamp
  clients?: Record<string, string>;
}
```

### KeycloakEvent

User event (login, registration, etc.).

```typescript
interface KeycloakEvent {
  id?: string;
  time?: number;                 // Event timestamp
  type?: string;                 // Event type (LOGIN, REGISTER, etc.)
  realmId?: string;
  clientId?: string;
  userId?: string;
  sessionId?: string;
  ipAddress?: string;
  error?: string;
  details?: Record<string, string>;
}
```

### KeycloakAdminEvent

Administrative event (user creation, role assignment, etc.).

```typescript
interface KeycloakAdminEvent {
  id?: string;
  time?: number;                 // Event timestamp
  realmId?: string;
  authDetails?: {
    realmId?: string;
    clientId?: string;
    userId?: string;
    ipAddress?: string;
  };
  operationType?: string;        // CREATE, UPDATE, DELETE, etc.
  resourceType?: string;         // USER, CLIENT, ROLE, etc.
  resourcePath?: string;
  representation?: string;       // JSON representation of change
  error?: string;
}
```

### PasswordPolicy

Realm password policy configuration.

```typescript
interface PasswordPolicy {
  policy: string;                // Raw policy string
  parsed?: {
    length?: number;
    digits?: number;
    upperCase?: number;
    lowerCase?: number;
    specialChars?: number;
    notUsername?: boolean;
    notEmail?: boolean;
    passwordHistory?: number;
    hashIterations?: number;
    forceExpiredPasswordChange?: number;
    maxAuthAge?: number;
  };
}
```

### OtpPolicy

OTP/TOTP policy configuration.

```typescript
interface OtpPolicy {
  type?: string;                 // TOTP or HOTP
  algorithm?: string;            // HmacSHA1, HmacSHA256, etc.
  initialCounter?: number;
  digits?: number;               // Number of OTP digits
  lookAheadWindow?: number;
  period?: number;               // Period in seconds
  codeReusable?: boolean;
}
```

### EventConfig

Realm event logging configuration.

```typescript
interface EventConfig {
  eventsEnabled?: boolean;
  eventsExpiration?: number;     // Expiration in seconds
  eventsListeners?: string[];
  enabledEventTypes?: string[];
  adminEventsEnabled?: boolean;
  adminEventsDetailsEnabled?: boolean;
}
```

### SERVICE_PERMISSIONS

Predefined permissions for service accounts.

```typescript
const SERVICE_PERMISSIONS = [
  'servers:read',
  'servers:create',
  'servers:update',
  'servers:delete',
  'config:read',
  'devices:read',
  'devices:create',
  'devices:update',
  'devices:delete',
  'devices:manage_own',
  'networks:read',
  'networks:create',
  'networks:update',
  'networks:delete',
  'sessions:create',
  'sessions:read',
  'sessions:read_own',
  'sessions:read_all',
  'sessions:update',
  'sessions:terminate_own',
  'firewall:read',
  'firewall:create',
  'firewall:update',
  'firewall:delete',
  'realms:read',
  'realms:create',
  'groups:read_own',
  'groups:read_all',
  'groups:manage',
  'service_accounts:read',
  'service_accounts:manage',
  'audit:read_own',
  'audit:read_all',
];
```

---

## Testing

### TestJwtStrategy

Simplified JWT strategy for testing using HS256 instead of RS256.

```typescript
import { TestJwtStrategy } from '@azerothian/keycloak-api/testing';

@Injectable()
export class TestJwtStrategy extends PassportStrategy(Strategy, 'test-jwt')
```

**Configuration:**
- Uses `HS256` algorithm
- Secret: `'test-secret-key'`
- Extracts JWT from `Authorization: Bearer <token>` header

**Methods:**

#### validate(payload: TestJwtPayload): Promise<AuthenticatedUser>

Validates test JWT and transforms to `AuthenticatedUser`.

**Returns:** AuthenticatedUser with permissions

### Mock Token Factories

#### createMockJwtToken(payload: MockJwtPayload, jwtSecret?: string): string

Create a custom mock JWT token.

**Parameters:**
- `payload` - JWT payload object
- `jwtSecret` - Secret key (default: `'test-secret-key'`)

**Returns:** Signed JWT token

**Example:**
```typescript
const token = createMockJwtToken({
  sub: 'user-123',
  username: 'testuser',
  realm_id: 'realm-456',
  roles: ['admin'],
  permissions: ['read', 'write'],
});
```

#### createAdminToken(userId: string, realmId: string, username?: string): string

Create admin user token with all permissions.

**Parameters:**
- `userId` - User ID
- `realmId` - Realm ID
- `username` - Username (default: `'admin'`)

**Returns:** JWT token with admin role and full permissions

#### createUserToken(userId: string, realmId: string, username?: string): string

Create regular user token with limited permissions.

**Parameters:**
- `userId` - User ID
- `realmId` - Realm ID
- `username` - Username (default: `'user'`)

**Returns:** JWT token with user role and user-scoped permissions

#### createPowerUserToken(userId: string, realmId: string, username?: string): string

Create power user token with elevated permissions.

**Parameters:**
- `userId` - User ID
- `realmId` - Realm ID
- `username` - Username (default: `'poweruser'`)

**Returns:** JWT token with power_user role

#### createServiceAccountToken(serviceAccountId: string, realmId: string, clientId?: string): string

Create service account token for endpoint services.

**Parameters:**
- `serviceAccountId` - Service account user ID
- `realmId` - Realm ID
- `clientId` - Client ID (default: `'wirenet-endpoint'`)

**Returns:** JWT token with service_account role

#### createSuperadminToken(userId: string, realmId: string, username?: string): string

Create superadmin token with full system permissions.

**Parameters:**
- `userId` - User ID
- `realmId` - Realm ID
- `username` - Username (default: `'superadmin'`)

**Returns:** JWT token with superadmin and admin roles, all permissions

### MockJwtPayload

Custom JWT payload for testing.

```typescript
interface MockJwtPayload {
  sub: string;                   // User ID
  realm_id?: string;
  username?: string;
  preferred_username?: string;
  email?: string;
  roles?: string[];
  permissions?: string[];
  realm_access?: { roles: string[] };
  resource_access?: Record<string, { roles: string[] }>;
  iat?: number;                  // Issued at timestamp
  exp?: number;                  // Expiration timestamp
}
```

### TestJwtPayload

Test JWT payload type.

```typescript
interface TestJwtPayload {
  sub: string;                   // User ID
  realm_id: string;
  username: string;
  email?: string;
  roles?: string[];
  permissions?: string[];
}
```
