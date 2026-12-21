#!/usr/bin/env bun
/**
 * Redraws the profile from public records.
 *
 * Reads the ship log and daily commit counts that andrewwilkinson.io embeds in
 * its home page, the published figures in /metrics.json and public GitHub
 * repository data, then:
 *
 * - redraws the words, the latest ship and the four floats around the block
 *   galleon in four SVGs (wide and narrow, dark and light);
 * - rewrites the `<!-- v:NAME -->...<!-- /v:NAME -->` blocks in the README.
 *
 * `scripts/voyage.config.json` holds the name, lines and lanes. The sea and the
 * ship come from `scripts/scene.ts`, run by hand. A source that fails to read
 * stops the run without writing, so a bad fetch never blanks the profile.
 *
 *   bun scripts/voyage.ts            fetch, render, rewrite
 *   bun scripts/voyage.ts --check    fail if the committed output is stale
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { LAYOUTS, type LayoutName } from './layout.ts'

// ---------------------------------------------------------------- config

type Config = {
  /** Display name, one word per line, drawn in block letters. */
  name: string[]
  /** One or two short lines under the name. */
  lines: string[]
  /** Projects whose ships count here. Omit for every project. */
  lanes?: string[]
  /** README to rewrite, relative to the repository root. */
  readme: string
  /** Directory for the rendered SVGs, relative to the repository root. */
  assets: string
  /** That directory as the README links it (relative paths render on GitHub profiles). */
  assetBase: string
  /** Alt text for the drawing. `{ships}` and `{commits}` are filled in. */
  alt: string
  /** How many recent ships the README log lists. */
  logCount: number
}

const ROOT = resolve(dirname(import.meta.path), '..')
const CONFIG: Config = JSON.parse(readFileSync(join(ROOT, 'scripts/voyage.config.json'), 'utf8'))
const SITE = 'https://andrewwilkinson.io'
const CHECK = process.argv.includes('--check')

// ---------------------------------------------------------------- sources

type Ship = { date: string; project: string; title: string; url: string; kind: 'release' | 'milestone' }
type Activity = { project: string; url: string; days: Record<string, number> }
type Metrics = { work: { name: string; metrics?: { key: string; value: string; label: string; asOf: string }[] }[] }
type Repo = { full_name: string; stargazers_count: number; forks_count: number; archived: boolean; private: boolean }

async function get(url: string, accept = '*/*'): Promise<Response> {
  const headers: Record<string, string> = { 'User-Agent': 'profile-voyage/1.0', Accept: accept }
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN
  if (token && url.startsWith('https://api.github.com/')) headers.Authorization = `Bearer ${token}`
  for (let attempt = 1; ; attempt++) {
    let response: Response | undefined
    try {
      response = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) })
    } catch (error) {
      if (attempt >= 3) throw error
    }
    if (response?.ok) return response
    // Only server errors and network failures are worth another try.
    if (response && (attempt >= 3 || response.status < 500)) throw new Error(`${url}: HTTP ${response.status}`)
    await Bun.sleep(1500 * attempt)
  }
}

function embedded<T>(html: string, id: string): T {
  const match = html.match(new RegExp(`<script[^>]*id="${id}"[^>]*>([\\s\\S]*?)</script>`))
  if (!match) throw new Error(`home page: no #${id} record`)
  return JSON.parse(match[1]!) as T
}

async function sources() {
  const html = await (await get(`${SITE}/`, 'text/html')).text()
  const ships = embedded<Ship[]>(html, 'voyage-log')
  const activity = embedded<Activity[]>(html, 'voyage-activity')
  const metrics = (await (await get(`${SITE}/metrics.json`, 'application/json')).json()) as Metrics
  if (!ships.length) throw new Error('home page: the ship log is empty')
  if (!activity.length) throw new Error('home page: the commit activity record is empty')
  if (!metrics.work?.some(w => w.metrics?.length)) throw new Error('metrics.json: no figures')
  return { ships, activity, metrics }
}

const repoCache = new Map<string, Promise<Repo>>()
function repo(name: string): Promise<Repo> {
  if (!repoCache.has(name)) repoCache.set(name, get(`https://api.github.com/repos/${name}`, 'application/vnd.github+json').then(r => r.json() as Promise<Repo>))
  return repoCache.get(name)!
}

