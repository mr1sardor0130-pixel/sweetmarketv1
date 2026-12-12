export interface SecurityIncidentClientPayload {
  id: number;
  incidentCode: string;
  ipAddress: string;
  country: string;
  region: string;
  city: string;
  isp: string;
  timezone: string;
  userAgent: string;
  targetSurface: string;
  targetEndpoint: string;
  attemptedIdentifier: string | null;
  attemptsCount: number;
  severity: string;
  status: string;
  isReadByAdmin: boolean;
  blockedUntil: string;
  createdAt: string;
  evidenceJson?: {
    coordinates?: string | null;
    watchlistStatus?: string;
    actionsTaken?: string[];
    forensicHash?: string;
    reason?: string;
    method?: string;
  };
}

export const SECURITY_LOCKDOWN_EVENT = "sweetmarket:security-lockdown";

export function triggerSecurityLockdown(incident: SecurityIncidentClientPayload | null | undefined) {
  if (!incident || typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<SecurityIncidentClientPayload>(SECURITY_LOCKDOWN_EVENT, {
      detail: incident,
    })
  );
}
