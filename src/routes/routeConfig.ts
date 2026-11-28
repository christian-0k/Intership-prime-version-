import { AppView, UserRole } from '../types/auth';

export const VIEW_TO_PATH: Record<AppView, string> = {
  landing: '/',
  courses: '/courses',
  course_detail: '/courses/detail',
  verify_cert: '/verify',
  for_business: '/for-business',
  hardware_labs: '/3d-lab',
  portfolio: '/portfolio',

  login: '/login',
  signup: '/signup',
  forgot_password: '/forgot-password',
  verify_email: '/verify-email',
  reset_password: '/reset-password',
  pending_approval: '/pending-approval',
  suspended: '/suspended',

  dashboard: '/dashboard',
  learn: '/learn',
  labs: '/labs',
  quiz: '/quiz',
  study: '/study',
  checkin: '/check-in',
  progress: '/progress',
  profile: '/profile',
  tutor: '/tutor',
  studio: '/studio',
  downloads: '/downloads',

  teach: '/teach',
  teach_courses: '/teach/courses',
  teach_labs: '/teach/labs',
  teach_gradebook: '/teach/gradebook',
  teach_cohorts: '/teach/cohorts',
  teach_qa: '/teach/q-and-a',

  lab_ops: '/lab-ops',
  lab_ops_equipment: '/lab-ops/equipment',
  lab_ops_spares: '/lab-ops/spares',
  lab_ops_maintenance: '/lab-ops/maintenance',
  lab_ops_faults: '/lab-ops/faults',
  lab_ops_schedule: '/lab-ops/schedule',

  org: '/org',
  org_seats: '/org/seats',
  org_reports: '/org/reports',
  org_billing: '/org/billing',

  guardian: '/guardian',
  guardian_attendance: '/guardian/attendance',
  guardian_grades: '/guardian/grades',
  guardian_alerts: '/guardian/alerts',

  admin: '/admin',
  admin_users: '/admin/users',
  admin_students: '/admin/students',
  admin_rbac: '/admin/rbac',
  admin_tenants: '/admin/tenants',
  admin_audit: '/admin/audit',
  admin_settings: '/admin/settings',
};

export const ROLE_DEFAULT_VIEW: Record<UserRole, AppView> = {
  student: 'dashboard',
  instructor: 'teach',
  lab_tech: 'lab_ops',
  org_manager: 'org',
  manager: 'org',
  guardian: 'guardian',
  admin: 'admin',
  system_admin: 'admin',
};

export const PUBLIC_VIEWS: AppView[] = [
  'landing',
  'courses',
  'course_detail',
  'verify_cert',
  'for_business',
  'hardware_labs',
  'portfolio',
  'login',
  'signup',
  'forgot_password',
  'verify_email',
  'reset_password',
];

export const ROLE_PERMITTED_VIEWS: Record<UserRole, AppView[]> = {
  student: [
    ...PUBLIC_VIEWS,
    'dashboard',
    'learn',
    'labs',
    'quiz',
    'study',
    'checkin',
    'progress',
    'profile',
    'tutor',
    'studio',
    'downloads',
  ],
  instructor: [
    ...PUBLIC_VIEWS,
    'teach',
    'teach_courses',
    'teach_labs',
    'teach_gradebook',
    'teach_cohorts',
    'teach_qa',
    'labs',
    'quiz',
    'progress',
    'profile',
    'studio',
    'downloads',
  ],
  lab_tech: [
    ...PUBLIC_VIEWS,
    'lab_ops',
    'lab_ops_equipment',
    'lab_ops_spares',
    'lab_ops_maintenance',
    'lab_ops_faults',
    'lab_ops_schedule',
    'quiz',
    'progress',
    'profile',
    'studio',
    'downloads',
  ],
  org_manager: [
    ...PUBLIC_VIEWS,
    'org',
    'org_seats',
    'org_reports',
    'org_billing',
    'quiz',
    'progress',
    'profile',
    'downloads',
  ],
  manager: [
    ...PUBLIC_VIEWS,
    'org',
    'org_seats',
    'org_reports',
    'org_billing',
    'teach',
    'teach_cohorts',
    'teach_gradebook',
    'admin',
    'admin_audit',
    'quiz',
    'progress',
    'profile',
    'downloads',
  ],
  guardian: [
    ...PUBLIC_VIEWS,
    'guardian',
    'guardian_attendance',
    'guardian_grades',
    'guardian_alerts',
    'progress',
    'profile',
    'downloads',
  ],
  admin: [
    ...PUBLIC_VIEWS,
    'admin',
    'admin_users',
    'admin_students',
    'admin_rbac',
    'admin_tenants',
    'admin_audit',
    'admin_settings',
    'teach',
    'teach_cohorts',
    'teach_gradebook',
    'guardian',
    'org',
    'quiz',
    'progress',
    'profile',
    'studio',
    'downloads',
  ],
  system_admin: [
    ...PUBLIC_VIEWS,
    'dashboard',
    'learn',
    'labs',
    'quiz',
    'study',
    'checkin',
    'progress',
    'profile',
    'tutor',
    'studio',
    'downloads',
    'teach',
    'teach_courses',
    'teach_labs',
    'teach_gradebook',
    'teach_cohorts',
    'teach_qa',
    'lab_ops',
    'lab_ops_equipment',
    'lab_ops_spares',
    'lab_ops_maintenance',
    'lab_ops_faults',
    'lab_ops_schedule',
    'org',
    'org_seats',
    'org_reports',
    'org_billing',
    'guardian',
    'guardian_attendance',
    'guardian_grades',
    'guardian_alerts',
    'admin',
    'admin_users',
    'admin_students',
    'admin_rbac',
    'admin_tenants',
    'admin_audit',
    'admin_settings',
  ],
};

export function pathToView(pathname: string): AppView {
  if (pathname === '/' || pathname === '') return 'landing';
  if (pathname.startsWith('/courses/') && pathname !== '/courses/') return 'course_detail';
  if (pathname.startsWith('/verify')) return 'verify_cert';
  if (pathname.startsWith('/portfolio')) return 'portfolio';
  if (pathname.startsWith('/check-in')) return 'checkin';
  if (pathname.startsWith('/learn')) return 'learn';
  if (pathname.startsWith('/labs')) return 'labs';
  if (pathname.startsWith('/3d-lab')) return 'hardware_labs';
  if (pathname.startsWith('/studio')) return 'studio';

  const normalized = pathname.endsWith('/') && pathname.length > 1
    ? pathname.slice(0, -1)
    : pathname;

  for (const [view, path] of Object.entries(VIEW_TO_PATH)) {
    if (path === normalized) {
      return view as AppView;
    }
  }
  return 'landing';
}