// ---------------------------------------------------------------- dates and numbers

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000
const date = (iso: string, year = true) => {
  const [y, m, d] = iso.split('-').map(Number)
  return `${d} ${MONTHS[m! - 1]}${year ? ` ${y}` : ''}`
}
const count = (n: number) => n.toLocaleString('en-GB')

// ---------------------------------------------------------------- drawing

// andrewwilkinson.io DESIGN.md: night ground, bone ink, graphite, one ember accent. The page keeps
// its night ground at every hour; the light drawing differs only in the sea, which keeps the day watch.
const TONES = { ground: '#191d23', ink: '#eee9dd', shade: '#6f6a5f', muted: '#a3adba', line: '#47515f', ember: '#cbaa78' }

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const MONO = 0.6 // JetBrains Mono advance, in em
/** The first wording that fits, or the first one cut short. */
const fit = (wordings: string[], size: number, room: number) => {
  const max = Math.floor(room / (size * MONO)), text = wordings.find(wording => wording.length <= max) ?? wordings[0]!
  return text.length <= max ? text : `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`
}
const fx = (n: number) => String(Math.round(n * 10) / 10)

/** The site's block lettering (site/block-type.ts), for the letters the two profiles' names use. */
const GLYPHS: Record<string, string> = {
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#', B: '####.|#...#|#...#|####.|#...#|#...#|####.',
  D: '####.|#...#|#...#|#...#|#...#|#...#|####.', E: '#####|#....|#....|####.|#....|#....|#####',
  G: '.####|#....|#....|#.###|#...#|#...#|.####', I: '###|.#.|.#.|.#.|.#.|.#.|###',
  K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#', L: '#....|#....|#....|#....|#....|#....|#####',
  N: '#...#|##..#|#.#.#|#.#.#|#..##|#...#|#...#', O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.',
  R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#', S: '.####|#....|#....|.###.|....#|....#|####.',
  W: '#...#|#...#|#...#|#.#.#|#.#.#|##.##|#...#', '.': '.|.|.|.|.|.|#',
}

/** A word in blocks: a square per pixel with a shaded edge under it, and a closing full stop in ember. */
function blocks(word: string, x: number, y: number, size: number): string {
  let face = '', side = '', stop = '', column = 0
  for (const letter of word.toUpperCase()) {
    const rows = GLYPHS[letter]?.split('|')
    if (!rows) throw new Error(`no block letter for "${letter}"; copy it from the site's block-type.ts`)
    rows.forEach((row, r) => [...row].forEach((pixel, c) => {
      if (pixel !== '#') return
      const square = (shift: number) => `M${fx(x + (column + c + shift) * size)} ${fx(y + (r + shift) * size)}h${fx(size * 0.92)}v${fx(size * 0.92)}h${fx(size * -0.92)}z`
      if (letter === '.') stop += square(0); else face += square(0)
      side += square(0.26)
    }))
    column += rows[0]!.length + 1
  }
  return `<path fill="${TONES.shade}" d="${side}"/><path fill="${TONES.ink}" d="${face}"/>${stop && `<path fill="${TONES.ember}" d="${stop}"/>`}`
}

/** A record on the water, as the site floats it. `scene.ts` places four; this says what each one is. */
function float(slot: number, ship: Ship | undefined): string {
  return `<g id="float${slot}">${ship ? `<use href="#buoy${ship.kind}${slot ? '' : 'L'}"/>` : ''}</g>`
}

type Voyage = { ships: Ship[]; latest: { when: string; titles: string[] }; count: string }

