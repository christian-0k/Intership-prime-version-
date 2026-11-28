import {
  Wrench,
  Server,
  Package,
  CalendarClock,
  AlertOctagon,
  Calendar,
} from 'lucide-react';
import { RoleNavTab } from '../common/RoleSubNav';

export const LAB_OPS_NAV_TABS: RoleNavTab[] = [
  { view: 'lab_ops', label: 'Overview', labelFr: 'Vue d’ensemble', icon: Wrench },
  { view: 'lab_ops_equipment', label: 'Equipment', labelFr: 'Équipements', icon: Server },
  { view: 'lab_ops_spares', label: 'Spares & POs', labelFr: 'Pièces & Commandes', icon: Package },
  { view: 'lab_ops_maintenance', label: 'Maintenance', labelFr: 'Maintenance', icon: CalendarClock },
  { view: 'lab_ops_faults', label: 'Fault Triage', labelFr: 'Triage Pannes', icon: AlertOctagon },
  { view: 'lab_ops_schedule', label: 'Bay Schedule', labelFr: 'Planning des Bancs', icon: Calendar },
];
