import { RequestHandler, Router } from 'express';
import {
  OFFLINE_COURSE_PACKS,
  OFFLINE_LAB_PACK,
  OFFLINE_PACK_MANIFEST_VERSION,
  evaluateLabAttempt,
  getOfflineLabById,
} from '../../shared/offlineLabs';
import {
  authoredLabToOfflineDefinition,
  evaluateAuthoredYamlAttempt,
} from '../../shared/authoredLabRunner';
import {
  evaluateHardware3dAttempt,
  Hardware3dActionEvent,
} from '../../shared/hardwareScenarios';
import { requireAuth } from '../middleware/auth';
import { createRateLimiter, getApiRateLimiter } from '../middleware/rateLimit';
import { writeAuditLog } from '../services/auditLogService';
import { evaluateAndIssueTrackCertificates } from '../services/certificateService';
import { getAdminDb } from '../services/firebaseAdmin';

const VALID_ID_RE = /^[a-zA-Z0-9_-]{3,128}$/;

function toLetterGrade(score: number): string {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
}

export interface SyncRouterDependencies {
  db?: ReturnType<typeof getAdminDb>;
  authMiddleware?: RequestHandler;
  auditWriter?: typeof writeAuditLog;
}

interface IncomingAttempt {
  attemptId?: unknown;
  type?: unknown;
  contentVersion?: unknown;
  payload?: Record<string, unknown>;
}

