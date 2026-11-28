export type UserRole =
  | 'student'
  | 'instructor'
  | 'lab_tech'
  | 'org_manager'
  | 'manager'
  | 'guardian'
  | 'admin'
  | 'system_admin';

export type AccountStatus = 'pending' | 'active' | 'suspended';

export type AppView =
  // Public
  | 'landing'
  | 'courses'
  | 'course_detail'
  | 'verify_cert'
  | 'for_business'
  | 'hardware_labs'
  | 'portfolio'
  // Auth & Approval
  | 'login'
  | 'signup'
  | 'forgot_password'
  | 'verify_email'
  | 'reset_password'
  | 'pending_approval'
  | 'suspended'
  // Learner
  | 'dashboard'
  | 'learn'
  | 'labs'
  | 'quiz'
  | 'study'
  | 'checkin'
  | 'progress'
  | 'profile'
  | 'tutor'
  | 'studio'
  | 'downloads'
  // Instructor
  | 'teach'
  | 'teach_courses'
  | 'teach_labs'
  | 'teach_gradebook'
  | 'teach_cohorts'
  | 'teach_qa'
  // Lab Tech
  | 'lab_ops'
  | 'lab_ops_equipment'
  | 'lab_ops_spares'
  | 'lab_ops_maintenance'
  | 'lab_ops_faults'
  | 'lab_ops_schedule'
  // Org Manager / Institution Manager
  | 'org'
  | 'org_seats'
  | 'org_reports'
  | 'org_billing'
  // Guardian
  | 'guardian'
  | 'guardian_attendance'
  | 'guardian_grades'
  | 'guardian_alerts'
  // Admin & System Admin
  | 'admin'
  | 'admin_users'
  | 'admin_students'
  | 'admin_rbac'
  | 'admin_tenants'
  | 'admin_audit'
  | 'admin_settings';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phoneNumber?: string;
  photoURL?: string;
  role: UserRole | null;
  status: AccountStatus;
  track: 'maintenance' | 'networking' | 'dual' | 'none';
  preferredLanguage?: 'en' | 'fr';
  joinedDate: string;
  lastLoginAt?: string;
  orgName?: string;
  linkedStudentIds?: string[];
  completedLabs?: number;
  totalLabs?: number;
  certReadiness?: number;
  roleExpiresAt?: string | null;
  fallbackRole?: UserRole | null;
  tempGrantReason?: string | null;
  twoFactorVerified?: boolean;
  smsAlertsEnabled?: boolean;
  twoFactorPreference?: boolean;
  isDemoPersona?: boolean;
}
