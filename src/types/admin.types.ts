/**
 * Session representation from Keycloak
 */
export interface KeycloakSession {
  id: string;
  username: string;
  userId: string;
  ipAddress: string;
  start: number;
  lastAccess: number;
  clients?: Record<string, string>;
}

/**
 * Event representation from Keycloak
 */
export interface KeycloakEvent {
  id?: string;
  time?: number;
  type?: string;
  realmId?: string;
  clientId?: string;
  userId?: string;
  sessionId?: string;
  ipAddress?: string;
  error?: string;
  details?: Record<string, string>;
}

/**
 * Admin event representation from Keycloak
 */
export interface KeycloakAdminEvent {
  id?: string;
  time?: number;
  realmId?: string;
  authDetails?: {
    realmId?: string;
    clientId?: string;
    userId?: string;
    ipAddress?: string;
  };
  operationType?: string;
  resourceType?: string;
  resourcePath?: string;
  representation?: string;
  error?: string;
}

/**
 * Password policy configuration
 */
export interface PasswordPolicy {
  policy: string;
  parsed?: {
    length?: number;
    digits?: number;
    upperCase?: number;
    lowerCase?: number;
    specialChars?: number;
    notUsername?: boolean;
    hashIterations?: number;
    passwordHistory?: number;
    forceExpiredPasswordChange?: number;
    maxAuthAge?: number;
    notEmail?: boolean;
  };
}

/**
 * OTP Policy configuration
 */
export interface OtpPolicy {
  type?: string;
  algorithm?: string;
  initialCounter?: number;
  digits?: number;
  lookAheadWindow?: number;
  period?: number;
  codeReusable?: boolean;
}

/**
 * Event configuration
 */
export interface EventConfig {
  eventsEnabled?: boolean;
  eventsExpiration?: number;
  eventsListeners?: string[];
  enabledEventTypes?: string[];
  adminEventsEnabled?: boolean;
  adminEventsDetailsEnabled?: boolean;
}
