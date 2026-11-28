import type { CohortRecord } from './cohortAnalytics';

export type Sm2Quality = 0 | 1 | 2 | 3; // 0 = Again, 1 = Hard, 2 = Good, 3 = Easy

export type StudyMilestoneSource = 'learner' | 'cohort';
export type StudyMilestoneStatus = 'active' | 'achieved' | 'archived';
export type StudyPacingStatus = 'ahead' | 'on_track' | 'catch_up';

export interface StudyMilestoneRecord {
  id: string;
  userId: string;
  titleEn: string;
  titleFr: string;
  targetCert: string;
  track: 'networking' | 'maintenance' | 'dual';
  targetDate: string; // YYYY-MM-DD
  targetReadiness: number; // 50..100
  status: StudyMilestoneStatus;
  source?: StudyMilestoneSource;
  cohortId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudyPlanStep {
  id: string;
  dayNumber: number;
  domain: string;
  titleEn: string;
  titleFr: string;
  actionType: 'cli_lab' | 'hardware_3d' | 'quiz' | 'flashcards' | 'reading';
  targetId: string;
  estimatedMinutes: number;
  completed: boolean;
  scheduledDate?: string; // YYYY-MM-DD
  completedAt?: string; // ISO timestamp
  rationaleEn: string;
  rationaleFr: string;
}

export interface StudyPlanRecord {
  id: string;
  userId: string;
  targetCert: string;
  track: 'networking' | 'maintenance' | 'dual';
  weakestDomains: string[];
  summaryEn: string;
  summaryFr: string;
  steps: StudyPlanStep[];
  primaryMilestoneId?: string;
  primaryMilestoneDate?: string;
  dailyGoalMinutes?: number;
  completedMinutesToday?: number;
  lastCalculatedDate?: string;
  pacingStatus?: StudyPacingStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectedMilestone extends StudyMilestoneRecord {
  daysRemaining: number;
  source: StudyMilestoneSource;
}

export interface DailyGoalSnapshot {
  todayIso: string;
  dailyMinutesTarget: number;
  completedMinutesToday: number;
  remainingMinutesToday: number;
  progressPercent: number;
  dueFlashcardsCount: number;
  flashcardMinutesEstimate: number;
  flashcardsReviewedToday: number;
  tasksDueToday: StudyPlanStep[];
  nextActionableStep: StudyPlanStep | null;
  overdueTasksCount: number;
  totalRemainingPlanMinutes: number;
  nextMilestone: ProjectedMilestone | null;
  allActiveMilestones: ProjectedMilestone[];
  pacingStatus: StudyPacingStatus;
  capacityWarning: boolean;
}

export interface FlashcardRecord {
  id: string;
  userId: string;
  domain: string;
  track: 'networking' | 'maintenance' | 'dual';
  frontEn: string;
  frontFr: string;
  backEn: string;
  backFr: string;
  hintEn?: string;
  hintFr?: string;
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  nextReviewAt: string;
  lastReviewedAt?: string;
  reviewCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceSessionRecord {
  id: string;
  cohortId: string;
  cohortCode?: string;
  cohortName?: string;
  hostUid: string;
  hostName: string;
  hostRole: string;
  bay?: string;
  reservationId?: string;
  code: string;
  active: boolean;
  durationMinutes: number;
  checkInCount: number;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface AlertDispatchRecord {
  id: string;
  ruleCode: 'ATT-01' | 'ASSESS-02';
  studentId: string;
  studentName: string;
  guardianId: string;
  channel: 'portal' | 'email' | 'sms' | 'webhook';
  severity: 'high' | 'medium';
  summaryEn: string;
  summaryFr: string;
  consentVerified: boolean;
  triggeredByUid: string;
  createdAt: string;
}

export interface PublicPortfolioDomainScore {
  domain: string;
  masteryPercent: number;
  evidenceCount: number;
}

export interface PublicPortfolioRecord {
  uid: string;
  enabled: boolean;
  displayName: string;
  headlineEn: string;
  headlineFr: string;
  track: 'networking' | 'maintenance' | 'dual' | 'none';
  certReadiness: number;
  completedLabs: number;
  domainScores: PublicPortfolioDomainScore[];
  verifiedCertIds: string[];
  clearedLabTitles: string[];
  updatedAt: string;
}

export interface AiGeneratedQuestionItem {
  id: string;
  domain: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Hard';
  questionEn: string;
  questionFr: string;
  optionsEn: string[];
  optionsFr: string[];
  correctIndex: number;
  explanationEn: string;
  explanationFr: string;
}

/**
 * Pure deterministic SM-2 spaced repetition scheduler.
 * Quality scale:
 *  0 = Again (lapse -> reset repetitions, review in 1 day, ease -0.20)
 *  1 = Hard  (short step, ease -0.15)
 *  2 = Good  (standard SM-2 progression)
 *  3 = Easy  (accelerated progression, ease +0.15)
 */
export function computeSm2NextState(
  card: Pick<FlashcardRecord, 'intervalDays' | 'easeFactor' | 'repetitions' | 'reviewCount'>,
  quality: Sm2Quality,
  nowMs: number = Date.now()
): {
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  nextReviewAt: string;
  lastReviewedAt: string;
  reviewCount: number;
} {
  let ease = Number.isFinite(card.easeFactor) ? card.easeFactor : 2.5;
  let reps = Math.max(0, Math.round(card.repetitions || 0));
  let interval = Math.max(0, Number(card.intervalDays || 0));

  if (quality === 0) {
    reps = 0;
    interval = 1;
    ease = Math.max(1.3, Number((ease - 0.2).toFixed(2)));
  } else if (quality === 1) {
    reps = Math.max(1, reps);
    interval = reps === 1 ? 1 : Math.max(2, Math.round(interval * 1.2));
    ease = Math.max(1.3, Number((ease - 0.15).toFixed(2)));
  } else if (quality === 2) {
    if (reps === 0) {
      interval = 1;
    } else if (reps === 1) {
      interval = 6;
    } else {
      interval = Math.max(2, Math.round(interval * ease));
    }
    reps += 1;
  } else {
    if (reps === 0) {
      interval = 4;
    } else if (reps === 1) {
      interval = 8;
    } else {
      interval = Math.max(4, Math.round(interval * ease * 1.3));
    }
    reps += 1;
    ease = Math.min(3.2, Number((ease + 0.15).toFixed(2)));
  }

  const nextReviewMs = nowMs + interval * 86_400_000;
  return {
    intervalDays: interval,
    easeFactor: ease,
    repetitions: reps,
    nextReviewAt: new Date(nextReviewMs).toISOString(),
    lastReviewedAt: new Date(nowMs).toISOString(),
    reviewCount: (card.reviewCount || 0) + 1,
  };
}

export interface EarlyWarningStudentInput {
  studentId: string;
  studentName: string;
  consentStatus: 'granted' | 'pending' | 'revoked';
  attendanceRate: number | null;
  recentScores: number[]; // Most recent first, 0-100
}

export interface EarlyWarningRulePolicy {
  guardianId: string;
  attFloor: number;
  failThreshold: number;
  preferredChannel: 'portal' | 'email' | 'sms' | 'webhook';
  enforceAdultStudentConsent: boolean;
  allowedSections: Array<'attendance' | 'grades' | 'certificates' | 'fees'>;
  passingScore?: number;
}

export interface EvaluatedWarningCandidate {
  ruleCode: 'ATT-01' | 'ASSESS-02';
  studentId: string;
  studentName: string;
  guardianId: string;
  channel: 'portal' | 'email' | 'sms' | 'webhook';
  severity: 'high' | 'medium';
  summaryEn: string;
  summaryFr: string;
  consentVerified: boolean;
}

/**
 * Evaluates ATT-01 (attendance below attFloor) and ASSESS-02 (consecutive failures >= failThreshold)
 * while strictly honoring adult student consent and admin guardianAllowedSections policy.
 */
export function evaluateEarlyWarningCandidates(
  students: EarlyWarningStudentInput[],
  policy: EarlyWarningRulePolicy
): EvaluatedWarningCandidate[] {
  const passMark = policy.passingScore ?? 70;
  const canInspectAttendance = policy.allowedSections.includes('attendance');
  const canInspectGrades = policy.allowedSections.includes('grades');
  const results: EvaluatedWarningCandidate[] = [];

  for (const stu of students) {
    const consentOk = !policy.enforceAdultStudentConsent || stu.consentStatus === 'granted';
    if (!consentOk) {
      continue;
    }

    if (
      canInspectAttendance &&
      stu.attendanceRate !== null &&
      stu.attendanceRate < policy.attFloor
    ) {
      results.push({
        ruleCode: 'ATT-01',
        studentId: stu.studentId,
        studentName: stu.studentName,
        guardianId: policy.guardianId,
        channel: policy.preferredChannel,
        severity: stu.attendanceRate < Math.max(50, policy.attFloor - 15) ? 'high' : 'medium',
        summaryEn: `Attendance warning: ${stu.studentName} is at ${stu.attendanceRate}% (below ${policy.attFloor}% policy floor).`,
        summaryFr: `Alerte assiduité : ${stu.studentName} est à ${stu.attendanceRate}% (sous le seuil de ${policy.attFloor}%).`,
        consentVerified: true,
      });
    }

    if (canInspectGrades && stu.recentScores.length >= policy.failThreshold) {
      let consecutiveFails = 0;
      for (const score of stu.recentScores) {
        if (score < passMark) {
          consecutiveFails += 1;
        } else {
          break;
        }
      }
      if (consecutiveFails >= policy.failThreshold) {
        results.push({
          ruleCode: 'ASSESS-02',
          studentId: stu.studentId,
          studentName: stu.studentName,
          guardianId: policy.guardianId,
          channel: policy.preferredChannel,
          severity: 'high',
          summaryEn: `Assessment alert: ${stu.studentName} recorded ${consecutiveFails} consecutive failing scores (<${passMark}%).`,
          summaryFr: `Alerte évaluation : ${stu.studentName} a cumulé ${consecutiveFails} scores insuffisants consécutifs (<${passMark}%).`,
          consentVerified: true,
        });
      }
    }
  }

  return results;
}

export function validateNetMentorYaml(yaml: string): {
  valid: boolean;
  errors: string[];
  labId: string;
  title: string;
  targetCert: string;
} {
  const errors: string[] = [];
  if (!yaml.includes('lab_id:')) errors.push('Missing required "lab_id:" header');
  if (!yaml.includes('topology:')) errors.push('Missing required "topology:" section');
  if (!yaml.includes('rubrics:')) errors.push('Missing required "rubrics:" grading criteria');

  const labIdMatch = yaml.match(/lab_id:\s*"?([^"\n]+)"?/);
  const titleMatch = yaml.match(/title:\s*"?([^"\n]+)"?/);
  const certMatch = yaml.match(/target_certification:\s*"?([^"\n]+)"?/);

