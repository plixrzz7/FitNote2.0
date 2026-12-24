export type HeightReferenceObject =
  | 'door_frame'
  | 'door_handle_to_floor'
  | 'light_switch_to_floor'
  | 'countertop_to_floor'
  | 'chair_seat_to_floor'
  | 'none';

export interface HeightLandmarkPayload {
  is_full_body?: unknown;
  crown_y?: unknown;
  chin_y?: unknown;
  heel_y?: unknown;
  apparent_shoe_sole_cm?: unknown;
  reference_object?: unknown;
  ref_top_y?: unknown;
  ref_bottom_y?: unknown;
  ref_real_height_cm?: unknown;
  direct_estimate_cm?: unknown;
  detected_department?: unknown;
}

export interface CalibratedHeightResult {
  estimated_height_cm: number | null;
  detected_department: 'Men' | 'Women' | 'Unisex';
  confidence: 'high' | 'medium' | 'low';
  note: string;
}

const REFERENCE_BOUNDS_CM: Record<Exclude<HeightReferenceObject, 'none'>, { min: number; max: number; defaultCm: number; label: string }> = {
  door_frame: { min: 195, max: 215, defaultCm: 203, label: 'door frame' },
  door_handle_to_floor: { min: 90, max: 106, defaultCm: 97, label: 'door handle' },
  light_switch_to_floor: { min: 108, max: 126, defaultCm: 116, label: 'light switch' },
  countertop_to_floor: { min: 85, max: 96, defaultCm: 90, label: 'countertop' },
  chair_seat_to_floor: { min: 42, max: 50, defaultCm: 45, label: 'chair seat' },
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function parseDepartment(value: unknown): 'Men' | 'Women' | 'Unisex' {
  return value === 'Men' || value === 'Women' || value === 'Unisex' ? value : 'Unisex';
}

function parseReferenceObject(value: unknown): HeightReferenceObject {
  switch (value) {
    case 'door_frame':
    case 'door_handle_to_floor':
    case 'light_switch_to_floor':
    case 'countertop_to_floor':
    case 'chair_seat_to_floor':
      return value;
    default:
      return 'none';
  }
}

/**
 * Computes barefoot standing height strictly from normalized image coordinates (0..1000),
 * ANSUR II skull-to-stature averages, and optional same-plane vertical reference anchors.
 * Refuses to invent confident heights on cropped / non-full-body photos.
 */
export function calibrateHeightFromLandmarks(
  parsed: HeightLandmarkPayload
): CalibratedHeightResult {
  const dept = parseDepartment(parsed.detected_department);
  const isFullBody = parsed.is_full_body === true;
  const crownY = Number(parsed.crown_y);
  const chinY = Number(parsed.chin_y);
  const heelY = Number(parsed.heel_y);
  const rawShoeSole = Number(parsed.apparent_shoe_sole_cm);
  const shoeSoleCm = Number.isFinite(rawShoeSole) ? clamp(rawShoeSole, 0, 6) : 0;

  const rawDirect = Number(parsed.direct_estimate_cm);
  const directValid = Number.isFinite(rawDirect) && rawDirect >= 135 && rawDirect <= 215;
  const directCm = directValid ? clamp(rawDirect, 140, 210) : null;

  const bodyPx = Number.isFinite(crownY) && Number.isFinite(heelY) ? heelY - crownY : 0;
  const headPx = Number.isFinite(crownY) && Number.isFinite(chinY) ? chinY - crownY : 0;

  const frameIsClean =
    isFullBody &&
    Number.isFinite(crownY) &&
    Number.isFinite(heelY) &&
    crownY >= 2 &&
    heelY <= 998 &&
    bodyPx >= 180;

  if (!frameIsClean) {
    return {
      estimated_height_cm: null,
      detected_department: dept,
      confidence: 'low',
      note: 'Full body not clearly visible — enter your height below.',
    };
  }

  // 1) Coordinate-derived cranial height (ANSUR II adult skull heights: crown to chin)
  let cranialCm: number | null = null;
  if (headPx > 12) {
    const rawHeadCount = bodyPx / headPx;
    if (rawHeadCount >= 6.0 && rawHeadCount <= 8.8) {
      const clampedHeadCount = clamp(rawHeadCount, 6.5, 8.4);
      const meanSkullCm = dept === 'Women' ? 21.5 : dept === 'Men' ? 22.8 : 22.2;
      cranialCm = clamp(clampedHeadCount * meanSkullCm - shoeSoleCm, 142, 208);
    }
  }

  // 2) Same-plane vertical reference object scale (highest accuracy when genuinely visible)
  const refObj = parseReferenceObject(parsed.reference_object);
  const refTopY = Number(parsed.ref_top_y);
  const refBottomY = Number(parsed.ref_bottom_y);
  const rawRefCm = Number(parsed.ref_real_height_cm);

  let refCm: number | null = null;
  let refLabel = '';
  if (refObj !== 'none' && Number.isFinite(refTopY) && Number.isFinite(refBottomY)) {
    const refSpan = refBottomY - refTopY;
    const bounds = REFERENCE_BOUNDS_CM[refObj];
    if (refSpan >= 60 && refTopY >= 0 && refBottomY <= 1000) {
      const realCm = Number.isFinite(rawRefCm)
        ? clamp(rawRefCm, bounds.min, bounds.max)
        : bounds.defaultCm;
      const implied = (bodyPx / refSpan) * realCm - shoeSoleCm;
      // Sanity check against cranial/direct anchor so background objects at wrong depth are ignored
      const sanityAnchor = cranialCm ?? directCm ?? implied;
      if (implied >= 142 && implied <= 208 && Math.abs(implied - sanityAnchor) <= 18) {
        refCm = implied;
        refLabel = bounds.label;
      }
    }
  }

  if (refCm !== null) {
    const weighted =
      cranialCm !== null && directCm !== null
        ? refCm * 0.55 + cranialCm * 0.25 + directCm * 0.2
        : cranialCm !== null
          ? refCm * 0.7 + cranialCm * 0.3
          : directCm !== null
            ? refCm * 0.7 + directCm * 0.3
            : refCm;
    return {
      estimated_height_cm: Math.round(clamp(weighted, 142, 208)),
      detected_department: dept,
      confidence: 'high',
      note: `Matched to ${refLabel} in your photo — edit if needed.`,
    };
  }

  if (cranialCm !== null && directCm !== null) {
    return {
      estimated_height_cm: Math.round(clamp(cranialCm * 0.55 + directCm * 0.45, 142, 208)),
      detected_department: dept,
      confidence: 'medium',
      note: 'Estimated from full-body proportions — edit if off.',
    };
  }

  if (cranialCm !== null) {
    return {
      estimated_height_cm: Math.round(clamp(cranialCm, 142, 208)),
      detected_department: dept,
      confidence: 'medium',
      note: 'Estimated from full-body proportions — edit if off.',
    };
  }

  if (directCm !== null) {
    return {
      estimated_height_cm: Math.round(clamp(directCm, 142, 208)),
      detected_department: dept,
      confidence: 'low',
      note: 'Rough visual estimate — double-check below.',
    };
  }

  return {
    estimated_height_cm: null,
    detected_department: dept,
    confidence: 'low',
    note: 'Could not measure height clearly — enter it below.',
  };
}
