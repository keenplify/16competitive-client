import ranges from './goldsrc-cvars.json'

export const cvarRanges: Readonly<Record<string, readonly number[]>> = ranges
/** The backend stores at most this many per account. */
export const MAX_SAVED_CVARS = 12
export const wholeNumberCvars: ReadonlySet<string> = new Set([
  'net_graph',
  'cl_showfps',
  'cl_righthand',
  'cl_dynamiccrosshair',
  'cl_crosshair_translucent',
  'hud_centerid'
])
export function parseGoldsrcCvars(input: unknown): Record<string, number> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('INVALID_CVARS')
  const result: Record<string, number> = {}
  for (const [name, value] of Object.entries(input)) {
    if (!Object.prototype.hasOwnProperty.call(cvarRanges, name)) throw new Error('INVALID_CVAR')
    const [min, max] = cvarRanges[name]
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < min ||
      value > max ||
      !/^\d+(?:\.\d{1,6})?$/.test(String(value)) ||
      (wholeNumberCvars.has(name) && !Number.isInteger(value))
    ) {
      throw new Error('INVALID_CVAR_VALUE')
    }
    result[name] = value
  }
  return result
}

/**
 * Some repacks ship `setinfo lefthand 1`. Play right-handed unless the player
 * chose left-handed (`cl_righthand 0`) in their account settings.
 */
export function handednessLaunchArgs(cvars: Readonly<Record<string, number>> = {}): string[] {
  return ['+setinfo', 'lefthand', cvars.cl_righthand === 0 ? '1' : '0']
}
