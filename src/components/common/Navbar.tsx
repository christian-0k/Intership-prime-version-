import React, { useState } from 'react';
import {
  Terminal,
  Menu,
  X,
  Sun,
  Moon,
  LogIn,
  ShieldAlert,
  ChevronDown,
  LogOut,
  GraduationCap,
  Presentation,
  Wrench,
  Building2,
  ShieldCheck,
  Briefcase,
  Shield,
  Clock,
  HardDriveDownload,
  Compass,
  Settings,
  Cpu,
  Film,
  User,
  TrendingUp,
  Award,
  LayoutDashboard,
  QrCode,
  Target,
} from 'lucide-react';
import { useAuth, DEMO_PERSONAS_ENABLED } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useStudyGoal } from '../../context/StudyGoalContext';
import { AppView, UserRole } from '../../types/auth';
import { ROLE_DEFAULT_VIEW, ROLE_PERMITTED_VIEWS } from '../../routes/routeConfig';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import { NotificationBell } from './NotificationBell';

interface NavbarProps {
  darkMode: boolean;
  onToggleTheme: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ darkMode, onToggleTheme }) => {
  const { user, currentView, navigateTo, signOut, signInAsRole, redirectWarning, clearRedirectWarning } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const { dailyGoal } = useStudyGoal();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [roleSwitcherOpen, setRoleSwitcherOpen] = useState(false);
  const [portalInspectorOpen, setPortalInspectorOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const roleLabels: Record<UserRole, { label: string; icon: React.ReactNode; color: string }> = {
    student: {
      label: t('role.student'),
      icon: <GraduationCap className="w-3.5 h-3.5" />,
      color: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
    },
    instructor: {
      label: t('role.instructor'),
      icon: <Presentation className="w-3.5 h-3.5" />,
      color: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border-cyan-500/30',
    },
    lab_tech: {
      label: t('role.lab_tech'),
      icon: <Wrench className="w-3.5 h-3.5" />,
      color: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30',
    },
    org_manager: {
      label: t('role.org_manager'),
      icon: <Building2 className="w-3.5 h-3.5" />,
      color: 'bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/30',
    },
    manager: {
      label: t('role.manager'),
      icon: <Briefcase className="w-3.5 h-3.5" />,
      color: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/30',
    },
    guardian: {
      label: t('role.guardian'),
      icon: <ShieldCheck className="w-3.5 h-3.5" />,
      color: 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30',
    },
    admin: {
      label: t('role.admin'),
      icon: <Shield className="w-3.5 h-3.5" />,
      color: 'bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-500/30',
    },
    system_admin: {
      label: t('role.system_admin'),
      icon: <Terminal className="w-3.5 h-3.5" />,
      color: 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30',
    },
  };

  const allRoles: UserRole[] = [
    'student',
    'instructor',
    'lab_tech',
    'org_manager',
    'manager',
    'guardian',
    'admin',
    'system_admin',
  ];

  const activeBadge = user?.role ? roleLabels[user.role] : null;

  return (
    <>
      {/* RBAC Redirect Notification Banner */}
      {redirectWarning && (
        <div className="bg-amber-50 dark:bg-amber-950/90 border-b border-amber-300 dark:border-amber-500/40 px-4 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between sticky top-0 z-50 backdrop-blur-md">
          <div className="flex items-center gap-2 max-w-5xl mx-auto flex-1">
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="font-mono text-xs">{redirectWarning}</span>
          </div>
          <button
            onClick={clearRedirectWarning}
            className="p-1 hover:opacity-75 rounded"
            aria-label="Dismiss banner"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <header className="sticky top-0 z-40 w-full backdrop-blur-md bg-white/90 dark:bg-slate-950/90 border-b border-slate-200 dark:border-slate-800 transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Brand Wordmark */}
          <button
            onClick={() => navigateTo('landing')}
            className="flex items-center gap-2.5 text-left text-slate-900 dark:text-white font-black text-lg tracking-tight shrink-0 whitespace-nowrap group focus:outline-none"
          >
            <div className="w-8 h-8 rounded-lg bg-emerald-500 dark:bg-emerald-400 flex items-center justify-center text-slate-950 shadow-md group-hover:scale-105 transition-transform font-mono font-black text-xs shrink-0">
              NM
            </div>
            <div className="flex items-center gap-1 leading-none whitespace-nowrap">
              <span className="font-extrabold tracking-tight">NetMentor</span>
              <span className="text-cyan-600 dark:text-cyan-400 font-mono text-xs font-bold">.AI</span>
            </div>
          </button>

          {/* Nav Links */}
          <nav className="hidden lg:flex items-center gap-4 text-xs font-mono font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
            <button
              onClick={() => navigateTo('landing')}
              className={`hover:text-emerald-500 transition-colors shrink-0 ${currentView === 'landing' ? 'text-emerald-600 dark:text-emerald-400 font-bold' : ''}`}
            >
              {t('nav.home')}
            </button>
            <button
              onClick={() => navigateTo('courses')}
              className={`hover:text-emerald-500 transition-colors shrink-0 ${currentView === 'courses' || currentView === 'course_detail' ? 'text-emerald-600 dark:text-emerald-400 font-bold' : ''}`}
            >
              {t('nav.courses')}
            </button>
            <button
              onClick={() => navigateTo('hardware_labs')}
              className={`inline-flex items-center gap-1 hover:text-cyan-500 transition-colors shrink-0 ${currentView === 'hardware_labs' ? 'text-cyan-600 dark:text-cyan-400 font-bold' : ''}`}
              title="Open 3D Hardware Maintenance Lab (Free Pass)"
            >
              <Cpu className="w-3.5 h-3.5 text-cyan-500" />
              <span>{t('nav.hardware3d')}</span>
            </button>
            <button
              onClick={() => navigateTo(user?.role === 'instructor' ? 'teach_labs' : 'labs')}
              className={`hover:text-emerald-500 transition-colors shrink-0 ${currentView === 'labs' ? 'text-emerald-600 dark:text-emerald-400 font-bold' : ''}`}
            >
              {t('nav.labs')}
            </button>
            {user?.status === 'active' &&
              ['student', 'instructor', 'lab_tech', 'admin', 'system_admin'].includes(user.role || '') && (
                <button
                  onClick={() => navigateTo('studio')}
                  className={`inline-flex items-center gap-1 hover:text-cyan-500 transition-colors shrink-0 ${currentView === 'studio' ? 'text-cyan-600 dark:text-cyan-400 font-bold' : ''}`}
                >
                  <Film className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{t('nav.studio')}</span>
                </button>
              )}
            {(user?.role === 'student' || user?.role === 'system_admin') && (
              <button
                onClick={() => navigateTo('tutor')}
                className={`hover:text-cyan-500 transition-colors shrink-0 ${currentView === 'tutor' ? 'text-cyan-600 dark:text-cyan-400 font-bold' : ''}`}
              >
                AI Tutor
              </button>
            )}
            <button
              onClick={() => navigateTo('verify_cert')}
              className={`hover:text-emerald-500 transition-colors shrink-0 ${currentView === 'verify_cert' ? 'text-emerald-600 dark:text-emerald-400 font-bold' : ''}`}
            >
              {t('nav.verify')}
            </button>
            <button
              onClick={() => navigateTo(user?.role === 'org_manager' ? 'org' : 'for_business')}
              className={`hover:text-emerald-500 transition-colors shrink-0 ${currentView === 'for_business' || currentView === 'org' ? 'text-emerald-600 dark:text-emerald-400 font-bold' : ''}`}
            >
              {t('nav.business')}
            </button>
            {user?.status === 'active' && (
              <button
                onClick={() => navigateTo('downloads')}
                className={`inline-flex items-center gap-1 hover:text-cyan-500 transition-colors shrink-0 ${currentView === 'downloads' ? 'text-cyan-600 dark:text-cyan-400 font-bold' : ''}`}
              >
                <HardDriveDownload className="w-3.5 h-3.5" />
                <span>{t('nav.downloads')}</span>
              </button>
            )}
          </nav>

          {/* Controls */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <PWAInstallButton />

            {/* Language Switcher */}
            <div
              className="flex items-center p-0.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 text-xs font-mono"
              role="group"
              aria-label="Language selection"
            >
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-2 py-1 rounded font-bold transition-all ${
                  language === 'en'
                    ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage('fr')}
                className={`px-2 py-1 rounded font-bold transition-all ${
                  language === 'fr'
                    ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                FR
              </button>
            </div>

            {/* Dark / Light Mode Toggle */}
            <button
              onClick={onToggleTheme}
              aria-label="Toggle theme mode"
              className="p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {user?.status === 'active' && user.role === 'student' && (
              <button
                type="button"
                onClick={() => navigateTo('study')}
                title={t('study.dailyGoal')}
                className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono font-semibold transition whitespace-nowrap shrink-0 tabular-nums ${
                  currentView === 'study'
                    ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300'
                    : dailyGoal.pacingStatus === 'ahead'
                    ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 hover:border-emerald-500'
                    : dailyGoal.pacingStatus === 'catch_up'
                    ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:border-amber-500'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-cyan-500'
                }`}
              >
                <Target className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {dailyGoal.completedMinutesToday}/{dailyGoal.dailyMinutesTarget}m
                </span>
                {dailyGoal.nextMilestone && (
                  <span className="text-[10px] opacity-80">
                    · T{dailyGoal.nextMilestone.daysRemaining >= 0
                      ? `-${dailyGoal.nextMilestone.daysRemaining}d`
                      : `+${Math.abs(dailyGoal.nextMilestone.daysRemaining)}d`}
                  </span>
                )}
              </button>
            )}

            <NotificationBell />

            {!user ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => navigateTo('login')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg shadow-sm transition-colors font-mono"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{t('nav.login')}</span>
                </button>
                <button
                  onClick={() => navigateTo('signup')}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white border border-slate-300 dark:border-slate-800 rounded-lg transition-colors font-mono"
                >
                  <span>{t('nav.signup')}</span>
                </button>
              </div>
            ) : (
              <div className="relative">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => {
                      if (user.status === 'suspended') {
                        navigateTo('suspended');
                      } else if (user.status === 'pending' || !user.role) {
                        navigateTo('pending_approval');
                      } else {
                        setAccountMenuOpen(!accountMenuOpen);
                        setPortalInspectorOpen(false);
                        setRoleSwitcherOpen(false);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono font-medium transition whitespace-nowrap shrink-0 ${
                      activeBadge
                        ? activeBadge.color
                        : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30'
                    }`}
                    title="Open account tools and portal shortcuts"
                    aria-expanded={accountMenuOpen}
                  >
                    {activeBadge ? activeBadge.icon : <Clock className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline font-bold">
                      {activeBadge ? activeBadge.label.split(' ')[0] : 'Pending'}
                    </span>
                    <span className="hidden md:inline text-[10px] opacity-75">
                      ({user.name.split(' ')[0]})
                    </span>
                    {user.status === 'active' && user.role && (
                      <ChevronDown className="w-3 h-3 opacity-75" />
                    )}
                  </button>

                  {user.role === 'system_admin' && user.status === 'active' && (
                    <button
                      onClick={() => {
                        setPortalInspectorOpen(!portalInspectorOpen);
                        setRoleSwitcherOpen(false);
                        setAccountMenuOpen(false);
                      }}
                      title={t('sysadmin.inspectPortal')}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition whitespace-nowrap shrink-0"
                    >
                      <Compass className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                      <span className="hidden xl:inline">{t('sysadmin.inspectPortal')}</span>
                    </button>
                  )}

                  {DEMO_PERSONAS_ENABLED && (
                    <button
                      onClick={() => {
                        setRoleSwitcherOpen(!roleSwitcherOpen);
                        setPortalInspectorOpen(false);
                        setAccountMenuOpen(false);
                      }}
                      aria-label="Switch demo persona"
                      className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <button
                    onClick={signOut}
                    title={t('nav.logout')}
                    className="p-1.5 text-slate-500 hover:text-rose-500 dark:text-slate-400 dark:hover:text-rose-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Account & Role Tools Menu */}
                {user.status === 'active' && user.role && accountMenuOpen && (
                  <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl p-2 z-50 font-mono text-xs">
                    <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800">
                      <div className="font-bold text-slate-900 dark:text-white truncate">
                        {user.name}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">{user.email}</div>
                    </div>
                    <div className="py-1 space-y-1">
                      <button
                        onClick={() => {
                          setAccountMenuOpen(false);
                          if (user.role) navigateTo(ROLE_DEFAULT_VIEW[user.role]);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      >
                        <LayoutDashboard className="w-3.5 h-3.5 text-emerald-500" />
                        <span>{t('portal.myPortal')}</span>
                      </button>

                      {ROLE_PERMITTED_VIEWS[user.role].includes('profile') && (
                        <button
                          onClick={() => {
                            setAccountMenuOpen(false);
                            navigateTo('profile');
                          }}
                          className={`w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 transition ${
                            currentView === 'profile'
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-bold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <User className="w-3.5 h-3.5 text-cyan-500" />
                          <span>{t('nav.profile')}</span>
                        </button>
                      )}

                      {ROLE_PERMITTED_VIEWS[user.role].includes('progress') && (
                        <button
                          onClick={() => {
                            setAccountMenuOpen(false);
                            navigateTo('progress');
                          }}
                          className={`w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 transition ${
                            currentView === 'progress'
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-bold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                          <span>{t('nav.progress')}</span>
                        </button>
                      )}

                      {ROLE_PERMITTED_VIEWS[user.role].includes('quiz') && (
                        <button
                          onClick={() => {
                            setAccountMenuOpen(false);
                            navigateTo('quiz');
                          }}
                          className={`w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 transition ${
                            currentView === 'quiz'
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-bold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Award className="w-3.5 h-3.5 text-amber-500" />
                          <span>{t('nav.quiz')}</span>
                        </button>
                      )}

                      {ROLE_PERMITTED_VIEWS[user.role].includes('study') && (
                        <button
                          onClick={() => {
                            setAccountMenuOpen(false);
                            navigateTo('study');
                          }}
                          className={`w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 transition ${
                            currentView === 'study'
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-bold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Compass className="w-3.5 h-3.5 text-cyan-500" />
                          <span>{t('portal.studyPlanner')}</span>
                        </button>
                      )}

                      {ROLE_PERMITTED_VIEWS[user.role].includes('checkin') && (
                        <button
                          onClick={() => {
                            setAccountMenuOpen(false);
                            navigateTo('checkin');
                          }}
                          className={`w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 transition ${
                            currentView === 'checkin'
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-bold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <QrCode className="w-3.5 h-3.5 text-emerald-500" />
                          <span>{t('portal.checkIn')}</span>
                        </button>
                      )}

                      {ROLE_PERMITTED_VIEWS[user.role].includes('downloads') && (
                        <button
                          onClick={() => {
                            setAccountMenuOpen(false);
                            navigateTo('downloads');
                          }}
                          className="w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                        >
                          <HardDriveDownload className="w-3.5 h-3.5 text-cyan-500" />
                          <span>{t('nav.downloads')}</span>
                        </button>
                      )}
                    </div>
                    <div className="pt-1 border-t border-slate-200 dark:border-slate-800">
                      <button
                        onClick={() => {
                          setAccountMenuOpen(false);
                          signOut();
                        }}
                        className="w-full text-left px-3 py-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg flex items-center gap-1.5"
                      >
                        <LogOut className="w-3 h-3" />
                        <span>{t('nav.logout')}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* System Admin Live Portal Inspector (retains real System Admin identity) */}
                {user.role === 'system_admin' && user.status === 'active' && portalInspectorOpen && (
                  <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl p-2 z-50 font-mono text-xs">
                    <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 text-[10px] text-slate-500 uppercase tracking-wider">
                      {t('sysadmin.inspectPortal')} ({user.isDemoPersona ? 'Demo' : 'Root Verified'})
                    </div>
                    <div className="py-1 space-y-1">
                      {(
                        [
                          { view: 'admin', label: 'System Admin Console', icon: <Terminal className="w-3.5 h-3.5 text-rose-500" /> },
                          { view: 'admin_settings', label: 'Security & Settings', icon: <Settings className="w-3.5 h-3.5 text-amber-500" /> },
                          { view: 'dashboard', label: t('role.student'), icon: <GraduationCap className="w-3.5 h-3.5 text-emerald-500" /> },
                          { view: 'teach', label: t('role.instructor'), icon: <Presentation className="w-3.5 h-3.5 text-cyan-500" /> },
                          { view: 'lab_ops', label: t('role.lab_tech'), icon: <Wrench className="w-3.5 h-3.5 text-amber-500" /> },
                          { view: 'org', label: t('role.org_manager'), icon: <Building2 className="w-3.5 h-3.5 text-purple-500" /> },
                          { view: 'guardian', label: t('role.guardian'), icon: <ShieldCheck className="w-3.5 h-3.5 text-blue-500" /> },
                          { view: 'hardware_labs', label: t('nav.hardware3d'), icon: <Cpu className="w-3.5 h-3.5 text-cyan-500" /> },
                          { view: 'studio', label: t('nav.studio'), icon: <Film className="w-3.5 h-3.5 text-emerald-500" /> },
                          { view: 'downloads', label: t('nav.downloads'), icon: <HardDriveDownload className="w-3.5 h-3.5 text-cyan-500" /> },
                        ] as Array<{ view: AppView; label: string; icon: React.ReactNode }>
                      ).map((item) => (
                        <button
                          key={item.view}
                          onClick={() => {
                            setPortalInspectorOpen(false);
                            navigateTo(item.view);
                          }}
                          className={`w-full text-left px-3 py-1.5 rounded-lg flex items-center gap-2 transition ${
                            currentView === item.view
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-bold'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-950'
                          }`}
                        >
                          {item.icon}
                          <span className="truncate">{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Dev-only Role Switcher Menu */}
                {DEMO_PERSONAS_ENABLED && roleSwitcherOpen && (
                  <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl p-2 z-50 font-mono text-xs">
                    <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 text-[10px] text-slate-500 uppercase tracking-wider">
                      {t('auth.testPersonas')}
                    </div>
                    <div className="py-1 space-y-1">
                      {allRoles.map((r) => (
                        <button
                          key={r}
                          onClick={() => {
                            signInAsRole(r);
                            setRoleSwitcherOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between transition ${
                            user.role === r
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-bold'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-950'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            {roleLabels[r].icon}
                            <span>{roleLabels[r].label}</span>
                          </div>
                          {user.role === r && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          )}
                        </button>
                      ))}
                    </div>
                    <div className="pt-1 border-t border-slate-200 dark:border-slate-800">
                      <button
                        onClick={() => {
                          setRoleSwitcherOpen(false);
                          signOut();
                        }}
                        className="w-full text-left px-3 py-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg flex items-center gap-1.5"
                      >
                        <LogOut className="w-3 h-3" />
                        <span>{t('nav.logout')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Mobile Hamburger */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle mobile menu"
              className="lg:hidden p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 rounded-lg"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-4 space-y-3 font-mono text-xs">
            <div className="flex flex-col space-y-2">
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  navigateTo('landing');
                }}
                className="text-left px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t('nav.home')}
              </button>
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  navigateTo('courses');
                }}
                className="text-left px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t('nav.courses')}
              </button>
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  navigateTo('hardware_labs');
                }}
                className="text-left px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-cyan-600 dark:text-cyan-400 font-bold"
              >
                {t('nav.hardware3d')} ({t('nav.freePass')})
              </button>
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  navigateTo(user?.role === 'instructor' ? 'teach_labs' : 'labs');
                }}
                className="text-left px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t('nav.labs')}
              </button>
              {user?.status === 'active' &&
                ['student', 'instructor', 'lab_tech', 'admin', 'system_admin'].includes(user.role || '') && (
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigateTo('studio');
                    }}
                    className="text-left px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-emerald-600 dark:text-emerald-400 font-bold"
                  >
                    {t('nav.studio')}
                  </button>
                )}
              {(user?.role === 'student' || user?.role === 'system_admin') && (
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigateTo('tutor');
                  }}
                  className="text-left px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-cyan-600 dark:text-cyan-400 font-bold"
                >
                  AI Tutor
                </button>
              )}
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  navigateTo('verify_cert');
                }}
                className="text-left px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t('nav.verify')}
              </button>
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  navigateTo(user?.role === 'org_manager' ? 'org' : 'for_business');
                }}
                className="text-left px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t('nav.business')}
              </button>
              {user?.status === 'active' && (
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigateTo('downloads');
                  }}
                  className="text-left px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-cyan-600 dark:text-cyan-400 font-bold"
                >
                  <HardDriveDownload className="w-3.5 h-3.5" />
                  <span>{t('nav.downloads')}</span>
                </button>
              )}
              {user?.status === 'active' && user.role && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col space-y-1">
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      if (user.role) navigateTo(ROLE_DEFAULT_VIEW[user.role]);
                    }}
                    className="text-left px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-bold"
                  >
                    <LayoutDashboard className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{t('portal.myPortal')}</span>
                  </button>
                  {ROLE_PERMITTED_VIEWS[user.role].includes('profile') && (
                    <button
                      onClick={() => {
                        setMobileMenuOpen(false);
                        navigateTo('profile');
                      }}
                      className="text-left px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                    >
                      <User className="w-3.5 h-3.5 text-cyan-500" />
                      <span>{t('nav.profile')}</span>
                    </button>
                  )}
                  {ROLE_PERMITTED_VIEWS[user.role].includes('progress') && (
                    <button
                      onClick={() => {
                        setMobileMenuOpen(false);
                        navigateTo('progress');
                      }}
                      className="text-left px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                    >
                      <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                      <span>{t('nav.progress')}</span>
                    </button>
                  )}
                  {ROLE_PERMITTED_VIEWS[user.role].includes('quiz') && (
                    <button
                      onClick={() => {
                        setMobileMenuOpen(false);
                        navigateTo('quiz');
                      }}
                      className="text-left px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                    >
                      <Award className="w-3.5 h-3.5 text-amber-500" />
                      <span>{t('nav.quiz')}</span>
                    </button>
                  )}
                  {ROLE_PERMITTED_VIEWS[user.role].includes('study') && (
                    <button
                      onClick={() => {
                        setMobileMenuOpen(false);
                        navigateTo('study');
                      }}
                      className="text-left px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                    >
                      <span className="flex items-center gap-2">
                        <Compass className="w-3.5 h-3.5 text-cyan-500" />
                        <span>{t('portal.studyPlanner')}</span>
                      </span>
                      {user.role === 'student' && (
                        <span className="text-[11px] text-cyan-600 dark:text-cyan-400 tabular-nums">
                          {dailyGoal.completedMinutesToday}/{dailyGoal.dailyMinutesTarget}m
                        </span>
                      )}
                    </button>
                  )}
                  {ROLE_PERMITTED_VIEWS[user.role].includes('checkin') && (
                    <button
                      onClick={() => {
                        setMobileMenuOpen(false);
                        navigateTo('checkin');
                      }}
                      className="text-left px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                    >
                      <QrCode className="w-3.5 h-3.5 text-emerald-500" />
                      <span>{t('portal.checkIn')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
              {!user ? (
                <>
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigateTo('login');
                    }}
                    className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-emerald-400 text-slate-950 font-bold"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>{t('nav.login')}</span>
                  </button>
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigateTo('signup');
                    }}
                    className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg border border-slate-300 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                  >
                    <span>{t('nav.signup')}</span>
                  </button>
                </>
              ) : (
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    signOut();
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-500/30 text-rose-700 dark:text-rose-300"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t('nav.logout')}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </header>
    </>
  );
};
