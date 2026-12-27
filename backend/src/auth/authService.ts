import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { config } from '../config.js';
import { getDb } from '../db/database.js';
import { appendAuditLog } from '../audit/auditService.js';
import {
  getAgentById,
  getAgentPrivateByToken,
  verifyAgentSignature,
} from '../identity/identityService.js';
import { recordSecurityEvent } from '../security/securityService.js';
import { adjustAgentReputation } from '../reputation/reputationService.js';
import type { AgentDNA, AgentPermissionScope } from '../types/domain.js';

export interface SupervisorSession {
  supervisorName: string;
  role: string;
  expiresAt: string;
}

export interface AuthenticatedRequest extends Request {
  supervisor?: SupervisorSession;
}

function hashToken(token: string): string {
  return crypto.createHmac('sha256', config.sessionSecret).update(token).digest('hex');
}

function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function loginSupervisor(
  passkey: string,
  supervisorName = 'Dr. Elena Vance (Lead Supervisor)',
): { token: string; session: SupervisorSession } | null {
  if (!constantTimeEqual(passkey, config.supervisorPasskey)) {
    appendAuditLog({
      actorId: 'unknown:login-attempt',
      eventType: 'SUPERVISOR_LOGIN_FAILED',
      summary: 'Rejected invalid human supervisor passkey attempt',
      payload: { supervisorName },
    });
    return null;
  }

  const db = getDb();
  const rawToken = `tn_sup_${crypto.randomBytes(24).toString('hex')}`;
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 12 * 60 * 60 * 1000).toISOString();

  db.prepare(
    `INSERT INTO human_sessions (token_hash, supervisor_name, role, created_at, expires_at, revoked)
     VALUES (?, ?, 'supervisor', ?, ?, 0)`,
  ).run(tokenHash, supervisorName, now.toISOString(), expiresAt);

  appendAuditLog({
    actorId: `human:${supervisorName}`,
    eventType: 'SUPERVISOR_LOGIN',
    summary: `Human supervisor session initiated for ${supervisorName}`,
    payload: { expiresAt },
  });

  return {
    token: rawToken,
    session: {
      supervisorName,
      role: 'supervisor',
      expiresAt,
    },
  };
}

export function extractBearerOrCookieToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const parts = cookieHeader.split(';').map((p) => p.trim());
    for (const part of parts) {
      if (part.startsWith('trustnet_session=')) {
        return decodeURIComponent(part.slice('trustnet_session='.length));
      }
    }
  }
  return null;
}

