import { Request, Response, NextFunction } from 'express';
import { getAdminAuth, getAdminDb } from '../services/firebaseAdmin';
import { ALL_ROLES, AccountStatus, AuthenticatedContext, ServerUserRole } from '../types';
import { resolveExpiredRoleGrant } from '../services/rbacService';
import { writeAuditLog } from '../services/auditLogService';

declare global {
  namespace Express {
    interface Request {
      authContext?: AuthenticatedContext;
    }
  }
}

export interface TokenVerifier {
  verifyIdToken(token: string, checkRevoked?: boolean): Promise<{
    uid: string;
    email?: string;
    email_verified?: boolean;
    role?: unknown;
    status?: unknown;
    linkedStudentIds?: unknown;
    roleExpiresAt?: unknown;
    fallbackRole?: unknown;
  }>;
}

function parseRole(raw: unknown): ServerUserRole | null {
  if (typeof raw === 'string' && ALL_ROLES.includes(raw as ServerUserRole)) {
    return raw as ServerUserRole;
  }
  return null;
}

function parseStatus(raw: unknown): AccountStatus {
  if (raw === 'active' || raw === 'suspended' || raw === 'pending') {
    return raw;
  }
  return 'pending';
}

function isIdentityToolkitOrIamFallbackError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code).toLowerCase()
      : '';

  // Never downgrade actual token validation failures (expired, revoked, malformed, signature mismatch)
  if (
    code.includes('id-token-expired') ||
    code.includes('id-token-revoked') ||
    code.includes('argument-error') ||
    code.includes('invalid-id-token') ||
    msg.includes('has expired') ||
    msg.includes('has been revoked') ||
    msg.includes('invalid signature') ||
    msg.includes('decoding firebase id token failed')
  ) {
    return false;
  }

  return (
    msg.includes('identitytoolkit') ||
    msg.includes('permission_denied') ||
    msg.includes('insufficient') ||
    msg.includes('credential') ||
    msg.includes('service account') ||
    msg.includes('metadata') ||
    msg.includes('project') ||
    code.includes('internal-error') ||
    code.includes('unknown-error')
  );
}

async function verifyTokenSafely(verifier: TokenVerifier, token: string) {
  try {
    return await verifier.verifyIdToken(token, true);
  } catch (err: unknown) {
    if (isIdentityToolkitOrIamFallbackError(err)) {
      return await verifier.verifyIdToken(token, false);
    }
    throw err;
  }
}