  return {
    valid: errors.length === 0,
    errors,
    labId: (labIdMatch?.[1] || 'LAB-CUSTOM-01').trim(),
    title: (titleMatch?.[1] || 'Custom Lab Scenario').trim(),
    targetCert: (certMatch?.[1] || 'Cisco CCNA / CompTIA A+').trim(),
  };
}

export function generateSessionCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

const MS_PER_DAY = 86_400_000;

export function toCalendarDateIso(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  if (Number.isNaN(d.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  return d.toISOString().slice(0, 10);
}

export function normalizeDateIso(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const parsed = Date.parse(`${trimmed}T00:00:00.000Z`);
  return Number.isNaN(parsed) ? null : trimmed;
}

export function diffCalendarDays(fromDateIso: string, toDateIso: string): number {
  const fromNorm = normalizeDateIso(fromDateIso);
  const toNorm = normalizeDateIso(toDateIso);
  if (!fromNorm || !toNorm) return 0;
  const fromMs = Date.parse(`${fromNorm}T00:00:00.000Z`);
  const toMs = Date.parse(`${toNorm}T00:00:00.000Z`);
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

export function addCalendarDays(baseDateIso: string, daysToAdd: number): string {
  const norm = normalizeDateIso(baseDateIso) || toCalendarDateIso();
  const baseMs = Date.parse(`${norm}T00:00:00.000Z`);
  return new Date(baseMs + Math.round(daysToAdd) * MS_PER_DAY).toISOString().slice(0, 10);
}

export function projectCohortMilestones(
  cohorts: CohortRecord[],
  userId: string
): StudyMilestoneRecord[] {
  if (!userId || !Array.isArray(cohorts)) return [];
  const results: StudyMilestoneRecord[] = [];

  for (const cohort of cohorts) {
    if (!cohort || (cohort.status !== 'active' && cohort.status !== 'planned')) continue;
    const isEnrolled = Array.isArray(cohort.studentIds) && cohort.studentIds.includes(userId);
    if (!isEnrolled) continue;
    const targetDate = normalizeDateIso(cohort.endDate);
    if (!targetDate) continue;

    const cert =
      cohort.targetCert ||
      (cohort.track === 'maintenance'
        ? 'CompTIA A+ 220-1101/1102'
        : cohort.track === 'networking'
        ? 'Cisco CCNA 200-301'
        : 'Cisco CCNA + CompTIA A+');

    results.push({
      id: `cohort_${cohort.id}`,
      userId,
      titleEn: `${cohort.name} Cohort Deadline`,
      titleFr: `Échéance cohorte ${cohort.name}`,
      targetCert: cert,
      track: cohort.track || 'dual',
      targetDate,
      targetReadiness: 80,
      status: 'active',
      source: 'cohort',
      cohortId: cohort.id,
      createdAt: cohort.createdAt,
      updatedAt: cohort.updatedAt,
    });
  }

  return results;
}

export function mergeUpcomingMilestones(
  personalMilestones: StudyMilestoneRecord[],
  cohorts: CohortRecord[],
  userId: string,
  todayIso: string = toCalendarDateIso()
): ProjectedMilestone[] {
  const personal = (personalMilestones || [])
    .filter((m) => m && m.status === 'active' && Boolean(normalizeDateIso(m.targetDate)))
    .map((m) => ({
      ...m,
      source: (m.source === 'cohort' ? 'cohort' : 'learner') as StudyMilestoneSource,
      targetDate: normalizeDateIso(m.targetDate)!,
      daysRemaining: diffCalendarDays(todayIso, m.targetDate),
    }));

  const cohortDerived = projectCohortMilestones(cohorts || [], userId).map((m) => ({
    ...m,
    source: 'cohort' as StudyMilestoneSource,
    daysRemaining: diffCalendarDays(todayIso, m.targetDate),
  }));

  const combined = [...personal, ...cohortDerived];
  // Deduplicate by id
  const dedup = new Map<string, ProjectedMilestone>();
  for (const m of combined) {
    if (!dedup.has(m.id)) {
      dedup.set(m.id, m);
    }
  }

  return Array.from(dedup.values()).sort((a, b) => {
    const aPast = a.daysRemaining < 0 ? 1 : 0;
    const bPast = b.daysRemaining < 0 ? 1 : 0;
    if (aPast !== bPast) return aPast - bPast;
    if (a.daysRemaining !== b.daysRemaining) return a.daysRemaining - b.daysRemaining;
    return a.source === b.source ? a.titleEn.localeCompare(b.titleEn) : a.source === 'learner' ? -1 : 1;
  });
}

export function assignStepScheduleDates(
  steps: StudyPlanStep[],
  nextMilestoneDate?: string | null,
  todayIso: string = toCalendarDateIso()
): StudyPlanStep[] {
  if (!Array.isArray(steps) || steps.length === 0) return [];
  const normMilestone = normalizeDateIso(nextMilestoneDate);
  const rawDaysRemaining = normMilestone ? diffCalendarDays(todayIso, normMilestone) : 7;
  const horizonDays = Math.max(1, Math.min(14, rawDaysRemaining <= 0 ? 1 : rawDaysRemaining));

  const ordered = [...steps].sort((a, b) => (a.dayNumber || 1) - (b.dayNumber || 1));
  const maxDayNum = Math.max(1, ...ordered.map((s) => Math.max(1, s.dayNumber || 1)));

  return steps.map((step, idx) => {
    if (step.completed && normalizeDateIso(step.scheduledDate)) {
      return step;
    }
    const existingDate = normalizeDateIso(step.scheduledDate);
    if (existingDate && (!normMilestone || existingDate <= normMilestone)) {
      return { ...step, scheduledDate: existingDate };
    }

    const dayVal = Math.max(1, step.dayNumber || idx + 1);
    let offset = 0;
    if (horizonDays === 1) {
      offset = 0;
    } else if (maxDayNum <= horizonDays) {
      offset = Math.min(horizonDays - 1, dayVal - 1);
    } else {
      const ratio = ordered.length <= 1 ? 0 : (dayVal - 1) / Math.max(1, maxDayNum - 1);
      offset = Math.min(horizonDays - 1, Math.floor(ratio * (horizonDays - 1)));
    }
    return {
      ...step,
      scheduledDate: addCalendarDays(todayIso, offset),
    };
  });
}

export function recalculateDailyStudyGoal(input: {
  plan?: StudyPlanRecord | null;
  milestones?: StudyMilestoneRecord[];
  cohorts?: CohortRecord[];
  userId: string;
  cards?: FlashcardRecord[];
  recentScores?: number[];
  completedLabsCount?: number;
  nowMs?: number;
}): DailyGoalSnapshot {
  const nowMs = input.nowMs ?? Date.now();
  const todayIso = toCalendarDateIso(nowMs);
  const allActiveMilestones = mergeUpcomingMilestones(
    input.milestones || [],
    input.cohorts || [],
    input.userId,
    todayIso
  );

  // Pick nearest upcoming milestone (daysRemaining >= 0), or most recent overdue active milestone
  const nextMilestone =
    allActiveMilestones.find((m) => m.daysRemaining >= 0) || allActiveMilestones[0] || null;

  const cards = Array.isArray(input.cards) ? input.cards : [];
  const dueCards = cards.filter((c) => {
    const t = Date.parse(c.nextReviewAt);
    return Number.isNaN(t) || t <= nowMs;
  });
  const flashcardsReviewedToday = cards.filter(
    (c) => normalizeDateIso(c.lastReviewedAt) === todayIso
  ).length;
  const flashcardMinutesEstimate = Math.ceil(dueCards.length * 1.5);
  const flashcardMinutesCompletedToday = Math.round(flashcardsReviewedToday * 1.5);

  const rawSteps = input.plan?.steps || [];
  const scheduledSteps = assignStepScheduleDates(
    rawSteps,
    nextMilestone?.targetDate || input.plan?.primaryMilestoneDate || null,
    todayIso
  );

  let stepMinutesCompletedToday = 0;
  let totalRemainingPlanMinutes = 0;
  const tasksDueToday: StudyPlanStep[] = [];
  let overdueTasksCount = 0;

  for (const step of scheduledSteps) {
    const mins = Math.max(5, Math.round(step.estimatedMinutes || 20));
    const stepDate = normalizeDateIso(step.scheduledDate);
    if (step.completed) {
      const completedDate = normalizeDateIso(step.completedAt);
      if (completedDate === todayIso || (!completedDate && stepDate === todayIso)) {
        stepMinutesCompletedToday += mins;
      }
    } else {
      totalRemainingPlanMinutes += mins;
      if (!stepDate || stepDate <= todayIso) {
        tasksDueToday.push(step);
        if (stepDate && stepDate < todayIso) {
          overdueTasksCount += 1;
        }
      }
    }
  }

  const completedMinutesToday = stepMinutesCompletedToday + flashcardMinutesCompletedToday;

  // Baseline load when no adaptive plan exists yet (responds to completed labs & recent scores)
  let zeroStatePoolMinutes = 0;
  if (!input.plan) {
    const clearedLabs = Math.max(0, input.completedLabsCount || 0);
    const avgScore =
      Array.isArray(input.recentScores) && input.recentScores.length > 0
        ? input.recentScores.reduce((acc, s) => acc + s, 0) / input.recentScores.length
        : 65;
    const scorePenalty = avgScore < 70 ? 45 : avgScore < 85 ? 20 : 0;
    zeroStatePoolMinutes = Math.max(45, 160 - clearedLabs * 15 + scorePenalty);
  }

  const totalPoolToday =
    totalRemainingPlanMinutes + flashcardMinutesEstimate + completedMinutesToday + zeroStatePoolMinutes;

  const daysWindow = nextMilestone ? Math.max(1, nextMilestone.daysRemaining) : 7;
  const rawDailyTarget = totalPoolToday > 0 ? Math.ceil(totalPoolToday / daysWindow) : 0;

  const hasRemainingWork =
    totalRemainingPlanMinutes + flashcardMinutesEstimate + zeroStatePoolMinutes > 0;
  const dailyMinutesTarget =
    rawDailyTarget === 0
      ? Math.max(15, completedMinutesToday)
      : Math.min(120, Math.max(15, rawDailyTarget));

  const capacityWarning = rawDailyTarget > 120;
  const remainingMinutesToday = hasRemainingWork
    ? Math.max(0, dailyMinutesTarget - completedMinutesToday)
    : 0;
  const progressPercent =
    dailyMinutesTarget > 0
      ? Math.min(100, Math.round((completedMinutesToday / dailyMinutesTarget) * 100))
      : 100;

  const firstIncomplete = scheduledSteps.find((s) => !s.completed) || null;
  const nextActionableStep = tasksDueToday[0] || firstIncomplete;

  let pacingStatus: StudyPacingStatus = 'on_track';
  if (
    overdueTasksCount > 0 ||
    (nextMilestone !== null && nextMilestone.daysRemaining <= 3 && remainingMinutesToday > 45) ||
    rawDailyTarget > 75
  ) {
    pacingStatus = 'catch_up';
  } else if (
    (dailyMinutesTarget > 0 && completedMinutesToday >= dailyMinutesTarget) ||
    (!hasRemainingWork && scheduledSteps.length > 0)
  ) {
    pacingStatus = 'ahead';
  }

  return {
    todayIso,
    dailyMinutesTarget,
    completedMinutesToday,
    remainingMinutesToday,
    progressPercent,
    dueFlashcardsCount: dueCards.length,
    flashcardMinutesEstimate,
    flashcardsReviewedToday,
    tasksDueToday,
    nextActionableStep,
    overdueTasksCount,
    totalRemainingPlanMinutes,
    nextMilestone,
    allActiveMilestones,
    pacingStatus,
    capacityWarning,
  };
}
