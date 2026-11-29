/**
 * Trusted identity produced only by `JwtAuthGuard` after JWT verification and a
 * session lookup. Request bodies never populate this shape.
 */
export interface AuthenticatedUser {
  userId: string;
  sessionId: string;
}
