import React, { useState, useEffect, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { OfflineProvider } from './context/OfflineContext';
import { PlatformConfigProvider, usePlatformConfig } from './context/PlatformConfigContext';
import { StudyGoalProvider } from './context/StudyGoalContext';
import { useVisitedPageCache } from './hooks/useVisitedPageCache';

// Common (Shell)
import { Navbar } from './components/common/Navbar';
import { Footer } from './components/common/Footer';
import { LiveChatbot } from './components/common/LiveChatbot';
import { OfflineStatusBanner } from './components/pwa/OfflineStatusBanner';
import { EnrollmentModal } from './components/landing/EnrollmentModal';
import { AuthLayout } from './components/auth/AuthLayout';
import { RequireAuth, RequireRole } from './components/auth/RouteGuards';

const lazyNamed = <T extends Record<string, React.ComponentType<any>>, K extends keyof T>(
  loader: () => Promise<T>,
  key: K
) => lazy(() => loader().then((m) => ({ default: m[key] })));

// Landing (Lazy)
const HeroSection = lazyNamed(() => import('./components/landing/HeroSection'), 'HeroSection');
const FeaturesSection = lazyNamed(() => import('./components/landing/FeaturesSection'), 'FeaturesSection');
const InteractiveSandboxDemo = lazyNamed(
  () => import('./components/landing/InteractiveSandboxDemo'),
  'InteractiveSandboxDemo'
);
const CurriculumSection = lazyNamed(() => import('./components/landing/CurriculumSection'), 'CurriculumSection');
const TestimonialsSection = lazyNamed(
  () => import('./components/landing/TestimonialsSection'),
  'TestimonialsSection'
);
const FaqSection = lazyNamed(() => import('./components/landing/FaqSection'), 'FaqSection');
const CallToActionBanner = lazyNamed(() => import('./components/landing/CallToActionBanner'), 'CallToActionBanner');

// Public Pages (Lazy)
const CourseCatalogPage = lazyNamed(() => import('./components/public/CourseCatalogPage'), 'CourseCatalogPage');
const CourseDetailPage = lazyNamed(() => import('./components/public/CourseDetailPage'), 'CourseDetailPage');
const PublicCertificateVerification = lazyNamed(
  () => import('./components/public/PublicCertificateVerification'),
  'PublicCertificateVerification'
);
const PublicPortfolioView = lazyNamed(
  () => import('./components/public/PublicPortfolioView'),
  'PublicPortfolioView'
);
const ForBusinessDemoPage = lazyNamed(() => import('./components/public/ForBusinessDemoPage'), 'ForBusinessDemoPage');

// Auth & Approval Pages (Lazy)
const LoginPage = lazyNamed(() => import('./components/auth/LoginPage'), 'LoginPage');
const SignupPage = lazyNamed(() => import('./components/auth/SignupPage'), 'SignupPage');
const ForgotPasswordPage = lazyNamed(() => import('./components/auth/ForgotPasswordPage'), 'ForgotPasswordPage');
const VerifyEmailPage = lazyNamed(() => import('./components/auth/VerifyEmailPage'), 'VerifyEmailPage');
const ResetPasswordPage = lazyNamed(() => import('./components/auth/ResetPasswordPage'), 'ResetPasswordPage');
const PendingApprovalPage = lazyNamed(() => import('./components/auth/PendingApprovalPage'), 'PendingApprovalPage');
const SuspendedPage = lazyNamed(() => import('./components/auth/SuspendedPage'), 'SuspendedPage');

// Learner Portal (Lazy)
const StudentDashboard = lazyNamed(() => import('./components/dashboard/StudentDashboard'), 'StudentDashboard');
const CoursePlayerView = lazyNamed(() => import('./components/learner/CoursePlayerView'), 'CoursePlayerView');
const InteractiveLabsView = lazyNamed(() => import('./components/learner/InteractiveLabsView'), 'InteractiveLabsView');
const QuizEngineView = lazyNamed(() => import('./components/learner/QuizEngineView'), 'QuizEngineView');
const SkillsProgressView = lazyNamed(() => import('./components/learner/SkillsProgressView'), 'SkillsProgressView');
const StudyPlannerView = lazyNamed(() => import('./components/learner/StudyPlannerView'), 'StudyPlannerView');
const LiveCheckInView = lazyNamed(() => import('./components/attendance/LiveCheckInView'), 'LiveCheckInView');
const StudentProfileView = lazyNamed(() => import('./components/learner/StudentProfileView'), 'StudentProfileView');
const DownloadManagerView = lazyNamed(() => import('./components/learner/DownloadManagerView'), 'DownloadManagerView');
const HardwareLab3DView = lazyNamed(() => import('./components/labs3d/HardwareLab3DView'), 'HardwareLab3DView');
const DiagramAnimatorStudioView = lazyNamed(
  () => import('./components/studio/DiagramAnimatorStudioView'),
  'DiagramAnimatorStudioView'
);

// Instructor Portal (Lazy)
const InstructorDashboard = lazyNamed(
  () => import('./components/instructor/InstructorDashboard'),
  'InstructorDashboard'
);
const LabAuthoringView = lazyNamed(() => import('./components/instructor/LabAuthoringView'), 'LabAuthoringView');
const InstructorGradebookView = lazyNamed(
  () => import('./components/instructor/InstructorSubViews'),
  'InstructorGradebookView'
);
const InstructorCohortsView = lazyNamed(
  () => import('./components/instructor/InstructorSubViews'),
  'InstructorCohortsView'
);
const InstructorQaView = lazyNamed(
  () => import('./components/instructor/InstructorSubViews'),
  'InstructorQaView'
);

// Lab Tech Portal (Lazy)
const LabOpsDashboard = lazyNamed(() => import('./components/lab_tech/LabOpsDashboard'), 'LabOpsDashboard');
const ConsumablesSparesView = lazyNamed(
  () => import('./components/lab_tech/ConsumablesSparesView'),
  'ConsumablesSparesView'
);
const LabMaintenanceFaultsView = lazyNamed(
  () => import('./components/lab_tech/LabMaintenanceFaultsView'),
  'LabMaintenanceFaultsView'
);
const LabScheduleView = lazyNamed(
  () => import('./components/lab_tech/LabScheduleView'),
  'LabScheduleView'
);

// Org Manager Portal (Lazy)
const OrgDashboard = lazyNamed(() => import('./components/org/OrgDashboard'), 'OrgDashboard');

// Guardian / Sponsor Portal (Lazy)
const GuardianDashboard = lazyNamed(() => import('./components/guardian/GuardianDashboard'), 'GuardianDashboard');

// Admin Portal (Lazy)
const AdminDashboard = lazyNamed(() => import('./components/admin/AdminDashboard'), 'AdminDashboard');

function PortalLayout({
  darkMode,
  onToggleTheme,
  allowDuringMaintenance = false,
  children,
}: {
  darkMode: boolean;
  onToggleTheme: () => void;
  allowDuringMaintenance?: boolean;
  children: React.ReactNode;
}) {
  const { user, navigateTo } = useAuth();
  const { settings } = usePlatformConfig();
  const { language, t } = useLanguage();

  const isSystemAdmin = user?.role === 'system_admin' && user?.status === 'active';
  const showMaintenanceGate = settings.maintenanceMode && !isSystemAdmin && !allowDuringMaintenance;

  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans transition-colors selection:bg-cyan-500 selection:text-slate-950">
      <Navbar darkMode={darkMode} onToggleTheme={onToggleTheme} />
      {settings.maintenanceMode && isSystemAdmin && (
        <div className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-300 dark:border-amber-500/40 px-4 py-2 text-xs font-mono text-amber-900 dark:text-amber-200 flex items-center justify-between">
          <span>
            MAINTENANCE MODE ACTIVE — Non-admin portal workspaces are currently paused.
          </span>
          <button
            onClick={() => navigateTo('admin_settings')}
            className="underline font-bold hover:opacity-80"
          >
            Security & Policies
          </button>
        </div>
      )}
      <main>
        {showMaintenanceGate ? (
          <div className="max-w-2xl mx-auto px-4 py-20 text-center">
            <div className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-slate-900 p-8 space-y-4">
              <div className="text-xs font-mono uppercase tracking-wider text-amber-700 dark:text-amber-400 font-bold">
                {t('sysadmin.maintenanceTitle')}
              </div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                {language === 'fr' ? 'Accès temporairement suspendu' : 'Workspace Temporarily Paused'}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {language === 'fr' ? settings.maintenanceMessageFr : settings.maintenanceMessageEn}
              </p>
              <div className="pt-2 flex justify-center gap-3">
                <button
                  onClick={() => navigateTo('landing')}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t('nav.home')}
                </button>
                <button
                  onClick={() => navigateTo('login')}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 text-xs font-mono font-bold"
                >
                  {t('nav.login')}
                </button>
              </div>
            </div>
          </div>
        ) : (
          children
        )}
      </main>
      <Footer />
      <LiveChatbot />
    </div>
  );
}