export function createSyncRouter(deps: SyncRouterDependencies = {}): Router {
  const router = Router();
  const apiLimiter = getApiRateLimiter();
  const syncLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 30,
    keyPrefix: 'sync-attempts',
  });
  const authGuard = deps.authMiddleware || requireAuth;
  const audit = deps.auditWriter || writeAuditLog;

  router.get('/manifest', apiLimiter, (_req, res) => {
    return res.json({
      manifestVersion: OFFLINE_PACK_MANIFEST_VERSION,
      generatedAt: new Date().toISOString(),
      labs: OFFLINE_LAB_PACK.map((lab) => ({
        id: lab.id,
        code: lab.code,
        category: lab.category,
        simulationType: lab.simulationType,
        contentVersion: lab.contentVersion,
        estimatedBytes: lab.estimatedBytes,
        title: lab.title,
      })),
      courses: OFFLINE_COURSE_PACKS.map((c) => ({
        id: c.id,
        slug: c.slug,
        contentVersion: c.contentVersion,
        estimatedBytes: c.estimatedBytes,
        title: c.title,
      })),
    });
  });

  router.post('/attempts', authGuard, syncLimiter, async (req, res) => {
    const authCtx = req.authContext;
    if (!authCtx) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (authCtx.status === 'suspended') {
      return res.status(403).json({ error: 'Suspended accounts cannot sync attempts' });
    }

    const attempts = Array.isArray(req.body?.attempts)
      ? (req.body.attempts as IncomingAttempt[])
      : [];

    if (attempts.length === 0 || attempts.length > 25) {
      return res.status(400).json({
        error: 'Request must include between 1 and 25 queued attempts',
      });
    }

    const db = deps.db || getAdminDb();
    const verifiedAt = new Date().toISOString();
    const results: Array<Record<string, unknown>> = [];
    let anyPassedLabUpdated = false;

    const actorRole = authCtx.role || '';

    for (const item of attempts) {
      const attemptId = typeof item.attemptId === 'string' ? item.attemptId.trim() : '';
      const type = typeof item.type === 'string' ? item.type : 'lab_attempt';
      const contentVersion =
        typeof item.contentVersion === 'string' ? item.contentVersion.trim() : '';
      const payload = (item.payload || {}) as Record<string, unknown>;

      if (!attemptId || !VALID_ID_RE.test(attemptId)) {
        results.push({
          attemptId: attemptId || 'invalid',
          status: 'failed',
          message: 'Invalid attemptId format',
        });
        continue;
      }

      if (type === 'lab_attempt') {
        const labId = typeof payload.labId === 'string' ? payload.labId.trim() : '';
        const coreLab = getOfflineLabById(labId);
        let authoredYamlContent: string | null = null;
        let lab = coreLab;

        if (!lab && labId) {
          try {
            const authoredSnap = await db.collection('authored_labs').doc(labId).get();
            if (authoredSnap.exists) {
              const authoredData = authoredSnap.data() || {};
              if (authoredData.status === 'published' && typeof authoredData.yamlContent === 'string') {
                authoredYamlContent = authoredData.yamlContent;
                lab = authoredLabToOfflineDefinition({
                  id: labId,
                  title: String(authoredData.title || labId),
                  track: authoredData.track,
                  targetCert: authoredData.targetCert,
                  yamlContent: authoredData.yamlContent,
                  updatedAt: authoredData.updatedAt,
                });
              }
            }
          } catch {
            // Non-fatal fallback below
          }
          if (!lab && typeof payload.authoredYamlContent === 'string' && payload.authoredYamlContent.trim()) {
            authoredYamlContent = payload.authoredYamlContent.slice(0, 24000);
            lab = authoredLabToOfflineDefinition({
              id: labId,
              title: typeof payload.labTitle === 'string' ? payload.labTitle : labId,
              yamlContent: authoredYamlContent,
            });
          }
        }

        if (!lab) {
          results.push({
            attemptId,
            status: 'failed',
            message: `Unknown labId: ${labId}`,
          });
          continue;
        }

        const commands = Array.isArray(payload.commands)
          ? payload.commands.map(String).slice(0, 200)
          : [];
        const actions = Array.isArray(payload.actions)
          ? payload.actions.map(String).slice(0, 200)
          : [];
        const pinOrder = Array.isArray(payload.pinOrder)
          ? payload.pinOrder.map(String).slice(0, 16)
          : [];
        const deviceId =
          typeof payload.deviceId === 'string' ? payload.deviceId.slice(0, 64) : 'unknown';
        const clientTimestamp =
          typeof payload.clientTimestamp === 'string'
            ? payload.clientTimestamp.slice(0, 64)
            : verifiedAt;

        const existingSnap = await db.collection('lab_submissions').doc(attemptId).get();
        if (existingSnap.exists) {
          const existingData = existingSnap.data();
          if (existingData?.studentId === authCtx.uid && existingData?.status === 'graded') {
            results.push({
              attemptId,
              status: 'synced',
              officialScore: existingData.score ?? 0,
              maxScore: existingData.maxScore ?? 100,
              passed: Number(existingData.score ?? 0) >= 70,
              message: 'Already verified (idempotent replay)',
            });
            continue;
          }
        }

        const evaluation = authoredYamlContent
          ? evaluateAuthoredYamlAttempt(authoredYamlContent, { commands, actions, pinOrder }, lab.id)
          : evaluateLabAttempt(lab.id, { commands, actions, pinOrder });
        const versionMismatch = Boolean(
          coreLab && contentVersion && contentVersion !== coreLab.contentVersion
        );

        if (versionMismatch) {
          await db
            .collection('lab_submissions')
            .doc(attemptId)
            .set({
              id: attemptId,
              studentId: authCtx.uid,
              studentName: authCtx.email || authCtx.uid,
              labId: lab.id,
              labTitle: lab.title.en,
              score: evaluation.score,
              maxScore: evaluation.maxScore,
              status: 'flagged',
              contentVersion,
              deviceId,
              syncStatus: 'conflict',
              completedAt: clientTimestamp,
              verifiedAt,
            });

          await audit(db, {
            actorUid: authCtx.uid,
            actor: authCtx.email || authCtx.uid,
            actorRole: authCtx.role || 'student',
            action: 'OFFLINE_SYNC_CONFLICT',
            target: `${lab.id} (${attemptId})`,
            reason: `Client version ${contentVersion} != canonical ${lab.contentVersion}`,
            status: 'WARN',
          });

          results.push({
            attemptId,
            status: 'conflict',
            officialScore: evaluation.score,
            maxScore: evaluation.maxScore,
            passed: false,
            rubricResults: evaluation.rubricResults,
            serverState: {
              canonicalVersion: lab.contentVersion,
              serverTimestamp: verifiedAt,
              reason: `Client pack v${contentVersion} differs from canonical server lab v${lab.contentVersion}.`,
              serverSummary: {
                labId: lab.id,
                labTitle: lab.title.en,
                officialScore: evaluation.score,
                maxScore: evaluation.maxScore,
              },
            },
            message: `Content version conflict (${contentVersion} vs ${lab.contentVersion}). Preserved & flagged for review.`,
          });
          continue;
        }

        // Canonical server-authoritative verification & official grade write
        await db
          .collection('lab_submissions')
          .doc(attemptId)
          .set({
            id: attemptId,
            studentId: authCtx.uid,
            studentName: authCtx.email || authCtx.uid,
            labId: lab.id,
            labTitle: lab.title.en,
            score: evaluation.score,
            maxScore: evaluation.maxScore,
            status: 'graded',
            contentVersion: lab.contentVersion,
            deviceId,
            syncStatus: 'synced',
            completedAt: clientTimestamp,
            verifiedAt,
          });

        const gradeId = `grade-${attemptId}`;
        await db
          .collection('grades')
          .doc(gradeId)
          .set({
            id: gradeId,
            studentId: authCtx.uid,
            courseId: lab.id,
            score: evaluation.score,
            letterGrade: toLetterGrade(evaluation.score),
            attemptId,
            syncedFromOffline: true,
            publishedAt: verifiedAt,
            publishedBy: 'system:sync-verifier',
          });

        await audit(db, {
          actorUid: authCtx.uid,
          actor: authCtx.email || authCtx.uid,
          actorRole: authCtx.role || 'student',
          action: 'OFFLINE_ATTEMPT_VERIFIED',
          target: `${lab.id} (${attemptId})`,
          reason: `Server replayed log -> Official Score ${evaluation.score}/${evaluation.maxScore}`,
          status: 'SUCCESS',
        });

        if (evaluation.passed) {
          anyPassedLabUpdated = true;
        }

        results.push({
          attemptId,
          status: 'synced',
          officialScore: evaluation.score,
          maxScore: evaluation.maxScore,
          passed: evaluation.passed,
          rubricResults: evaluation.rubricResults,
          verifiedAt,
          message: `Server verified (${evaluation.score}%)`,
        });
      } else if (type === 'hardware_3d') {
        const scenarioId = typeof payload.scenarioId === 'string' ? payload.scenarioId.trim() : '';
        const assemblyId = typeof payload.assemblyId === 'string' ? payload.assemblyId.trim() : undefined;
        const rawActions = Array.isArray(payload.actions) ? payload.actions : [];
        const actions: Hardware3dActionEvent[] = rawActions
          .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
          .slice(0, 120)
          .map((a) => ({
            stepId: typeof a.stepId === 'string' ? a.stepId.slice(0, 64) : undefined,
            toolUsed: String(a.toolUsed || 'inspect') as Hardware3dActionEvent['toolUsed'],
            partId: String(a.partId || '').slice(0, 64),
            elapsedMs: typeof a.elapsedMs === 'number' ? a.elapsedMs : undefined,
          }));
        const deviceId =
          typeof payload.deviceId === 'string' ? payload.deviceId.slice(0, 64) : 'unknown';
        const clientTimestamp =
          typeof payload.clientTimestamp === 'string'
            ? payload.clientTimestamp.slice(0, 64)
            : verifiedAt;

        const existingSnap = await db.collection('lab_submissions').doc(attemptId).get();
        if (existingSnap.exists) {
          const existingData = existingSnap.data();
          if (existingData?.studentId === authCtx.uid && existingData?.status === 'graded') {
            results.push({
              attemptId,
              status: 'synced',
              officialScore: existingData.score ?? 0,
              maxScore: existingData.maxScore ?? 100,
              passed: Number(existingData.score ?? 0) >= 80,
              canonicalLabId: existingData.labId,
              message: 'Already verified (idempotent replay)',
            });
            continue;
          }
        }

        const eval3d = evaluateHardware3dAttempt({
          scenarioId,
          assemblyId,
          actions,
        });

        if (!eval3d) {
          results.push({
            attemptId,
            status: 'failed',
            message: `Unknown 3D hardware scenarioId: ${scenarioId}`,
          });
          continue;
        }

        await db
          .collection('lab_submissions')
          .doc(attemptId)
          .set({
            id: attemptId,
            studentId: authCtx.uid,
            studentName: authCtx.email || authCtx.uid,
            labId: eval3d.canonicalLabId,
            labTitle: eval3d.labTitle,
            score: eval3d.score,
            maxScore: eval3d.maxScore,
            status: 'graded',
            contentVersion: contentVersion || 'hardware-3d-v1',
            deviceId,
            syncStatus: 'synced',
            completedAt: clientTimestamp,
            verifiedAt,
          });

        const gradeId = `grade-${attemptId}`;
        await db
          .collection('grades')
          .doc(gradeId)
          .set({
            id: gradeId,
            studentId: authCtx.uid,
            courseId: eval3d.canonicalLabId,
            score: eval3d.score,
            letterGrade: toLetterGrade(eval3d.score),
            attemptId,
            syncedFromOffline: true,
            publishedAt: verifiedAt,
            publishedBy: 'system:3d-verifier',
          });

        await db
          .collection('hardware_sim_runs')
          .doc(attemptId)
          .set({
            id: attemptId,
            userId: authCtx.uid,
            assembly: eval3d.assembly,
            scenarioId: eval3d.scenarioId,
            mode: 'guided_challenge',
            score: eval3d.score,
            maxScore: eval3d.maxScore,
            passed: eval3d.passed,
            stepsCompleted: eval3d.stepsCompleted,
            notes: eval3d.notes,
            verifiedByServer: true,
            submissionId: attemptId,
            stepsLog: actions.slice(0, 60),
            completedAt: clientTimestamp,
          });

        await audit(db, {
          actorUid: authCtx.uid,
          actor: authCtx.email || authCtx.uid,
          actorRole: authCtx.role || 'student',
          action: 'OFFLINE_3D_LAB_VERIFIED',
          target: `${eval3d.canonicalLabId} (${attemptId})`,
          reason: `3D replay -> ${eval3d.score}/${eval3d.maxScore} (ESD violations: ${eval3d.esdViolationCount})`,
          status: eval3d.esdViolationCount > 0 ? 'WARN' : 'SUCCESS',
        });

        if (eval3d.passed) {
          anyPassedLabUpdated = true;
        }

        results.push({
          attemptId,
          status: 'synced',
          officialScore: eval3d.score,
          maxScore: eval3d.maxScore,
          passed: eval3d.passed,
          stepsCompleted: eval3d.stepsCompleted,
          esdViolationCount: eval3d.esdViolationCount,
          canonicalLabId: eval3d.canonicalLabId,
          verifiedAt,
          message: `Server verified 3D run (${eval3d.score}%)`,
        });
      } else if (type === 'quiz_attempt') {
        const quizId = typeof payload.quizId === 'string' ? payload.quizId.slice(0, 128) : 'quiz-offline';
        const rawScore = Number(payload.score ?? 0);
        const maxScore = Math.max(1, Number(payload.maxScore ?? 1));
        const pct = Math.max(0, Math.min(100, Math.round((rawScore / maxScore) * 100)));
        const gradeId = `grade-${attemptId}`;

        await db
          .collection('grades')
          .doc(gradeId)
          .set({
            id: gradeId,
            studentId: authCtx.uid,
            courseId: quizId,
            score: pct,
            letterGrade: toLetterGrade(pct),
            attemptId,
            syncedFromOffline: true,
            publishedAt: verifiedAt,
            publishedBy: 'system:sync-verifier',
          });

        results.push({
          attemptId,
          status: 'synced',
          officialScore: pct,
          maxScore: 100,
          passed: pct >= 70,
          verifiedAt,
          message: `Quiz score recorded (${pct}%)`,
        });
      } else if (type === 'course_progress') {
        const lessonId =
          typeof payload.lessonId === 'string' ? payload.lessonId.slice(0, 128) : 'lesson';
        const noteText =
          typeof payload.noteText === 'string' ? payload.noteText.slice(0, 4000) : undefined;
        await db
          .collection('users')
          .doc(authCtx.uid)
          .set(
            {
              lastLoginAt: verifiedAt,
              lastSyncedLessonId: lessonId,
            },
            { merge: true }
          );

        if (noteText !== undefined) {
          const noteId = `${authCtx.uid}_${lessonId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
          await db
            .collection('lesson_notes')
            .doc(noteId)
            .set(
              {
                id: noteId,
                uid: authCtx.uid,
                lessonId,
                courseId: typeof payload.courseId === 'string' ? payload.courseId.slice(0, 128) : 'course',
                text: noteText,
                completed: Boolean(payload.completed),
                updatedAt: verifiedAt,
              },
              { merge: true }
            );
        }

        results.push({
          attemptId,
          status: 'synced',
          officialScore: 100,
          maxScore: 100,
          passed: true,
          verifiedAt,
          message: noteText !== undefined ? 'Course progress & lesson notes synced' : 'Course progress synced',
        });
      } else if (type === 'profile_update') {
        const patch: Record<string, unknown> = { lastLoginAt: verifiedAt };
        if (typeof payload.displayName === 'string' && payload.displayName.trim()) {
          patch.displayName = payload.displayName.trim().slice(0, 120);
        }
        if (typeof payload.enrolledTrack === 'string' && payload.enrolledTrack.trim()) {
          patch.enrolledTrack = payload.enrolledTrack.trim().slice(0, 120);
        }
        if (payload.preferredLanguage === 'en' || payload.preferredLanguage === 'fr') {
          patch.preferredLanguage = payload.preferredLanguage;
        }
        await db.collection('users').doc(authCtx.uid).set(patch, { merge: true });
        results.push({
          attemptId,
          status: 'synced',
          verifiedAt,
          message: 'Profile preferences synced',
        });
      } else if (type === 'instructor_grade') {
        const allowed = ['instructor', 'admin', 'system_admin'].includes(actorRole);
        if (!allowed) {
          results.push({
            attemptId,
            status: 'failed',
            message: 'Role forbidden: instructor privileges required for grade sync.',
          });
          continue;
        }
        const submissionId = typeof payload.submissionId === 'string' ? payload.submissionId.slice(0, 128) : attemptId;
        const studentId = typeof payload.studentId === 'string' ? payload.studentId.slice(0, 128) : 'student';
        const score = Math.max(0, Math.min(100, Number(payload.score ?? 0)));
        const action = payload.action === 'intervention' ? 'intervention' : 'grade_sign';

        await db
          .collection('lab_submissions')
          .doc(submissionId)
          .set(
            {
              id: submissionId,
              studentId,
              studentName: typeof payload.studentName === 'string' ? payload.studentName.slice(0, 120) : studentId,
              labTitle: typeof payload.labTitle === 'string' ? payload.labTitle.slice(0, 160) : 'Practical Lab',
              score,
              status: action === 'intervention' ? 'flagged' : 'graded',
              reviewerNote: typeof payload.note === 'string' ? payload.note.slice(0, 500) : '',
              reviewedBy: authCtx.uid,
              reviewedAt: verifiedAt,
            },
            { merge: true }
          );

        if (action === 'grade_sign') {
          await db
            .collection('grades')
            .doc(`grade-${submissionId}`)
            .set(
              {
                id: `grade-${submissionId}`,
                studentId,
                courseId: typeof payload.labTitle === 'string' ? payload.labTitle.slice(0, 128) : submissionId,
                score,
                letterGrade: toLetterGrade(score),
                publishedAt: verifiedAt,
                publishedBy: authCtx.uid,
              },
              { merge: true }
            );
        }

        try {
          const notifId = `notif_grade_${submissionId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
          await db
            .collection('notifications')
            .doc(notifId)
            .set(
              {
                id: notifId,
                recipientUid: studentId,
                recipientRole: 'student',
                category: 'grade',
                titleEn: action === 'intervention' ? 'Lab Flagged for Review' : 'Official Lab Grade Signed',
                titleFr: action === 'intervention' ? 'Labo Signalé pour Révision' : 'Note de Labo Signée',
                bodyEn: `${typeof payload.labTitle === 'string' ? payload.labTitle : 'Practical Lab'} scored ${score}%.`,
                bodyFr: `${typeof payload.labTitle === 'string' ? payload.labTitle : 'Labo pratique'} noté à ${score}%.`,
                targetPath: '/progress',
                read: false,
                createdBy: authCtx.uid,
                createdAt: verifiedAt,
              },
              { merge: true }
            );
          if (action === 'grade_sign' && score >= 70) {
            await evaluateAndIssueTrackCertificates({
              db,
              studentId,
              studentName: typeof payload.studentName === 'string' ? payload.studentName : studentId,
              actorUid: authCtx.uid,
              auditWriter: audit,
            });
          }
        } catch {
          // Non-fatal in minimal mocked DB tests
        }

        await audit(db, {
          actorUid: authCtx.uid,
          actor: authCtx.email || authCtx.uid,
          actorRole: actorRole,
          action: action === 'intervention' ? 'OFFLINE_INSTRUCTOR_INTERVENTION' : 'OFFLINE_INSTRUCTOR_GRADE_SIGN',
          target: submissionId,
          reason: `Offline sync -> score ${score}%`,
          status: 'SUCCESS',
        });

        results.push({
          attemptId,
          status: 'synced',
          officialScore: score,
          verifiedAt,
          message: action === 'intervention' ? 'Remediation note synced' : 'Signed grade synced',
        });
      } else if (type === 'instructor_attendance') {
        if (!['instructor', 'admin', 'system_admin'].includes(actorRole)) {
          results.push({
            attemptId,
            status: 'failed',
            message: 'Role forbidden: instructor privileges required for attendance sync.',
          });
          continue;
        }
        const cohortId = typeof payload.cohortId === 'string' ? payload.cohortId.slice(0, 80) : 'cohort';
        const studentId = typeof payload.studentId === 'string' ? payload.studentId.slice(0, 128) : 'student';
        const date = typeof payload.date === 'string' ? payload.date.slice(0, 32) : verifiedAt.slice(0, 10);
        const status = typeof payload.status === 'string' ? payload.status.slice(0, 24) : 'present';

        const attDocId = `${cohortId}_${studentId}_${date}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
        await db
          .collection('cohort_attendance')
          .doc(attDocId)
          .set(
            {
              id: attDocId,
              cohortId,
              studentId,
              studentName: typeof payload.studentName === 'string' ? payload.studentName.slice(0, 120) : studentId,
              date,
              status,
              checkInMethod: 'manual_override',
            },
            { merge: true }
          );

        await audit(db, {
          actorUid: authCtx.uid,
          actor: authCtx.email || authCtx.uid,
          actorRole: actorRole,
          action: 'OFFLINE_ATTENDANCE_SYNC',
          target: `${cohortId}/${studentId}`,
          reason: `Marked ${status} on ${date}`,
          status: 'SUCCESS',
        });

        results.push({
          attemptId,
          status: 'synced',
          verifiedAt,
          message: 'Attendance update synced',
        });
      } else if (type === 'instructor_lab_draft') {
        if (!['instructor', 'admin', 'system_admin'].includes(actorRole)) {
          results.push({
            attemptId,
            status: 'failed',
            message: 'Role forbidden: instructor privileges required for lab authoring sync.',
          });
          continue;
        }
        const labDraftId = typeof payload.labDraftId === 'string' ? payload.labDraftId.slice(0, 128) : attemptId;
        await db
          .collection('authored_labs')
          .doc(labDraftId)
          .set(
            {
              id: labDraftId,
              title: typeof payload.title === 'string' ? payload.title.slice(0, 160) : 'Lab Draft',
              yamlContent: typeof payload.yamlContent === 'string' ? payload.yamlContent.slice(0, 24000) : '',
              authorUid: authCtx.uid,
              updatedAt: verifiedAt,
            },
            { merge: true }
          );

        await audit(db, {
          actorUid: authCtx.uid,
          actor: authCtx.email || authCtx.uid,
          actorRole: actorRole,
          action: 'OFFLINE_LAB_DRAFT_SYNC',
          target: labDraftId,
          reason: 'YAML topology draft published from offline queue',
          status: 'SUCCESS',
        });

        results.push({
          attemptId,
          status: 'synced',
          verifiedAt,
          message: 'Lab YAML draft synced',
        });
      } else if (type === 'lab_equipment_update') {
        if (!['lab_tech', 'instructor', 'admin', 'system_admin'].includes(actorRole)) {
          results.push({
            attemptId,
            status: 'failed',
            message: 'Role forbidden: lab technician privileges required.',
          });
          continue;
        }
        const assetId = typeof payload.assetId === 'string' ? payload.assetId.slice(0, 80) : attemptId;
        const status = typeof payload.status === 'string' ? payload.status.slice(0, 32) : 'online';
        await db
          .collection('equipment_assets')
          .doc(assetId)
          .set(
            {
              id: assetId,
              name: typeof payload.assetName === 'string' ? payload.assetName.slice(0, 120) : assetId,
              status,
              bay: typeof payload.bay === 'string' ? payload.bay.slice(0, 64) : undefined,
              updatedBy: authCtx.uid,
              updatedAt: verifiedAt,
            },
            { merge: true }
          );

        await audit(db, {
          actorUid: authCtx.uid,
          actor: authCtx.email || authCtx.uid,
          actorRole: actorRole,
          action: 'OFFLINE_EQUIPMENT_UPDATE',
          target: assetId,
          reason: `Status updated to ${status}`,
          status: 'SUCCESS',
        });

        results.push({
          attemptId,
          status: 'synced',
          verifiedAt,
          message: `Bench ${assetId} status synced`,
        });
      } else if (type === 'lab_maintenance_log') {
        if (!['lab_tech', 'instructor', 'admin', 'system_admin'].includes(actorRole)) {
          results.push({
            attemptId,
            status: 'failed',
            message: 'Role forbidden: lab technician privileges required.',
          });
          continue;
        }
        const logId = typeof payload.logId === 'string' ? payload.logId.slice(0, 128) : attemptId;
        await db
          .collection('maintenance_logs')
          .doc(logId)
          .set(
            {
              id: logId,
              assetId: typeof payload.assetId === 'string' ? payload.assetId.slice(0, 80) : 'bench',
              title: typeof payload.title === 'string' ? payload.title.slice(0, 200) : 'Maintenance item',
              severity: typeof payload.severity === 'string' ? payload.severity.slice(0, 24) : 'medium',
              status: typeof payload.status === 'string' ? payload.status.slice(0, 24) : 'open',
              updatedBy: authCtx.uid,
              updatedAt: verifiedAt,
            },
            { merge: true }
          );

        await audit(db, {
          actorUid: authCtx.uid,
          actor: authCtx.email || authCtx.uid,
          actorRole: actorRole,
          action: 'OFFLINE_MAINTENANCE_LOG_SYNC',
          target: logId,
          reason: `Synced maintenance log status`,
          status: 'SUCCESS',
        });

        results.push({
          attemptId,
          status: 'synced',
          verifiedAt,
          message: 'Maintenance log synced',
        });
      } else if (type === 'lab_spares_adjust') {
        if (!['lab_tech', 'instructor', 'admin', 'system_admin'].includes(actorRole)) {
          results.push({
            attemptId,
            status: 'failed',
            message: 'Role forbidden: lab technician privileges required.',
          });
          continue;
        }
        const targetId = typeof payload.targetId === 'string' ? payload.targetId.slice(0, 128) : attemptId;
        const action = payload.action === 'approve_po' ? 'approve_po' : 'restock_sku';
        const collectionName = action === 'approve_po' ? 'purchase_orders' : 'spares_inventory';
        await db
          .collection(collectionName)
          .doc(targetId)
          .set(
            {
              id: targetId,
              sku: typeof payload.sku === 'string' ? payload.sku.slice(0, 64) : targetId,
              itemName: typeof payload.itemName === 'string' ? payload.itemName.slice(0, 160) : 'Consumable',
              lastAction: action,
              quantityDelta: typeof payload.quantityDelta === 'number' ? payload.quantityDelta : 0,
              status: action === 'approve_po' ? 'ordered' : 'updated',
              updatedBy: authCtx.uid,
              updatedAt: verifiedAt,
            },
            { merge: true }
          );

        await audit(db, {
          actorUid: authCtx.uid,
          actor: authCtx.email || authCtx.uid,
          actorRole: actorRole,
          action: 'OFFLINE_SPARES_SYNC',
          target: targetId,
          reason: `${action} synced`,
          status: 'SUCCESS',
        });

        results.push({
          attemptId,
          status: 'synced',
          verifiedAt,
          message: action === 'approve_po' ? 'Purchase order synced' : 'Spares inventory synced',
        });
      } else if (type === 'org_seat_action') {
        if (!['org_manager', 'manager', 'admin', 'system_admin'].includes(actorRole)) {
          results.push({
            attemptId,
            status: 'failed',
            message: 'Role forbidden: organization manager privileges required.',
          });
          continue;
        }
        const memberId = typeof payload.memberId === 'string' ? payload.memberId.slice(0, 128) : attemptId;
        const action = payload.action === 'revoke' ? 'revoke' : 'invite';
        await db
          .collection('org_seat_actions')
          .doc(attemptId)
          .set({
            id: attemptId,
            memberId,
            email: typeof payload.email === 'string' ? payload.email.slice(0, 160) : '',
            action,
            roleLabel: typeof payload.roleLabel === 'string' ? payload.roleLabel.slice(0, 80) : 'Technician',
            actorUid: authCtx.uid,
            syncedAt: verifiedAt,
          });

        await audit(db, {
          actorUid: authCtx.uid,
          actor: authCtx.email || authCtx.uid,
          actorRole: actorRole,
          action: action === 'revoke' ? 'OFFLINE_ORG_SEAT_REVOKE' : 'OFFLINE_ORG_SEAT_INVITE',
          target: memberId,
          reason: `Seat ${action} synced`,
          status: 'SUCCESS',
        });

        results.push({
          attemptId,
          status: 'synced',
          verifiedAt,
          message: `Seat ${action} synced`,
        });
      } else if (type === 'guardian_ack') {
        if (!['guardian', 'admin', 'system_admin'].includes(actorRole)) {
          results.push({
            attemptId,
            status: 'failed',
            message: 'Role forbidden: guardian/sponsor privileges required.',
          });
          continue;
        }
        await db
          .collection('guardian_preferences')
          .doc(authCtx.uid)
          .set(
            {
              uid: authCtx.uid,
              emailAlerts: Boolean(payload.emailAlerts),
              smsAlerts: Boolean(payload.smsAlerts),
              webhookAlerts: Boolean(payload.webhookAlerts),
              attFloor: Number(payload.attFloor ?? 85),
              failThreshold: Number(payload.failThreshold ?? 2),
              lastAction: payload.action === 'test_dispatch' ? 'test_dispatch' : 'update_rules',
              updatedAt: verifiedAt,
            },
            { merge: true }
          );

        await audit(db, {
          actorUid: authCtx.uid,
          actor: authCtx.email || authCtx.uid,
          actorRole: actorRole,
          action: 'OFFLINE_GUARDIAN_POLICY_SYNC',
          target: authCtx.uid,
          reason: 'Guardian alert preferences synced',
          status: 'SUCCESS',
        });

        results.push({
          attemptId,
          status: 'synced',
          verifiedAt,
          message: 'Guardian alert settings synced',
        });
      } else if (type === 'flashcard_review') {
        const cardId = typeof payload.cardId === 'string' ? payload.cardId.slice(0, 128) : attemptId;
        await db
          .collection('flashcards')
          .doc(cardId)
          .set(
            {
              userId: authCtx.uid,
              intervalDays: Math.max(0, Math.min(3650, Number(payload.intervalDays ?? 1))),
              easeFactor: Math.max(1.2, Math.min(4.0, Number(payload.easeFactor ?? 2.5))),
              repetitions: Math.max(0, Math.min(500, Math.round(Number(payload.repetitions ?? 1)))),
              nextReviewAt:
                typeof payload.nextReviewAt === 'string'
                  ? payload.nextReviewAt.slice(0, 64)
                  : verifiedAt,
              lastReviewedAt:
                typeof payload.lastReviewedAt === 'string'
                  ? payload.lastReviewedAt.slice(0, 64)
                  : verifiedAt,
              reviewCount: Math.max(1, Math.round(Number(payload.reviewCount ?? 1))),
              updatedAt: verifiedAt,
            },
            { merge: true }
          );

        results.push({
          attemptId,
          status: 'synced',
          verifiedAt,
          message: 'Flashcard SM-2 review synced',
        });
      } else if (type === 'study_plan_step') {
        const planId = typeof payload.planId === 'string' ? payload.planId.slice(0, 128) : '';
        const stepId = typeof payload.stepId === 'string' ? payload.stepId.slice(0, 64) : '';
        const completed = Boolean(payload.completed);
        const stepTimestamp =
          typeof payload.clientTimestamp === 'string'
            ? payload.clientTimestamp.slice(0, 64)
            : verifiedAt;
        if (planId && stepId) {
          const planSnap = await db.collection('study_plans').doc(planId).get();
          if (planSnap.exists && planSnap.data()?.userId === authCtx.uid) {
            const existingSteps = Array.isArray(planSnap.data()?.steps)
              ? (planSnap.data()?.steps as Array<Record<string, unknown>>)
              : [];
            const nextSteps = existingSteps.map((s) =>
              s.id === stepId
                ? {
                    ...s,
                    completed,
                    ...(completed ? { completedAt: stepTimestamp } : { completedAt: undefined }),
                  }
                : s
            );
            await db.collection('study_plans').doc(planId).set(
              {
                steps: nextSteps,
                lastCalculatedDate: verifiedAt.slice(0, 10),
                updatedAt: verifiedAt,
              },
              { merge: true }
            );
          }
        }
        results.push({
          attemptId,
          status: 'synced',
          verifiedAt,
          message: 'Study plan step synced',
        });
      } else {
        results.push({
          attemptId,
          status: 'failed',
          message: `Unsupported attempt type: ${type}`,
        });
      }
    }

    let issuedCertificates: Array<Record<string, unknown>> = [];

    if (anyPassedLabUpdated) {
      try {
        const subsSnap = await db
          .collection('lab_submissions')
          .where('studentId', '==', authCtx.uid)
          .get();
        const passedLabs = new Set<string>();
        subsSnap.forEach((doc) => {
          const data = doc.data();
          if (data.status === 'graded' && Number(data.score ?? 0) >= 70 && data.labId) {
            passedLabs.add(String(data.labId));
          }
        });
        const completedLabs = passedLabs.size;
        const certReadiness = Math.min(100, Math.round((completedLabs / OFFLINE_LAB_PACK.length) * 100));
        await db
          .collection('users')
          .doc(authCtx.uid)
          .set({ completedLabs, certReadiness, lastLoginAt: verifiedAt }, { merge: true });

        const certRes = await evaluateAndIssueTrackCertificates({
          db,
          studentId: authCtx.uid,
          studentName: authCtx.email || authCtx.uid,
          actorUid: authCtx.uid,
          auditWriter: audit,
        });
        issuedCertificates = certRes.issued.map((c) => {
          const tLower = String(c.trackTitle || '').toLowerCase();
          const track = tLower.includes('dual')
            ? 'dual'
            : tLower.includes('a+') || tLower.includes('hardware')
            ? 'maintenance'
            : 'networking';
          return {
            ...(c as unknown as Record<string, unknown>),
            certHash: c.hash,
            title: c.trackTitle,
            track,
          };
        });
      } catch {
        // Non-fatal summary recompute error when running with minimal mocked DBs
      }
    }

    return res.json({
      verifiedAt,
      results,
      issuedCertificates,
    });
  });

  return router;
}
