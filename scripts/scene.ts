#!/usr/bin/env bun
/**
 * Draws the profile's sea and galleon with andrewwilkinson.io's own scene code,
 * so the picture here is the one on the site's first screen.
 *
 *   bun scripts/scene.ts [path to personal-website/agent-site]
 *
 * Run it by hand when the ship or the sea changes on the site. It writes the
 * `<g id="scene">` of the four drawings; `voyage.ts` keeps that group and
 * redraws the words around it every day, so the daily run needs no site source.
 */
import { plugin } from 'bun'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { LAYOUTS, type LayoutName, type ThemeName } from './layout.ts'

const ROOT = resolve(dirname(import.meta.path), '..')
const SITE = resolve(process.argv[2] ?? join(ROOT, '../personal-website/agent-site'))
const ASSETS = join(ROOT, JSON.parse(readFileSync(join(ROOT, 'scripts/voyage.config.json'), 'utf8')).assets)

/** One loop of the sea, in seconds, and how many stills it is cut into. */
const LOOP = 8.4, FRAMES = 28

// The site's three swell trains never repeat together. Here they share one
// period, close to all three, so the last still runs into the first. Her flag
// flies four times in it and the mist is held, for the same reason.
plugin({
  name: 'looping-sea',
  setup(build) {
    build.onLoad({ filter: /site\/iso\.ts$/ }, ({ path }) => {
      let source = readFileSync(path, 'utf8')
      const swap = (from: string, to: string) => {
        if (source.split(from).length !== 2) throw new Error(`iso.ts changed: expected one "${from}"`)
        source = source.replace(from, to)
      }
      for (const speed of ['.73', '1.06', '.91']) swap(`- t * ${speed} +`, `- t * ${(2 * Math.PI) / LOOP} +`)
      swap('Math.sin(t * 3.2 - s * .85)', `Math.sin(t * ${(2 * Math.PI * 4) / LOOP} - s * .85)`)
      swap('const tick = Math.floor(t * 4)', 'const tick = 0')
      return { contents: source, loader: 'ts' }
    })
  },
})
const { scene, stampQuads } = await import(join(SITE, 'site/iso.ts')) as typeof import('../../personal-website/agent-site/site/iso.ts')

/** The middle of each gull's circle, in the scene's own blocks. */
const GULLS: Record<LayoutName, [number, number][]> = { wide: [[8, -17], [66, 2]], narrow: [[2, -10], [58, -14]] }

type Paths = readonly { fill: string; d: string }[]
const A = 0.866
const short = (n: number) => String(Math.round(n * 100) / 100).replace(/^(-?)0\./, '$1.')

/** Water is drawn on its own lattice (one column half-width across, half a block down), so every corner is a small whole number. */
const CELL_X = 2 * A, CELL_Y = 0.5
type Quad = number[]
/** Whether two convex pieces share more than an edge. */
function overlap(a: Quad, b: Quad): boolean {
  for (const [p, q] of [[a, b], [b, a]] as const) for (let i = 0; i < 8; i += 2) {
    const nx = p[(i + 3) % 8]! - p[i + 1]!, ny = p[i]! - p[(i + 2) % 8]!
    const along = (quad: Quad) => { const v = [0, 2, 4, 6].map(k => quad[k]! * nx + quad[k + 1]! * ny); return [Math.min(...v), Math.max(...v)] as const }
    const [a0, a1] = along(p), [b0, b1] = along(q)
    if (a1 <= b0 || b1 <= a0) return false
  }
  return true
}
/** Gathers pieces painted back to front into as few single-colour paths as the painting order allows. */
class Water {
  paths: { ink: string; d: string; x: number; y: number }[] = []
  strips = new Map<number, { quad: Quad; path: number }[]>()
  add(ink: string, quad: Quad) {
    let under = -1
    const xs = [quad[0]!, quad[2]!, quad[4]!, quad[6]!], from = Math.min(...xs), to = Math.max(...xs)
    for (let x = from; x < to; x++) for (const had of this.strips.get(x) ?? []) if (had.path > under && Math.abs(had.quad[1]! - quad[1]!) < 40 && overlap(had.quad, quad)) under = had.path
    let at = this.paths.findIndex((path, i) => i > under && path.ink === ink)
    if (at < 0) at = this.paths.push({ ink, d: '', x: 0, y: 0 }) - 1
    for (let x = from; x < to; x++) { if (!this.strips.has(x)) this.strips.set(x, []); this.strips.get(x)!.push({ quad, path: at }) }
    // Every step is relative, so the same piece is the same text wherever it lies.
    const path = this.paths[at]!, step = (n: number) => (n < 0 ? '' : ' ') + n
    path.d += `m${quad[0]! - path.x}${step(quad[1]! - path.y)}l`
    path.x = quad[0]!; path.y = quad[1]!
    for (let i = 2; i < 8; i += 2) path.d += (i === 2 ? String(quad[i]! - quad[i - 2]!) : step(quad[i]! - quad[i - 2]!)) + step(quad[i + 1]! - quad[i - 1]!)
    path.d += 'z'
  }
  svg() { return `<g transform="scale(${CELL_X} ${CELL_Y})">${this.paths.map(({ ink, d }) => `<path class="${ink}" d="${d}"/>`).join('')}</g>` }
}

