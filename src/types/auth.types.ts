/**
 * JWT Payload from Keycloak
 */
export interface KeycloakTokenPayload {
  iss?: string; // Issuer (Keycloak realm URL)
  sub: string; // Keycloak user ID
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
  azp?: string; // Authorized party (client ID)
  scope?: string;
  permissions?: string[]; // Custom permissions claim (for testing)
  realm_id?: string; // Realm ID from token
}

/**
 * Authenticated User (after JWT validation)
 */
export interface AuthenticatedUser {
  keycloakId: string;
  username: string;
  email?: string;
  roles: string[];
  permissions: string[]; // Permissions from JWT token
  clientId?: string;
  isServiceAccount: boolean;
  // Optional database IDs - populated by guards or middleware when needed
  userId?: string;
  realmId?: string;
}