function MainAppShell() {
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [isEnrollModalOpen, setIsEnrollModalOpen] = useState(false);
  const [enrollModalTrack, setEnrollModalTrack] = useState('networking');

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  const toggleTheme = () => setDarkMode((prev) => !prev);

  const renderLanding = () => (
    <>
      <HeroSection
        onOpenEnrollModal={(tr) => {
          if (tr) setEnrollModalTrack(tr);
          setIsEnrollModalOpen(true);
        }}
        onScrollToSandbox={() => {
          const el = document.getElementById('sandbox');
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        }}
      />
      <FeaturesSection
        onOpenEnrollModal={() => setIsEnrollModalOpen(true)}
        onScrollToSandbox={() => {
          const el = document.getElementById('sandbox');
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        }}
      />
      <InteractiveSandboxDemo onOpenEnrollModal={() => setIsEnrollModalOpen(true)} />
      <CurriculumSection onOpenEnrollModal={() => setIsEnrollModalOpen(true)} />
      <TestimonialsSection />
      <FaqSection />
      <CallToActionBanner onOpenEnrollModal={() => setIsEnrollModalOpen(true)} />
    </>
  );

  const LandingWithCache: React.FC = () => {
    const { cms, settings } = usePlatformConfig();
    useVisitedPageCache({
      routeKey: 'public-landing',
      path: '/',
      title: 'NetMentor.AI Home',
      data: { cms, settings },
    });
    return renderLanding();
  };

  return (
    <>
      <OfflineStatusBanner />
      <Suspense
        fallback={
          <div className="min-h-screen bg-slate-950 flex items-center justify-center font-mono text-xs text-slate-400">
            Loading workspace...
          </div>
        }
      >
        <Routes>
        {/* Auth & Account Approval Routes */}
        <Route
          path="/login"
          element={
            <AuthLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <LoginPage />
            </AuthLayout>
          }
        />
        <Route
          path="/signup"
          element={
            <AuthLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <SignupPage />
            </AuthLayout>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <AuthLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <ForgotPasswordPage />
            </AuthLayout>
          }
        />
        <Route
          path="/verify-email"
          element={
            <AuthLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <VerifyEmailPage />
            </AuthLayout>
          }
        />
        <Route
          path="/reset-password"
          element={
            <AuthLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <ResetPasswordPage />
            </AuthLayout>
          }
        />
        <Route
          path="/pending-approval"
          element={
            <RequireAuth>
              <AuthLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
                <PendingApprovalPage />
              </AuthLayout>
            </RequireAuth>
          }
        />
        <Route
          path="/suspended"
          element={
            <RequireAuth>
              <AuthLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
                <SuspendedPage />
              </AuthLayout>
            </RequireAuth>
          }
        />

        {/* Standalone Dedicated Sandbox & Course Player */}
        <Route
          path="/learn"
          element={
            <RequireRole view="learn">
              <div className="min-h-screen bg-slate-950 font-sans">
                <CoursePlayerView />
              </div>
            </RequireRole>
          }
        />
        <Route
          path="/learn/:courseId/:lessonId"
          element={
            <RequireRole view="learn">
              <div className="min-h-screen bg-slate-950 font-sans">
                <CoursePlayerView />
              </div>
            </RequireRole>
          }
        />
        <Route
          path="/labs"
          element={
            <RequireRole view="labs">
              <div className="min-h-screen bg-slate-950 font-sans">
                <InteractiveLabsView />
              </div>
            </RequireRole>
          }
        />
        <Route
          path="/labs/:id"
          element={
            <RequireRole view="labs">
              <div className="min-h-screen bg-slate-950 font-sans">
                <InteractiveLabsView />
              </div>
            </RequireRole>
          }
        />
        <Route
          path="/3d-lab"
          element={
            <div className="min-h-screen bg-[#070b14] font-sans">
              <HardwareLab3DView />
            </div>
          }
        />

        {/* Public & Portal Routes inside Standard Shell */}
        <Route
          path="/"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme} allowDuringMaintenance>
              <LandingWithCache />
            </PortalLayout>
          }
        />
        <Route
          path="/courses"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme} allowDuringMaintenance>
              <CourseCatalogPage />
            </PortalLayout>
          }
        />
        <Route
          path="/courses/:slug"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme} allowDuringMaintenance>
              <CourseDetailPage />
            </PortalLayout>
          }
        />
        <Route
          path="/verify"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme} allowDuringMaintenance>
              <PublicCertificateVerification />
            </PortalLayout>
          }
        />
        <Route
          path="/verify/:hash"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme} allowDuringMaintenance>
              <PublicCertificateVerification />
            </PortalLayout>
          }
        />
        <Route
          path="/portfolio/:uid"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme} allowDuringMaintenance>
              <PublicPortfolioView />
            </PortalLayout>
          }
        />
        <Route
          path="/for-business"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme} allowDuringMaintenance>
              <ForBusinessDemoPage />
            </PortalLayout>
          }
        />

        {/* Learner Portal Routes */}
        <Route
          path="/dashboard"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="dashboard">
                <StudentDashboard />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/tutor"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="tutor">
                <StudentDashboard initialTab="tutor" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/quiz"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="quiz">
                <QuizEngineView />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/progress"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="progress">
                <SkillsProgressView />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/study"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="study">
                <StudyPlannerView />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/check-in"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="checkin">
                <LiveCheckInView />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/check-in/:code"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="checkin">
                <LiveCheckInView />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/profile"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="profile">
                <StudentProfileView />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/downloads"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="downloads">
                <DownloadManagerView />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/studio"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="studio">
                <DiagramAnimatorStudioView />
              </RequireRole>
            </PortalLayout>
          }
        />

        {/* Instructor Portal Routes */}
        <Route
          path="/teach"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="teach">
                <InstructorDashboard />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/teach/cohorts"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="teach_cohorts">
                <InstructorCohortsView />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/teach/gradebook"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="teach_gradebook">
                <InstructorGradebookView />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/teach/q-and-a"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="teach_qa">
                <InstructorQaView />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/teach/courses"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="teach_courses">
                <LabAuthoringView mode="courses" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/teach/labs"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="teach_labs">
                <LabAuthoringView mode="labs" />
              </RequireRole>
            </PortalLayout>
          }
        />

        {/* Lab Tech Portal Routes */}
        <Route
          path="/lab-ops"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="lab_ops">
                <LabOpsDashboard mode="overview" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/lab-ops/equipment"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="lab_ops_equipment">
                <LabOpsDashboard mode="equipment" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/lab-ops/maintenance"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="lab_ops_maintenance">
                <LabMaintenanceFaultsView mode="maintenance" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/lab-ops/faults"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="lab_ops_faults">
                <LabMaintenanceFaultsView mode="faults" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/lab-ops/spares"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="lab_ops_spares">
                <ConsumablesSparesView />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/lab-ops/schedule"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="lab_ops_schedule">
                <LabScheduleView />
              </RequireRole>
            </PortalLayout>
          }
        />

        {/* Org / Institution Manager Portal Routes */}
        <Route
          path="/org"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="org">
                <OrgDashboard activeSubView="overview" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/org/seats"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="org_seats">
                <OrgDashboard activeSubView="seats" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/org/reports"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="org_reports">
                <OrgDashboard activeSubView="reports" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/org/billing"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="org_billing">
                <OrgDashboard activeSubView="billing" />
              </RequireRole>
            </PortalLayout>
          }
        />

        {/* Guardian / Sponsor Portal Routes */}
        <Route
          path="/guardian"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="guardian">
                <GuardianDashboard activeSubView="overview" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/guardian/attendance"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="guardian_attendance">
                <GuardianDashboard activeSubView="attendance" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/guardian/grades"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="guardian_grades">
                <GuardianDashboard activeSubView="grades" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/guardian/alerts"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="guardian_alerts">
                <GuardianDashboard activeSubView="alerts" />
              </RequireRole>
            </PortalLayout>
          }
        />

        {/* Admin & System Admin Portal Routes */}
        <Route
          path="/admin"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="admin">
                <AdminDashboard initialTab="monitoring" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/admin/users"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="admin_users">
                <AdminDashboard initialTab="users" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/admin/students"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="admin_students">
                <AdminDashboard initialTab="users" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/admin/rbac"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="admin_rbac">
                <AdminDashboard initialTab="users" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/admin/tenants"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="admin_tenants">
                <AdminDashboard initialTab="tenants" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/admin/audit"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="admin_audit">
                <AdminDashboard initialTab="audit" />
              </RequireRole>
            </PortalLayout>
          }
        />
        <Route
          path="/admin/settings"
          element={
            <PortalLayout darkMode={darkMode} onToggleTheme={toggleTheme}>
              <RequireRole view="admin_settings">
                <AdminDashboard initialTab="security" />
              </RequireRole>
            </PortalLayout>
          }
        />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>

      <EnrollmentModal
        isOpen={isEnrollModalOpen}
        initialTrack={enrollModalTrack}
        onClose={() => setIsEnrollModalOpen(false)}
      />
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <LanguageProvider>
        <PlatformConfigProvider>
          <AuthProvider>
            <OfflineProvider>
              <StudyGoalProvider>
                <MainAppShell />
              </StudyGoalProvider>
            </OfflineProvider>
          </AuthProvider>
        </PlatformConfigProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}