export function createRequireAuth(verifier?: TokenVerifier) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      return res.status(401).json({
        error: 'Authentication required',
        code: 'AUTH_MISSING_TOKEN',
      });
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      return res.status(401).json({
        error: 'Invalid bearer token',
        code: 'AUTH_INVALID_TOKEN',
      });
    }

    try {
      const auth = verifier || getAdminAuth();
      const decoded = await verifyTokenSafely(auth, token);
      let role = parseRole(decoded.role);
      let status = parseStatus(decoded.status);
      let linkedStudentIds = Array.isArray(decoded.linkedStudentIds)
        ? decoded.linkedStudentIds.map(String)
        : [];
      let roleExpiresAt = typeof decoded.roleExpiresAt === 'string' ? decoded.roleExpiresAt : null;
      let fallbackRole = parseRole(decoded.fallbackRole);

      // Fallback sync if token has no role claim yet or DB has temp-grant expiry metadata
      if (!verifier) {
        try {
          const db = getAdminDb();
          const snap = await db.collection('users').doc(decoded.uid).get();
          if (snap.exists) {
            const data = snap.data();
            if (!role) {
              role = parseRole(data?.role);
              status = parseStatus(data?.status);
            }
            if (Array.isArray(data?.linkedStudentIds)) {
              linkedStudentIds = data.linkedStudentIds.map(String);
            }
            if (typeof data?.roleExpiresAt === 'string') {
              roleExpiresAt = data.roleExpiresAt;
            }
            if (data?.fallbackRole) {
              fallbackRole = parseRole(data.fallbackRole);
            }
          }
        } catch {
          // Ignore DB fallback error; keep token claims
        }
      }

      // Check automatic temporary role grant expiration (FR-13.11)
      if (roleExpiresAt && role) {
        const expCheck = resolveExpiredRoleGrant({
          role,
          status,
          roleExpiresAt,
          fallbackRole,
        });
        if (expCheck.expired) {
          role = expCheck.effectiveRole;
          if (!verifier) {
            try {
              const db = getAdminDb();
              await db.collection('users').doc(decoded.uid).update({
                role,
                roleExpiresAt: null,
                fallbackRole: null,
              });
              await getAdminAuth().setCustomUserClaims(decoded.uid, {
                role,
                status,
                linkedStudentIds,
              });
              await writeAuditLog(db, {
                actorUid: 'system:expiry',
                actor: 'system:temp-grant-watchdog',
                actorRole: 'system_admin',
                action: 'TEMP_ROLE_EXPIRED',
                target: decoded.uid,
                oldRole: expCheck.expiredFromRole ?? 'none',
                newRole: role ?? 'student',
                reason: 'Temporary role grant expired automatically',
                status: 'SUCCESS',
              });
            } catch {
              // Claim downgrade already applied to req.authContext
            }
          }
        }
      }

      const rootEmail = (process.env.ROOT_SYSTEM_ADMIN_EMAIL || 'christiansiabenankam@gmail.com')
        .trim()
        .toLowerCase();
      if (
        !role &&
        status !== 'suspended' &&
        decoded.email_verified === true &&
        decoded.email?.trim().toLowerCase() === rootEmail
      ) {
        role = 'system_admin';
        status = 'active';
      }

      req.authContext = {
        uid: decoded.uid,
        email: decoded.email ?? null,
        emailVerified: Boolean(decoded.email_verified),
        role,
        status,
        linkedStudentIds,
      };
      return next();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Token verification failed';
      return res.status(401).json({
        error: 'Invalid or expired authentication token',
        code: 'AUTH_TOKEN_REJECTED',
        detail: process.env.NODE_ENV !== 'production' ? message : undefined,
      });
    }
  };
}

export const requireAuth = createRequireAuth();

export function createOptionalAuth(verifier?: TokenVerifier) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      return next();
    }
    const token = header.slice('Bearer '.length).trim();
    if (!token) return next();

    try {
      const auth = verifier || getAdminAuth();
      const decoded = await verifyTokenSafely(auth, token);
      let role = parseRole(decoded.role);
      let status = parseStatus(decoded.status);

      const rootEmail = (process.env.ROOT_SYSTEM_ADMIN_EMAIL || 'christiansiabenankam@gmail.com')
        .trim()
        .toLowerCase();
      if (
        !role &&
        status !== 'suspended' &&
        decoded.email_verified === true &&
        decoded.email?.trim().toLowerCase() === rootEmail
      ) {
        role = 'system_admin';
        status = 'active';
      }

      req.authContext = {
        uid: decoded.uid,
        email: decoded.email ?? null,
        emailVerified: Boolean(decoded.email_verified),
        role,
        status,
        linkedStudentIds: Array.isArray(decoded.linkedStudentIds)
          ? decoded.linkedStudentIds.map(String)
          : [],
      };
    } catch {
      // Treat invalid optional tokens as unauthenticated guest
      req.authContext = undefined;
    }
    return next();
  };
}

export const optionalAuth = createOptionalAuth();

export function requireRole(...allowedRoles: ServerUserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ctx = req.authContext;
    if (!ctx) {
      return res.status(401).json({
        error: 'Authentication required',
        code: 'AUTH_REQUIRED',
      });
    }
    if (ctx.status === 'suspended') {
      return res.status(403).json({
        error: 'Account suspended. Contact an administrator.',
        code: 'ACCOUNT_SUSPENDED',
      });
    }
    if (ctx.status !== 'active' || !ctx.role) {
      return res.status(403).json({
        error: 'Account is pending administrator approval.',
        code: 'ACCOUNT_PENDING',
      });
    }
    if (!allowedRoles.includes(ctx.role)) {
      return res.status(403).json({
        error: 'Insufficient role privileges for this operation.',
        code: 'FORBIDDEN_ROLE',
      });
    }
    return next();
  };
}
