export type UserRole = 'IMD_SCIENTIST' | 'NDRF_COMMANDER';

export interface UserSession {
  isLoggedIn: boolean;
  userId: string;
  email: string;
  role: UserRole;
  userName: string;
  agencyLabel: string;
  badgeLabel: string;
  token: string;
  expiresAtUtc?: string;
}

export const ROLE_CONFIG: Record<UserRole, {
  label: string;
  badgeColor: string;
  agency: string;
  description: string;
  canAuthorizeBulletin: boolean;
  canDispatchCAP: boolean;
  canTuneModel: boolean;
}> = {
  IMD_SCIENTIST: {
    label: 'IMD SCIENTIST · RSMC',
    badgeColor: 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]',
    agency: 'Ministry of Earth Sciences · IMD',
    description: 'Full meteorological authority: AI/Grad-CAM diagnostics, ensemble track shifts, and official RSMC bulletin authoring.',
    canAuthorizeBulletin: true,
    canDispatchCAP: true,
    canTuneModel: true
  },
  NDRF_COMMANDER: {
    label: 'NDRF / SDMA COMMAND',
    badgeColor: 'bg-amber-50 text-amber-700 border-amber-200',
    agency: 'NDMA / NDRF / SDMA Civil Protection',
    description: 'Tactical evacuation authority: Shelter overflow rerouting, P1/P2 SAR dispatch, Agentic Co-Pilot, and Crisis Mode alerts.',
    canAuthorizeBulletin: false,
    canDispatchCAP: true,
    canTuneModel: false
  }
};
