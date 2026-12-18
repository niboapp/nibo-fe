export type TeamRole = 'OWNER' | 'ADMIN' | 'OPERATIONS' | 'VIEWER' | 'EDITOR';
export type TeamStatus = 'ACTIVE' | 'DEACTIVATED';

// backend document (user collection)
export interface TeammateRecord {
  _id: string;
  email?: string;
  full_name?: string;
  user_type?: TeamRole;
  status?: TeamStatus;
  verified?: boolean;
  organization_id?: string;
  created_at?: string;
  last_login?: string;
}

// frontend view model
export interface Teammate {
  id: string;
  name: string;
  email: string;
  role: TeamRole;
  status: TeamStatus;
  // invite accepted — a pending teammate hasn't set a password yet
  verified: boolean;
  createdAt?: string;
  lastLogin?: string;
}

export interface TeammatesPage {
  items: Teammate[];
  total: number;
  limit: number;
  skip: number;
}

export const TEAM_ROLES: { label: string; value: TeamRole; hint: string }[] = [
  { label: 'Admin', value: 'ADMIN', hint: 'Everything except editing the business profile' },
  { label: 'Operations', value: 'OPERATIONS', hint: 'View data + export reports' },
  { label: 'Viewer', value: 'VIEWER', hint: 'View-only access' },
];

export function roleLabel(role: TeamRole | string | undefined): string {
  switch (role) {
    case 'OWNER': return 'Owner';
    case 'EDITOR': return 'Editor';
    case 'ADMIN': return 'Admin';
    case 'OPERATIONS': return 'Operations';
    case 'VIEWER': return 'Viewer';
    default: return role ?? '';
  }
}
