export type ServerUserRole =
  | 'student'
  | 'instructor'
  | 'lab_tech'
  | 'org_manager'
  | 'manager'
  | 'guardian'
  | 'admin'
  | 'system_admin';

export type AccountStatus = 'pending' | 'active' | 'suspended';

export interface AuthenticatedContext {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  role: ServerUserRole | null;
  status: AccountStatus;
  linkedStudentIds: string[];
}

export const ALL_ROLES: ServerUserRole[] = [
  'student',
  'instructor',
  'lab_tech',
  'org_manager',
  'manager',
  'guardian',
  'admin',
  'system_admin',
];

export const ROLE_RANK: Record<ServerUserRole, number> = {
  student: 1,
  guardian: 1,
  lab_tech: 2,
  instructor: 3,
  org_manager: 3,
  manager: 4,
  admin: 5,
  system_admin: 6,
};
