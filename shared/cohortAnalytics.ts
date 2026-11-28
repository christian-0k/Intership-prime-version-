export type CohortTrack = 'networking' | 'maintenance' | 'dual';
export type CohortStatus = 'active' | 'planned' | 'completed' | 'archived';

export interface CohortRecord {
  id: string;
  name: string;
  code: string;
  track: CohortTrack;
  instructorId: string;
  instructorName?: string;
  orgName?: string;
  studentIds: string[];
  targetCert?: string;
  status: CohortStatus;
  startDate?: string;
  endDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CohortStudentSummary {
  id: string;
  name: string;
  email: string;
  track: string;
  completedLabs?: number;
  totalLabs?: number;
  certReadiness: number;
  status?: string;
}

export interface CohortSubmissionSummary {
  id: string;
  studentId: string;
  score: number;
  maxScore?: number;
  status: string;
}

export interface CohortQuizSummary {
  id: string;
  userId: string;
  track?: string;
  passed: boolean;
  percentage?: number;
}

export interface CohortGradeSummary {
  id: string;
  studentId: string;
  score: number;
}

export interface CohortCertSummary {
  id: string;
  studentId: string;
  status: 'AUTHENTIC' | 'REVOKED';
  trackTitle?: string;
}

export interface PerCohortMetricRow {
  cohortId: string;
  code: string;
  name: string;
  track: CohortTrack;
  status: CohortStatus;
  enrolledCount: number;
  avgReadiness: number;
  quizPassRate: number | null;
  labPassRate: number | null;
  avgGrade: number | null;
  certsIssued: number;
}

export interface TrackAnalyticsBucket {
  track: CohortTrack;
  count: number;
  avgReadiness: number;
  certsIssued: number;
}

export interface CohortAnalyticsSummary {
  selectedCohortId: string | 'all';
  totalStudents: number;
  avgReadiness: number;
  quizPassRate: number | null;
  labPassRate: number | null;
  avgGrade: number | null;
  authenticCertsCount: number;
  atRiskStudents: CohortStudentSummary[];
  filteredStudents: CohortStudentSummary[];
  trackBreakdown: TrackAnalyticsBucket[];
  perCohortMetrics: PerCohortMetricRow[];
}

export function computeCohortAnalytics(params: {
  cohorts: CohortRecord[];
  students: CohortStudentSummary[];
  submissions: CohortSubmissionSummary[];
  grades: CohortGradeSummary[];
  quizAttempts: CohortQuizSummary[];
  certificates: CohortCertSummary[];
  selectedCohortId?: string | 'all';
}): CohortAnalyticsSummary {
  const selectedCohortId = params.selectedCohortId || 'all';
  const cohortMap = new Map(params.cohorts.map((c) => [c.id, c]));
  const selectedCohort = selectedCohortId === 'all' ? null : cohortMap.get(selectedCohortId) || null;

  const memberSet = selectedCohort ? new Set(selectedCohort.studentIds || []) : null;
  const filteredStudents = memberSet
    ? params.students.filter((s) => memberSet.has(s.id))
    : params.students;
  const studentIdsSet = new Set(filteredStudents.map((s) => s.id));

  const scopedSubs = memberSet
    ? params.submissions.filter((sub) => studentIdsSet.has(sub.studentId))
    : params.submissions;
  const scopedGrades = memberSet
    ? params.grades.filter((g) => studentIdsSet.has(g.studentId))
    : params.grades;
  const scopedQuizzes = memberSet
    ? params.quizAttempts.filter((q) => studentIdsSet.has(q.userId))
    : params.quizAttempts;
  const scopedCerts = memberSet
    ? params.certificates.filter((c) => c.status === 'AUTHENTIC' && studentIdsSet.has(c.studentId))
    : params.certificates.filter((c) => c.status === 'AUTHENTIC');

  const avgReadiness =
    filteredStudents.length > 0
      ? Math.round(
          filteredStudents.reduce((acc, s) => acc + Number(s.certReadiness || 0), 0) /
            filteredStudents.length
        )
      : 0;

  const passedQuizzes = scopedQuizzes.filter((q) => q.passed).length;
  const quizPassRate =
    scopedQuizzes.length > 0 ? Math.round((passedQuizzes / scopedQuizzes.length) * 100) : null;

  const passedLabs = scopedSubs.filter((sub) => {
    const pct = Math.round((Number(sub.score || 0) / Math.max(1, Number(sub.maxScore || 100))) * 100);
    return sub.status === 'graded' && pct >= 70;
  }).length;
  const labPassRate =
    scopedSubs.length > 0 ? Math.round((passedLabs / scopedSubs.length) * 100) : null;

  const avgGrade =
    scopedGrades.length > 0
      ? Math.round(scopedGrades.reduce((acc, g) => acc + Number(g.score || 0), 0) / scopedGrades.length)
      : null;

  const atRiskStudents = filteredStudents.filter((s) => Number(s.certReadiness || 0) < 60);

  const trackBuckets: Record<CohortTrack, { count: number; readinessSum: number; certs: number }> = {
    networking: { count: 0, readinessSum: 0, certs: 0 },
    maintenance: { count: 0, readinessSum: 0, certs: 0 },
    dual: { count: 0, readinessSum: 0, certs: 0 },
  };
  for (const st of filteredStudents) {
    const tr: CohortTrack =
      st.track === 'networking' || st.track === 'maintenance' ? st.track : 'dual';
    trackBuckets[tr].count += 1;
    trackBuckets[tr].readinessSum += Number(st.certReadiness || 0);
  }
  for (const cert of scopedCerts) {
    const title = (cert.trackTitle || '').toLowerCase();
    const tr: CohortTrack = title.includes('dual')
      ? 'dual'
      : title.includes('a+') || title.includes('hardware')
      ? 'maintenance'
      : 'networking';
    trackBuckets[tr].certs += 1;
  }

  const trackBreakdown: TrackAnalyticsBucket[] = (['networking', 'maintenance', 'dual'] as const).map(
    (track) => ({
      track,
      count: trackBuckets[track].count,
      avgReadiness:
        trackBuckets[track].count > 0
          ? Math.round(trackBuckets[track].readinessSum / trackBuckets[track].count)
          : 0,
      certsIssued: trackBuckets[track].certs,
    })
  );

  const studentById = new Map(params.students.map((s) => [s.id, s]));
  const perCohortMetrics: PerCohortMetricRow[] = params.cohorts.map((c) => {
    const ids = new Set(c.studentIds || []);
    const cStudents = Array.from(ids)
      .map((id) => studentById.get(id))
      .filter((s): s is CohortStudentSummary => Boolean(s));
    const cSubs = params.submissions.filter((s) => ids.has(s.studentId));
    const cGrades = params.grades.filter((g) => ids.has(g.studentId));
    const cQuizzes = params.quizAttempts.filter((q) => ids.has(q.userId));
    const cCerts = params.certificates.filter(
      (cert) => cert.status === 'AUTHENTIC' && ids.has(cert.studentId)
    );

    const cAvgReadiness =
      cStudents.length > 0
        ? Math.round(cStudents.reduce((acc, s) => acc + Number(s.certReadiness || 0), 0) / cStudents.length)
        : 0;
    const cQuizPassRate =
      cQuizzes.length > 0
        ? Math.round((cQuizzes.filter((q) => q.passed).length / cQuizzes.length) * 100)
        : null;
    const cLabPassRate =
      cSubs.length > 0
        ? Math.round(
            (cSubs.filter(
              (sub) =>
                sub.status === 'graded' &&
                Math.round((Number(sub.score || 0) / Math.max(1, Number(sub.maxScore || 100))) * 100) >=
                  70
            ).length /
              cSubs.length) *
              100
          )
        : null;
    const cAvgGrade =
      cGrades.length > 0
        ? Math.round(cGrades.reduce((acc, g) => acc + Number(g.score || 0), 0) / cGrades.length)
        : null;

    return {
      cohortId: c.id,
      code: c.code,
      name: c.name,
      track: c.track,
      status: c.status,
      enrolledCount: ids.size,
      avgReadiness: cAvgReadiness,
      quizPassRate: cQuizPassRate,
      labPassRate: cLabPassRate,
      avgGrade: cAvgGrade,
      certsIssued: cCerts.length,
    };
  });

  return {
    selectedCohortId,
    totalStudents: filteredStudents.length,
    avgReadiness,
    quizPassRate,
    labPassRate,
    avgGrade,
    authenticCertsCount: scopedCerts.length,
    atRiskStudents,
    filteredStudents,
    trackBreakdown,
    perCohortMetrics,
  };
}

export function formatCohortAnalyticsCsv(summary: CohortAnalyticsSummary): string {
  const header = 'CohortID,Code,Name,Track,Status,EnrolledStudents,AvgReadinessPct,QuizPassRatePct,LabPassRatePct,AvgGradePct,CertificatesIssued\n';
  const rows = summary.perCohortMetrics
    .map((row) =>
      [
        row.cohortId,
        row.code,
        row.name,
        row.track,
        row.status,
        row.enrolledCount,
        `${row.avgReadiness}%`,
        row.quizPassRate !== null ? `${row.quizPassRate}%` : 'N/A',
        row.labPassRate !== null ? `${row.labPassRate}%` : 'N/A',
        row.avgGrade !== null ? `${row.avgGrade}%` : 'N/A',
        row.certsIssued,
      ]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(',')
    )
    .join('\n');
  return header + rows;
}