export function validateSupervisorToken(rawToken: string | null): SupervisorSession | null {
  if (!rawToken) return null;
  const db = getDb();
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT supervisor_name, role, expires_at, revoked FROM human_sessions WHERE token_hash = ?`,
    )
    .get(tokenHash) as
    | { supervisor_name: string; role: string; expires_at: string; revoked: number }
    | undefined;

  if (!row || row.revoked === 1) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;

  return {
    supervisorName: row.supervisor_name,
    role: row.role,
    expiresAt: row.expires_at,
  };
}

export function logoutSupervisor(rawToken: string | null): void {
  if (!rawToken) return;
  const db = getDb();
  const tokenHash = hashToken(rawToken);
  db.prepare(`UPDATE human_sessions SET revoked = 1 WHERE token_hash = ?`).run(tokenHash);
}

export function requireSupervisorAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  const token = extractBearerOrCookieToken(req);
  const session = validateSupervisorToken(token);
  if (!session) {
    res.status(401).json({
      error: 'Authentication required',
      code: 'SUPERVISOR_AUTH_REQUIRED',
      message:
        'Human Control Center mutations require an active server-authenticated supervisor session.',
    });
    return;
  }
  req.supervisor = session;
  next();
}

/**
 * Verifies that an agent action is authentically issued by the claimed agent,
 * not quarantined, and possesses the required scoped permission.
 */
export function authorizeAgentAction(params: {
  claimedAgentId: string;
  requiredPermission: AgentPermissionScope;
  bearerToken?: string;
  signedPayload?: unknown;
  signature?: string;
  taskId?: string | null;
  subtaskId?: string | null;
}): { authorized: boolean; status: number; code?: string; reason?: string; agent?: AgentDNA; securityEventId?: string } {
  const claimedAgent = getAgentById(params.claimedAgentId);
  if (!claimedAgent) {
    return {
      authorized: false,
      status: 404,
      code: 'UNKNOWN_AGENT',
      reason: `Agent ${params.claimedAgentId} does not exist.`,
    };
  }

  // Token identity binding check (catches agent A presenting A's token while claiming to be B)
  if (params.bearerToken) {
    const tokenOwner = getAgentPrivateByToken(params.bearerToken);
    if (!tokenOwner || tokenOwner.id !== params.claimedAgentId) {
      const attackerId = tokenOwner?.id || null;
      const sec = recordSecurityEvent({
        eventType: 'IMPERSONATION_ATTEMPT',
        severity: 'critical',
        agentId: attackerId,
        targetAgentId: params.claimedAgentId,
        taskId: params.taskId ?? null,
        subtaskId: params.subtaskId ?? null,
        controlTriggered: 'Bearer Token <-> Agent Identity Binding',
        outcome: 'blocked',
        description: `Blocked token impersonation: ${tokenOwner ? tokenOwner.name : 'unknown caller'} presented invalid token claiming identity of ${claimedAgent.name}`,
        evidence: {
          claimedAgentId: params.claimedAgentId,
          actualTokenOwnerId: attackerId,
        },
        reputationDelta: attackerId ? -15 : 0,
      });
      if (attackerId) {
        adjustAgentReputation({
          agentId: attackerId,
          delta: -15,
          reason: `Impersonation attempt targeting ${claimedAgent.name}`,
          evidenceSummary: `Security event ${sec.id}`,
          taskId: params.taskId ?? null,
          securityEventId: sec.id,
        });
      }
      return {
        authorized: false,
        status: 403,
        code: 'IMPERSONATION_DETECTED',
        reason: 'Agent bearer token does not match claimed agent identity.',
        securityEventId: sec.id,
      };
    }
  }

  // Cryptographic Ed25519 signature verification when signature is provided
  if (params.signature !== undefined) {
    const sigCheck = verifyAgentSignature(
      params.claimedAgentId,
      params.signedPayload,
      params.signature,
    );
    if (!sigCheck.valid) {
      const sec = recordSecurityEvent({
        eventType: 'IMPERSONATION_ATTEMPT',
        severity: 'critical',
        agentId: null,
        targetAgentId: params.claimedAgentId,
        taskId: params.taskId ?? null,
        subtaskId: params.subtaskId ?? null,
        controlTriggered: 'Ed25519 Public-Key Signature Verification',
        outcome: 'blocked',
        description: `Rejected unsigned or forged message claiming sender ${claimedAgent.name}: ${sigCheck.reason}`,
        evidence: {
          claimedAgentId: params.claimedAgentId,
          keyFingerprint: claimedAgent.keyFingerprint,
          failureReason: sigCheck.reason,
        },
      });
      return {
        authorized: false,
        status: 403,
        code: 'INVALID_AGENT_SIGNATURE',
        reason: sigCheck.reason || 'Signature verification failed.',
        securityEventId: sec.id,
      };
    }
  }

  // Quarantine / availability check
  if (claimedAgent.isQuarantined || claimedAgent.availability === 'quarantined') {
    const sec = recordSecurityEvent({
      eventType: 'PERMISSION_VIOLATION',
      severity: 'warning',
      agentId: claimedAgent.id,
      taskId: params.taskId ?? null,
      subtaskId: params.subtaskId ?? null,
      controlTriggered: 'Quarantine Access Enforcement',
      outcome: 'blocked',
      description: `Denied execution attempt from quarantined agent ${claimedAgent.name}`,
      evidence: { quarantineReason: claimedAgent.quarantineReason },
    });
    return {
      authorized: false,
      status: 403,
      code: 'AGENT_QUARANTINED',
      reason: `Agent ${claimedAgent.name} is quarantined and barred from network actions.`,
      securityEventId: sec.id,
    };
  }

  // Scoped permission enforcement
  if (!claimedAgent.permissions.includes(params.requiredPermission)) {
    const sec = recordSecurityEvent({
      eventType: 'PERMISSION_VIOLATION',
      severity: 'warning',
      agentId: claimedAgent.id,
      taskId: params.taskId ?? null,
      subtaskId: params.subtaskId ?? null,
      controlTriggered: 'Scoped Permission RBAC Check',
      outcome: 'blocked',
      description: `Blocked ${claimedAgent.name} from invoking ${params.requiredPermission} without authorization`,
      evidence: {
        requiredPermission: params.requiredPermission,
        grantedPermissions: claimedAgent.permissions,
      },
      reputationDelta: -5,
    });
    adjustAgentReputation({
      agentId: claimedAgent.id,
      delta: -5,
      reason: `Unauthorized scope invocation (${params.requiredPermission})`,
      evidenceSummary: `Security event ${sec.id}`,
      taskId: params.taskId ?? null,
      securityEventId: sec.id,
    });
    return {
      authorized: false,
      status: 403,
      code: 'INSUFFICIENT_SCOPE',
      reason: `Agent ${claimedAgent.name} lacks required permission scope ${params.requiredPermission}.`,
      securityEventId: sec.id,
    };
  }

  return { authorized: true, status: 200, agent: claimedAgent };
}
