export type ReservationStatus = 'scheduled' | 'active' | 'completed' | 'cancelled';

export interface LabReservationRecord {
  id: string;
  assetId: string;
  assetTag: string;
  bay: string;
  cohortId?: string;
  cohortName?: string;
  reservedByUid: string;
  reservedByName: string;
  purpose: string;
  startIso: string;
  endIso: string;
  status: ReservationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ReservationAssetSummary {
  id: string;
  assetTag: string;
  name: string;
  bay?: string;
  status: 'online' | 'faulty' | 'maintenance' | 'standby';
}

export interface ReservationValidationResult {
  valid: boolean;
  reasonCode?:
    | 'ASSET_FAULTY'
    | 'INVALID_TIME_RANGE'
    | 'DURATION_TOO_LONG'
    | 'TIME_CONFLICT'
    | 'MISSING_FIELDS';
  message: string;
  conflictingReservationId?: string;
}

export function intervalsOverlap(
  aStartMs: number,
  aEndMs: number,
  bStartMs: number,
  bEndMs: number
): boolean {
  return aStartMs < bEndMs && bStartMs < aEndMs;
}

export function hasReservationConflict(
  candidate: {
    id?: string;
    assetId: string;
    bay: string;
    startIso: string;
    endIso: string;
  },
  existingReservations: LabReservationRecord[]
): LabReservationRecord | null {
  const cStart = Date.parse(candidate.startIso);
  const cEnd = Date.parse(candidate.endIso);
  if (!Number.isFinite(cStart) || !Number.isFinite(cEnd)) return null;

  for (const existing of existingReservations) {
    if (candidate.id && existing.id === candidate.id) continue;
    if (existing.status === 'cancelled' || existing.status === 'completed') continue;

    const sameAsset = existing.assetId === candidate.assetId;
    const sameBay =
      candidate.bay.trim().length > 0 &&
      existing.bay.trim().toLowerCase() === candidate.bay.trim().toLowerCase();

    if (!sameAsset && !sameBay) continue;

    const eStart = Date.parse(existing.startIso);
    const eEnd = Date.parse(existing.endIso);
    if (!Number.isFinite(eStart) || !Number.isFinite(eEnd)) continue;

    if (intervalsOverlap(cStart, cEnd, eStart, eEnd)) {
      return existing;
    }
  }
  return null;
}

export function validateBayReservation(params: {
  candidate: {
    id?: string;
    assetId: string;
    bay: string;
    purpose: string;
    startIso: string;
    endIso: string;
  };
  asset: ReservationAssetSummary | undefined;
  existingReservations: LabReservationRecord[];
}): ReservationValidationResult {
  const { candidate, asset, existingReservations } = params;

  if (!candidate.assetId || !candidate.bay.trim() || !candidate.purpose.trim()) {
    return {
      valid: false,
      reasonCode: 'MISSING_FIELDS',
      message: 'Bench asset, bay identifier, and session purpose are required.',
    };
  }

  if (asset && (asset.status === 'faulty' || asset.status === 'maintenance')) {
    return {
      valid: false,
      reasonCode: 'ASSET_FAULTY',
      message: `Cannot reserve ${asset.assetTag} (${asset.bay || candidate.bay}) while status is ${asset.status.toUpperCase()}. Resolve the fault first.`,
    };
  }

  const startMs = Date.parse(candidate.startIso);
  const endMs = Date.parse(candidate.endIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return {
      valid: false,
      reasonCode: 'INVALID_TIME_RANGE',
      message: 'End time must be strictly after start time.',
    };
  }

  const maxDurationMs = 8 * 60 * 60 * 1000;
  if (endMs - startMs > maxDurationMs) {
    return {
      valid: false,
      reasonCode: 'DURATION_TOO_LONG',
      message: 'Single bay reservation cannot exceed 8 hours.',
    };
  }

  const conflict = hasReservationConflict(candidate, existingReservations);
  if (conflict) {
    return {
      valid: false,
      reasonCode: 'TIME_CONFLICT',
      message: `Bay ${candidate.bay} overlaps with existing booking "${conflict.purpose}" (${conflict.reservedByName}).`,
      conflictingReservationId: conflict.id,
    };
  }

  return {
    valid: true,
    message: 'Bay slot verified conflict-free.',
  };
}