function render(voyage: Voyage, layoutName: LayoutName, scene: string, font: string, alt: string): string {
  const { width: W, height: H, name, lines, sea, strip } = LAYOUTS[layoutName]
  const T = TONES
  const words = CONFIG.name.map((word, i) => blocks(i === CONFIG.name.length - 1 ? `${word}.` : word, name.x, name.y + i * name.lead, name.size)).join('')
  const lineSize = Math.min(lines.size, lines.room / (Math.max(...CONFIG.lines.map(line => line.length)) * MONO))
  const said = CONFIG.lines.map((line, i) => `<text x="${name.x}" y="${lines.y + i * lines.lead}" fill="${T.ink}" font-size="${fx(lineSize)}">${escape(line)}</text>`).join('')

  // The strip along the foot, as on the site: when I last shipped, what it was, and how many are in the log.
  const advance = strip.size * MONO, right = W - name.x
  const text = (x: number, y: number, fill: string, value: string, end = false) => `<text x="${fx(x)}" y="${y}" fill="${fill}" font-size="${strip.size}"${end ? ' text-anchor="end"' : ''}>${escape(value)}</text>`
  const { when, titles } = voyage.latest
  const [first, second] = strip.rows as [number, number?]
  const countWidth = voyage.count.length * advance
  const titleAt = second ? name.x : name.x + (when.length + 2) * advance
  const room = (second ? right : right - countWidth - 2 * advance) - titleAt
  const foot = text(name.x, first, T.muted, when) + text(titleAt, second ?? first, T.ink, fit(titles, strip.size, room)) + text(right, first, T.muted, voyage.count, true)

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t d">
<title id="t">${escape(CONFIG.name.join(' '))}</title>
<desc id="d">${escape(alt)}</desc>
<style>@font-face{font-family:'JBM';src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 800}
text{font-family:'JBM','JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace}</style>
<defs>${[0, 1, 2, 3].map(slot => float(slot, voyage.ships[slot])).join('')}</defs>
<rect width="${W}" height="${H}" fill="${T.ground}"/>
${scene}
<rect y="${sea.bottom}" width="${W}" height="${H - sea.bottom}" fill="${T.ground}"/>
<rect y="${sea.bottom}" width="${W}" height="3" fill="${T.line}"/>
${words}${said}
${foot}
</svg>
`
}

/** The sea and the ship, drawn by `scene.ts` and kept from the committed file. */
function keptScene(file: string): string {
  const path = join(ROOT, CONFIG.assets, file)
  const scene = existsSync(path) && readFileSync(path, 'utf8').match(/^<g id="scene".*<\/g>$/m)?.[0]
  if (!scene) throw new Error(`${file}: no <g id="scene">; run bun scripts/scene.ts first`)
  return scene
}

// ---------------------------------------------------------------- README blocks

/**
 * The ship log only grows. A sharp drop against the committed drawing means a
 * broken or truncated source, so stop rather than publish a thinner profile.
 */
function guardAgainstShrinkage(ships: number) {
  const readme = readFileSync(join(ROOT, CONFIG.readme), 'utf8')
  const previous = Number(readme.match(/([\d,]+) ships? (?:records|in the log)/)?.[1]?.replace(/,/g, '') ?? 0)
  if (previous && ships < previous * 0.9) throw new Error(`ship log shrank from ${previous} to ${ships} records; refusing to redraw`)
}

/** Ship titles come from the site; keep them from breaking a Markdown link. */
const linkText = (text: string) => text.replace(/\s+/g, ' ').replace(/([\[\]\\])/g, '\\$1')

async function main() {
  const { ships, activity, metrics } = await sources()
  const known = new Set([...ships.map(s => s.project), ...activity.map(a => a.project)])
  const lanes = (CONFIG.lanes ?? [...new Set([...activity.map(a => a.project), ...ships.map(s => s.project)])]).filter(lane => known.has(lane))
  if (!lanes.length) throw new Error('no configured lane appears in the public records')
  const mine = ships.filter(s => lanes.includes(s.project)).sort((a, b) => b.date.localeCompare(a.date) || a.project.localeCompare(b.project))
  const work = activity.filter(a => lanes.includes(a.project))
  if (!mine.length) throw new Error('no ship records on the configured lanes')

  const commitDays = work.flatMap(a => Object.keys(a.days))
  // The site publishes only the last 180 days of commits, so the voyage is
  // anchored to the first ship record instead: a fixed origin that does not
  // slide (and rescale the wake) every day.
  const start = mine.map(s => s.date).sort()[0]!
  const end = [...commitDays, ...mine.map(s => s.date)].sort().at(-1)!
  const commits = work.reduce((sum, a) => sum + Object.values(a.days).reduce((x, y) => x + y, 0), 0)
  if (!commits) throw new Error('home page: no commits on the configured lanes')
  const latest = mine[0]!
  // Keep the whole title in the image description. A long milestone can use its project on the drawing.
  const shortTitle = latest.title.replace(/: (\d+ packs?) updated$/, ' · $1')
  guardAgainstShrinkage(mine.length)
  const voyage: Voyage = {
    ships: mine,
    latest: { when: `Shipped ${date(latest.date)}`, titles: [latest.title, shortTitle, latest.project] },
    count: `${count(mine.length)} ships logged`,
  }
  const alt = CONFIG.alt.replace('{ships}', count(mine.length)).replace('{commits}', count(commits))
    + ` Latest ship · ${date(latest.date)} · ${latest.title}.`

  const font = readFileSync(join(ROOT, CONFIG.assets, 'fonts/JetBrainsMono.woff2')).toString('base64')
  const files: Record<string, string> = {}
  for (const layout of ['wide', 'narrow'] as const) for (const theme of ['dark', 'light'] as const) {
    const file = `voyage-${layout}-${theme}.svg`
    files[file] = render(voyage, layout, keptScene(file), font, alt)
  }
  const src = (file: string) => `${CONFIG.assetBase}/${file}`

  const blocks: Record<string, string> = {
    hero: [
      '<picture>',
      `  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="${src('voyage-narrow-dark.svg')}">`,
      `  <source media="(max-width: 600px)" srcset="${src('voyage-narrow-light.svg')}">`,
      `  <source media="(prefers-color-scheme: dark)" srcset="${src('voyage-wide-dark.svg')}">`,
      `  <img src="${src('voyage-wide-light.svg')}" width="100%" alt="${escape(alt)}">`,
      '</picture>',
    ].join('\n'),
    log: mine.slice(0, CONFIG.logCount).map(s => `- \`${date(s.date)}\` [${linkText(s.title)}](<${s.url}>)`).join('\n'),
    // HTML, not Markdown: a line that opens with the marker comment is a raw HTML block.
    caption: `${count(mine.length)} ships and ${count(commits)} commits since ${date(start)}. Redrawn daily from the public <a href="${SITE}/ships/">ship log</a>.`,
    latest: `[${latest.title}](${latest.url}), ${date(latest.date)}`,
  }
  // Figures arrive already rounded down to their published step, e.g. "$610k+".
  for (const { key, value, asOf } of metrics.work.flatMap(w => w.metrics ?? [])) {
    blocks[`fig:${key}`] = value
    // Month precision: confirming reads re-date figures daily, and a profile
    // commit for an unchanged figure is noise.
    blocks[`asof:${key}`] = `${MONTHS[Number(asOf.slice(5, 7)) - 1]} ${asOf.slice(0, 4)}`
  }

  const readmePath = join(ROOT, CONFIG.readme)
  let readme = readFileSync(readmePath, 'utf8')
  const wanted = [...new Set([...readme.matchAll(/<!-- v:(\S+) -->/g)].map(m => m[1]!))]
  for (const name of wanted) {
    const opens = readme.split(`<!-- v:${name} -->`).length - 1, closes = readme.split(`<!-- /v:${name} -->`).length - 1
    if (opens !== closes) throw new Error(`${CONFIG.readme}: <!-- v:${name} --> has ${opens} opening and ${closes} closing markers`)
    if (name.startsWith('stars:')) {
      const r = await repo(name.slice(6))
      if (r.private || r.archived) throw new Error(`${name}: repository is ${r.private ? 'private' : 'archived'}`)
      blocks[name] = count(r.stargazers_count)
    }
    if (!(name in blocks)) throw new Error(`${CONFIG.readme}: no value for <!-- v:${name} -->`)
  }
  const block = (name: string, value: string) => value.includes('\n') ? `\n${value}\n` : value
  readme = readme.replace(/<!-- v:(\S+) -->[\s\S]*?<!-- \/v:\1 -->/g, (_, name: string) => `<!-- v:${name} -->${block(name, blocks[name]!)}<!-- /v:${name} -->`)

  const outputs: [string, string][] = [[readmePath, readme], ...Object.entries(files).map(([file, svg]): [string, string] => [join(ROOT, CONFIG.assets, file), svg])]
  const stale = outputs.filter(([path, text]) => !existsSync(path) || readFileSync(path, 'utf8') !== text)
  if (CHECK) {
    if (stale.length) { console.error(`stale: ${stale.map(([p]) => p.replace(`${ROOT}/`, '')).join(', ')}`); process.exit(1) }
    console.log('up to date')
    return
  }
  mkdirSync(join(ROOT, CONFIG.assets), { recursive: true })
  for (const [path, text] of stale) writeFileSync(path, text)
  console.log(`${mine.length} ships, ${count(commits)} commits, ${lanes.length} lanes, ${start} to ${end}; latest ${latest.title}`)
  for (const [file, svg] of Object.entries(files)) console.log(`  ${file} ${(svg.length / 1024).toFixed(0)} KB`)
  console.log(stale.length ? `wrote ${stale.length} file(s)` : 'no changes')
}

await main()
