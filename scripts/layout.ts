/** Where everything sits in the four drawings. `scene.ts` draws the sea and the ship into it, `voyage.ts` the words. */
export type LayoutName = 'wide' | 'narrow'
export type ThemeName = 'dark' | 'light'

export type Layout = {
  width: number; height: number
  /** Block lettering: one square per pixel, `size` pixels wide, a line a word. */
  name: { x: number; y: number; size: number; lead: number }
  /** Lines wider than `room` are set smaller, together. */
  lines: { y: number; size: number; lead: number; room: number }
  /** The sea's box, the block size in it, and where the scene's own origin falls. `shore` is where the water starts to thin out towards the words. */
  sea: { top: number; bottom: number; scale: number; x: number; y: number; shore?: number; fade: number }
  /** The strip along the foot: latest ship, then the count. */
  strip: { size: number; rows: number[] }
}

export const LAYOUTS: Record<LayoutName, Layout> = {
  wide: {
    width: 1200, height: 600,
    name: { x: 52, y: 148, size: 8.6, lead: 86 },
    lines: { y: 358, size: 26, lead: 42, room: 460 },
    sea: { top: 0, bottom: 520, scale: 6.4, x: 688, y: 196, shore: 520, fade: 120 },
    strip: { size: 23, rows: [568] },
  },
  narrow: {
    width: 720, height: 1074,
    name: { x: 40, y: 48, size: 11.6, lead: 114 },
    lines: { y: 318, size: 32, lead: 48, room: 640 },
    sea: { top: 372, bottom: 920, scale: 7, x: 178, y: 578, fade: 90 },
    strip: { size: 29, rows: [978, 1030] },
  },
}
