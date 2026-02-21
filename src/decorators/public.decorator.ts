import { SetMetadata } from '@nestjs/common';

/**
 * Public Route Decorator
 *
 * Marks a route as public (no authentication required).
 * Use this on endpoints that should be accessible without a JWT token.
 *
 * @example
 * ```typescript
 * @Get('health')
 * @Public()
 * healthCheck() {
 *   return { status: 'ok' };
 * }
 * ```
 */
export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