function draw(layout: LayoutName, theme: ThemeName): string {
  const { width, sea: { scale, x: ox, y: oy, top, bottom, shore, fade } } = LAYOUTS[layout]
  const at = (sx: number, sy: number) => { const u = (sx - ox) / scale / A, v = (sy - oy) / scale * 2; return [(u + v) / 2, (v - u) / 2] as const }
  const corners = [at(0, top), at(width, top), at(0, bottom), at(width, bottom)]
  const open = {
    ground: '#191d23',
    x0: Math.min(...corners.map(c => c[0])) - 4, x1: Math.max(...corners.map(c => c[0])) + 4,
    y0: Math.min(...corners.map(c => c[1])) - 4, y1: Math.max(...corners.map(c => c[1])) + 4,
    // The sea thins out block by block towards the words, as it does on the site.
    cover(px: number, py: number) {
      const sx = ox + px * scale, sy = oy + py * scale
      if (sx < -3 * scale || sx > width + 3 * scale || sy < top || sy > bottom + 4 * scale) return 0
      return Math.max(0, Math.min(1, shore === undefined ? 1 : (sx - shore) / fade, (sy - top) / fade))
    },
  }
  const watch = theme === 'dark' ? 'dusk' : 'day'

  const colours = new Map<string, string>()
  // The thinning edge and the mist make hundreds of near-identical tones. Water within a hair of one already used takes that one.
  const settled = new Map<string, string>()
  const channels = (fill: string) => [1, 3, 5].map(i => parseInt(fill.slice(i, i + 2), 16))
  const settle = (fill: string) => {
    if (!settled.has(fill)) settled.set(fill, [...new Set(settled.values())].find(had => channels(had).every((v, i) => Math.abs(v - channels(fill)[i]!) <= 7)) ?? fill)
    return settled.get(fill)!
  }
  const ink = (fill: string) => { if (!colours.has(fill)) colours.set(fill, 'c' + colours.size.toString(36)); return colours.get(fill)! }
  const kits = new Map<string, string>()
  const model = (id: string, paths: Paths) => { if (!kits.has(id)) kits.set(id, `<g id="${id}" class="k">${paths.map(p => `<path class="${ink(p.fill)}" d="${p.d}"/>`).join('')}</g>`); return id }

  // Every kind of float the site has, for `voyage.ts` to choose from.
  for (const kind of ['release', 'milestone'] as const) for (const { kit } of scene({ time: 0, open, watch, stamps: true, records: [{ kind, latest: true }, { kind }] }).shapes) {
    if (kit?.id.startsWith('buoy')) model(kit.id, kit.paths)
  }

  let frames = ''
  for (let n = 0; n < FRAMES; n++) {
    // Four floats stand for the four newest records; `voyage.ts` says which kind each is.
    const picture = scene({ time: n * LOOP / FRAMES, open, watch, stamps: true, records: [{ kind: 'release' }, { kind: 'release' }, { kind: 'release' }, { kind: 'release' }] })
    let out = '', water: Water | undefined, floats = 0
    const flush = () => { if (water) out += water.svg(); water = undefined }
    for (const shape of picture.shapes) {
      if (shape.stamp) {
        water ??= new Water()
        for (const q of stampQuads(shape.stamp)) water.add(ink(settle(q.fill)), q.pts.map((v, i) => i % 2 ? Math.round((v + shape.dy!) / CELL_Y) : Math.round((v + shape.dx!) / CELL_X)))
        continue
      }
      flush()
      const place = `transform="translate(${short(shape.dx ?? 0)} ${short(shape.dy ?? 0)})"`
      if (shape.kit) {
        if (shape.kit.id.startsWith('gull')) { model(shape.kit.id, shape.kit.paths); continue }
        if (shape.kit.id.startsWith('buoy')) { out += `<use href="#float${floats++}" ${place}/>`; continue }
        out += `<use href="#${model(shape.kit.id.replace(/[^\w-]/g, ''), shape.kit.paths)}" ${place}/>`
        continue
      }
      if (shape.d !== undefined) { out += `<path class="k ${ink(shape.fill)}" ${place} d="${shape.d}"/>`; continue }
      throw new Error('unexpected polygon in the open scene')
    }
    flush()
    // Two gulls circle once a loop, a wingbeat a still. Moving them only with the sea keeps the whole picture cheap to repaint.
    GULLS[layout].forEach(([x, y], i) => {
      const turn = 2 * Math.PI * n / FRAMES * (i ? -1 : 1)
      out += `<use href="#gull${(n + i) % 2 ? 'U' : 'D'}" transform="translate(${short(x + Math.round(3 * Math.cos(turn)) * A)} ${short(y + Math.round(3 * Math.sin(turn)) / 2)})"/>`
    })
    frames += `<g class="f f${n}">${out}</g>`
  }
  const css = [...colours].map(([fill, c]) => `.${c}{fill:${fill};stroke:${fill}}`).join('')
  const still = (n: number) => `.f${n}{animation-delay:${short(n * LOOP / FRAMES - LOOP)}s}`
  const motion = `.f{visibility:hidden;animation:f ${LOOP}s step-end infinite}@keyframes f{0%{visibility:visible}${short(100 / FRAMES)}%{visibility:hidden}}${Array.from({ length: FRAMES }, (_, n) => still(n)).join('')}`
  const calm = `@media (prefers-reduced-motion:reduce){#scene *{animation:none!important}.f0{visibility:visible}}`
  return `<g id="scene" stroke-width=".07" stroke-linejoin="round" transform="translate(${ox} ${oy}) scale(${scale})"><style>${css}${motion}${calm}</style><defs>${[...kits.values()].join('')}</defs>${frames}</g>`
}

for (const layout of ['wide', 'narrow'] as const) for (const theme of ['dark', 'light'] as const) {
  const file = join(ASSETS, `voyage-${layout}-${theme}.svg`), group = draw(layout, theme)
  writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg">\n${group}\n</svg>\n`)
  console.log(`  voyage-${layout}-${theme}.svg scene ${(group.length / 1024).toFixed(0)} KB, ${group.split('<path').length - 1} paths`)
}
console.log('now run: bun scripts/voyage.ts')
