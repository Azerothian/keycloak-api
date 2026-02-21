import { Injectable, UnauthorizedException, OnModuleInit, Logger } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, ExtractJwt, SecretOrKeyProvider } from 'passport-jwt';
import { JwksClient, SigningKey } from 'jwks-rsa';
import { ConfigService } from '@nestjs/config';
import { KeycloakTokenPayload, AuthenticatedUser } from '../types/auth.types';

/**
 * Keycloak JWT Strategy (Multi-Realm)
 *
 * Validates JWT tokens issued by any realm on the configured Keycloak instance.
 * Dynamically resolves JWKS signing keys based on the token's issuer claim,
 * allowing endpoint services and users from different realms to authenticate.
 */
@Injectable()
export class KeycloakStrategy extends PassportStrategy(Strategy, 'keycloak') implements OnModuleInit {
  private readonly logger = new Logger(KeycloakStrategy.name);
  private readonly keycloakUrl: string;
  private readonly primaryRealm: string;
  private readonly jwksClients = new Map<string, JwksClient>();

  constructor(configService: ConfigService) {
    const keycloakUrl = configService.get<string>('KEYCLOAK_URL');
    const keycloakRealm = configService.get<string>('KEYCLOAK_REALM');

    if (!keycloakUrl || !keycloakRealm) {
      throw new Error(
        'KEYCLOAK_URL and KEYCLOAK_REALM must be set in environment variables'
      );
    }

    // Create a logger instance for use in the closure
    const strategyLogger = new Logger(KeycloakStrategy.name);
    const issuerPrefix = `${keycloakUrl}/realms/`;

    // Per-realm JWKS client cache (shared with the closure)
    const jwksClients = new Map<string, JwksClient>();

    const getJwksClientForRealm = (realm: string): JwksClient => {
      let client = jwksClients.get(realm);
      if (!client) {
        client = new JwksClient({
          jwksUri: `${keycloakUrl}/realms/${realm}/protocol/openid-connect/certs`,
          cache: true,
          cacheMaxAge: 600000, // 10 minutes
          rateLimit: true,
          jwksRequestsPerMinute: 60,
        });
        jwksClients.set(realm, client);
      }
      return client;
    };

    // Custom secretOrKeyProvider that resolves JWKS per-realm from the token's issuer
    const secretOrKeyProvider: SecretOrKeyProvider = (
      _request,
      rawJwtToken,
      done
    ) => {
      try {
        // Decode header and payload without verification
        const [headerB64, payloadB64] = rawJwtToken.split('.');
        const header = JSON.parse(Buffer.from(headerB64, 'base64').toString());
        const payload = JSON.parse(Buffer.from(payloadB64, 'base64').toString());
        const kid = header.kid;

        if (!kid) {
          strategyLogger.warn('JWT header missing kid');
          return done(new Error('JWT header missing kid'));
        }

        // Extract realm from issuer
        const issuer = payload.iss as string | undefined;
        if (!issuer || !issuer.startsWith(issuerPrefix)) {
          strategyLogger.warn(`JWT issuer '${issuer}' is not from the configured Keycloak instance`);
          return done(new Error('JWT issuer not from configured Keycloak instance'));
        }

        const realm = issuer.slice(issuerPrefix.length);
        const jwksClient = getJwksClientForRealm(realm);

        strategyLogger.debug(`Validating token with kid: ${kid}, realm: ${realm}`);

        jwksClient.getSigningKey(kid)
          .then((key: SigningKey) => {
            const publicKey = 'getPublicKey' in key
              ? (key as { getPublicKey: () => string }).getPublicKey()
              : (key as { publicKey: string }).publicKey;
            done(null, publicKey);
          })
          .catch((err: Error) => {
            strategyLogger.error(`Failed to get signing key for kid ${kid} in realm ${realm}: ${err.message}`);
            done(err);
          });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        strategyLogger.error(`Error parsing JWT: ${errMsg}`);
        done(err instanceof Error ? err : new Error(String(err)));
      }
    };

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKeyProvider,
      // No fixed issuer — validated dynamically in secretOrKeyProvider
      algorithms: ['RS256'],
    });

    this.keycloakUrl = keycloakUrl;
    this.primaryRealm = keycloakRealm;
    this.jwksClients = jwksClients;
  }

  /**
   * Pre-warm the JWKS cache for the primary realm on module initialization
   * This prevents 401 errors when the API restarts with active sessions
   */
  async onModuleInit() {
    try {
      this.logger.log('Pre-warming JWKS cache for primary realm...');
      const primaryClient = this.jwksClients.get(this.primaryRealm) || new JwksClient({
        jwksUri: `${this.keycloakUrl}/realms/${this.primaryRealm}/protocol/openid-connect/certs`,
        cache: true,
        cacheMaxAge: 600000,
        rateLimit: true,
        jwksRequestsPerMinute: 60,
      });
      this.jwksClients.set(this.primaryRealm, primaryClient);

      const keys = await primaryClient.getSigningKeys();
      this.logger.log(`JWKS cache warmed with ${keys.length} signing key(s) for realm '${this.primaryRealm}'`);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to pre-warm JWKS cache: ${message}`);
      this.logger.warn('Token validation may fail until Keycloak is reachable');
    }
  }

  /**
   * Validate JWT payload and transform to AuthenticatedUser
   */
  async validate(payload: KeycloakTokenPayload): Promise<AuthenticatedUser> {
    if (!payload.sub) {
      throw new UnauthorizedException('Invalid token: missing subject');
    }

    // Validate issuer is from our Keycloak instance
    const issuerPrefix = `${this.keycloakUrl}/realms/`;
    if (!payload.iss || !payload.iss.startsWith(issuerPrefix)) {
      throw new UnauthorizedException('Invalid token: issuer not from configured Keycloak instance');
    }

    // Extract realm-level roles
    const realmRoles = payload.realm_access?.roles || [];

    // Extract client-specific roles (if any)
    const clientRoles = payload.resource_access
      ? Object.values(payload.resource_access).flatMap((access) => access.roles)
      : [];

    // Combine all roles
    const roles = [...new Set([...realmRoles, ...clientRoles])];

    // Determine if this is a service account (client credentials flow)
    const isServiceAccount = payload.preferred_username?.startsWith(
      'service-account-'
    );

    return {
      keycloakId: payload.sub,
      username: payload.preferred_username,
      email: payload.email,
      roles,
      permissions: payload.permissions || [],
      clientId: payload.azp,
      isServiceAccount,
      realmId: payload.realm_id,
    };
  }
}
