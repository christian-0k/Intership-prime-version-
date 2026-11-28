import {
  Presentation,
  BookOpen,
  Code2,
  ClipboardCheck,
  Users,
  MessageSquareWarning,
} from 'lucide-react';
import { RoleNavTab } from '../common/RoleSubNav';

export const INSTRUCTOR_NAV_TABS: RoleNavTab[] = [
  { view: 'teach', label: 'Overview', labelFr: 'Vue d’ensemble', icon: Presentation },
  { view: 'teach_courses', label: 'Courses', labelFr: 'Formations', icon: BookOpen },
  { view: 'teach_labs', label: 'YAML Labs', labelFr: 'Labos YAML', icon: Code2 },
  { view: 'teach_gradebook', label: 'Gradebook', labelFr: 'Carnet de Notes', icon: ClipboardCheck },
  { view: 'teach_cohorts', label: 'Cohorts & Roll', labelFr: 'Cohortes & Appel', icon: Users },
  { view: 'teach_qa', label: 'Q&A Escalations', labelFr: 'Escalades Q&R', icon: MessageSquareWarning },
];
