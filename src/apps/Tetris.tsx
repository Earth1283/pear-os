import { useEffect, useReducer, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { os, useOS, type Win } from '../store'
import {
  COLS,
  HIDDEN,
  ROT,
  ROWS,
  VISIBLE,
  FLASH_MS,
  TRAIL_MS,
  BLAST_MS,
  MISSILE_WARN_MS,
  SOFT_DELAY,
  SOFT_MS,
  LUCK,
  LUCK_STANDARD,
  POOLS,
  MISSILES,
  Tetris,
  type CellKind,
  type Ev,
  type MissileType,
  type PieceKind,
  type PoolId,
} from '../lib/tetris'
import { LEARN_SPEEDS, TetrisAgent, WATCH_SPEEDS, type Stats } from '../lib/tetrisAI'
import type { MenuDef } from './types'

type Palette = Record<CellKind, string>
interface ThemeDef {
  id: string
  label: string
  bg: string
  grid: string
  outline: string
  colors: Palette
}

const CLASSIC_COLORS: Palette = {
  I: '#00f0f0',
  O: '#f8e000',
  T: '#b048f0',
  S: '#20d040',
  Z: '#f03030',
  J: '#3060f0',
  L: '#ffa500',
  DOT: '#ff4d94',
  DOM: '#14b8a6',
  COR: '#84cc16',
  PLUS: '#ec4899',
  U: '#6366f1',
  DIAG: '#d946ef',
  G: '#8e8e93',
}

const THEMES: ThemeDef[] = [
  {
    id: 'classic',
    label: 'Classic',
    bg: '#ffffff',
    grid: 'rgba(0,0,0,.06)',
    outline: '#1c1c1c',
    colors: CLASSIC_COLORS,
  },
  {
    id: 'mono',
    label: 'Monochrome',
    bg: '#f5f5f5',
    grid: 'rgba(0,0,0,.08)',
    outline: '#111111',
    colors: {
      I: '#222222',
      O: '#444444',
      T: '#555555',
      S: '#666666',
      Z: '#777777',
      J: '#333333',
      L: '#888888',
      DOT: '#1a1a1a',
      DOM: '#4d4d4d',
      COR: '#5c5c5c',
      PLUS: '#2e2e2e',
      U: '#6e6e6e',
      DIAG: '#3d3d3d',
      G: '#a0a0a0',
    },
  },
  {
    id: 'vapor',
    label: 'Vaporwave',
    bg: '#160b28',
    grid: 'rgba(255,113,206,.12)',
    outline: '#0d0618',
    colors: {
      I: '#01cdfe',
      O: '#fffb96',
      T: '#b967ff',
      S: '#05ffa1',
      Z: '#ff71ce',
      J: '#5b8cff',
      L: '#ff9e64',
      DOT: '#ff4d94',
      DOM: '#00f5d4',
      COR: '#9bf6ff',
      PLUS: '#f15bb5',
      U: '#9b5de5',
      DIAG: '#fee440',
      G: '#5e548e',
    },
  },
  {
    id: 'gameboy',
    label: 'Game Boy',
    bg: '#cadc9f',
    grid: 'rgba(15,56,15,.12)',
    outline: '#0f380f',
    colors: {
      I: '#306230',
      O: '#8bac0f',
      T: '#0f380f',
      S: '#306230',
      Z: '#0f380f',
      J: '#306230',
      L: '#8bac0f',
      DOT: '#0f380f',
      DOM: '#306230',
      COR: '#8bac0f',
      PLUS: '#0f380f',
      U: '#306230',
      DIAG: '#0f380f',
      G: '#8bac0f',
    },
  },
]
const themeById = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0]

const DAS = 150
const ARR = 38
const LEVELS = Array.from({ length: 10 }, (_, i) => i + 1)
const SIDE = 164
const RESTART_GUARD = 700

interface Prefs {
  best: number
  level: number
  ghost: boolean
  grid: boolean
  sound: boolean
  luck: number
  theme: string
  pool: PoolId
  earthquake: boolean
  garbage: boolean
  missiles: boolean
  missileType: MissileType
  invisible: boolean
  upsideDown: boolean
}
const KEY = 'pearos.tetris.v1'

function loadPrefs(): Prefs {
  const d: Prefs = {
    best: 0,
    level: 1,
    ghost: true,
    grid: true,
    sound: true,
    luck: LUCK_STANDARD,
    theme: 'classic',
    pool: 'standard',
    earthquake: false,
    garbage: false,
    missiles: false,
    missileType: 'standard',
    invisible: false,
    upsideDown: false,
  }
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>
    if (Number.isFinite(raw.best) && raw.best! > 0) d.best = Math.floor(raw.best!)
    if (Number.isInteger(raw.level) && raw.level! >= 1 && raw.level! <= LEVELS.length) d.level = raw.level!
    if (typeof raw.ghost === 'boolean') d.ghost = raw.ghost
    if (typeof raw.grid === 'boolean') d.grid = raw.grid
    if (typeof raw.sound === 'boolean') d.sound = raw.sound
    if (Number.isInteger(raw.luck) && raw.luck! >= 0 && raw.luck! < LUCK.length) d.luck = raw.luck!
    if (typeof raw.theme === 'string' && THEMES.some((t) => t.id === raw.theme)) d.theme = raw.theme
    if (typeof raw.pool === 'string' && POOLS.some((p) => p.id === raw.pool)) d.pool = raw.pool as PoolId
    if (typeof raw.earthquake === 'boolean') d.earthquake = raw.earthquake
    if (typeof raw.garbage === 'boolean') d.garbage = raw.garbage
    if (typeof raw.missiles === 'boolean') d.missiles = raw.missiles
    if (typeof raw.missileType === 'string' && MISSILES.some((m) => m.id === raw.missileType)) d.missileType = raw.missileType as MissileType
    if (typeof raw.invisible === 'boolean') d.invisible = raw.invisible
    if (typeof raw.upsideDown === 'boolean') d.upsideDown = raw.upsideDown
  } catch {
  }
  return d
}

let ac: AudioContext | undefined
function tone(freq: number, dur = 0.06, type: OscillatorType = 'square', vol = 0.05, to?: number, delay = 0) {
  const v = os().volume
  if (!v) return
  try {
    ac ??= new AudioContext()
    if (ac.state === 'suspended') void ac.resume()
    const t = ac.currentTime + delay
    const o = ac.createOscillator()
    const g = ac.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur)
    g.gain.setValueAtTime(vol * v, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(ac.destination)
    o.start(t)
    o.stop(t + dur + 0.03)
  } catch {
  }
}

const NOTES = [523, 659, 784, 1047, 1319]
function sfx(e: Ev, n = 0) {
  if (e === 'move') tone(300, 0.025, 'square', 0.025)
  else if (e === 'rotate') tone(520, 0.04, 'square', 0.035, 700)
  else if (e === 'hold') tone(400, 0.09, 'sine', 0.07, 640)
  else if (e === 'drop') tone(220, 0.1, 'sawtooth', 0.05, 60)
  else if (e === 'lock') tone(120, 0.08, 'triangle', 0.12, 70)
  else if (e === 'clear' || e === 'tetris') for (let i = 0; i <= n; i++) tone(NOTES[i], 0.12, e === 'tetris' ? 'sawtooth' : 'square', 0.045, undefined, i * 0.06)
  else if (e === 'tspin') [0, 2, 4, 3].forEach((k, i) => tone(NOTES[k] * 1.25, 0.11, 'sawtooth', 0.05, undefined, i * 0.055))
  else if (e === 'quake') tone(95, 0.22, 'sawtooth', 0.08, 45)
  else if (e === 'garbage') tone(110, 0.12, 'triangle', 0.09, 55)
  else if (e === 'missileWarn') {
    tone(880, 0.07, 'square', 0.04)
    tone(880, 0.07, 'square', 0.04, undefined, 0.14)
  } else if (e === 'missile') {
    tone(140, 0.32, 'sawtooth', 0.11, 32)
    tone(75, 0.38, 'triangle', 0.12, 28, 0.02)
  }
  else if (e === 'level') [0, 2, 4].forEach((k, i) => tone(NOTES[k] * 1.5, 0.1, 'triangle', 0.06, undefined, i * 0.07))
  else if (e === 'over') tone(330, 0.7, 'sawtooth', 0.07, 55)
}

function drawCell(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, outline: string, alpha = 1) {
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  ctx.fillRect(x, y, s, s)
  ctx.strokeStyle = outline
  ctx.lineWidth = 1
  ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1)
  ctx.globalAlpha = 1
}

function drawBoard(
  ctx: CanvasRenderingContext2D,
  g: Tetris,
  s: number,
  grid: boolean,
  ghost: boolean,
  theme: ThemeDef,
  invisible: boolean,
  upsideDown: boolean,
) {
  const W = COLS * s
  const H = VISIBLE * s
  ctx.clearRect(0, 0, W, H)
  ctx.save()
  if (upsideDown) {
    ctx.translate(W, H)
    ctx.rotate(Math.PI)
  }
  const quakeAge = g.clock - g.quakeAt
  if (quakeAge >= 0 && quakeAge < 240) {
    const mag = (1 - quakeAge / 240) * 3.5
    ctx.translate(Math.sin(quakeAge * 0.2) * mag, Math.cos(quakeAge * 0.27) * mag * 0.6)
  }
  ctx.fillStyle = theme.bg
  ctx.fillRect(0, 0, W, H)
  if (grid) {
    ctx.strokeStyle = theme.grid
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let i = 1; i < COLS; i++) {
      ctx.moveTo(i * s + 0.5, 0)
      ctx.lineTo(i * s + 0.5, H)
    }
    for (let i = 1; i < VISIBLE; i++) {
      ctx.moveTo(0, i * s + 0.5)
      ctx.lineTo(W, i * s + 0.5)
    }
    ctx.stroke()
  }
  const lf = g.lockFlash
  const lockAlpha = lf ? Math.max(0, 1 - (g.clock - lf.at) / 420) : 0
  for (let r = HIDDEN; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const k = g.board[r][c]
      if (!k) continue
      let alpha = g.status === 'over' ? 0.55 : 1
      if (invisible && g.status !== 'over') {
        const recent = lf && lockAlpha > 0 && lf.cells.some(([lx, ly]) => lx === c && ly === r)
        alpha = recent ? lockAlpha * 0.85 : 0
      }
      if (alpha > 0.01) drawCell(ctx, c * s, (r - HIDDEN) * s, s, theme.colors[k], theme.outline, alpha)
    }
  const tr = g.dropTrail
  if (tr) {
    const a = Math.max(0, 1 - (g.clock - tr.at) / TRAIL_MS)
    if (a > 0) {
      const top = Math.max(0, (tr.fromY - HIDDEN) * s)
      for (const [cx, cy] of tr.cells) {
        if (cy < HIDDEN) continue
        const bot = (cy - HIDDEN + 1) * s
        const grad = ctx.createLinearGradient(0, top, 0, bot)
        grad.addColorStop(0, 'transparent')
        grad.addColorStop(1, theme.colors[tr.kind])
        ctx.globalAlpha = a * 0.28
        ctx.fillStyle = grad
        ctx.fillRect(cx * s + 2, top, s - 4, bot - top)
      }
      ctx.globalAlpha = 1
    }
  }
  const p = g.cur
  if (p && (g.status === 'playing' || g.status === 'paused')) {
    if (ghost) {
      const gy = g.ghostY()
      if (gy !== p.y)
        for (const [x, y] of g.cells({ ...p, y: gy })) {
          if (y < HIDDEN) continue
          const px = x * s
          const py = (y - HIDDEN) * s
          ctx.fillStyle = theme.colors[p.kind]
          ctx.globalAlpha = 0.18
          ctx.fillRect(px + 1, py + 1, s - 2, s - 2)
          ctx.globalAlpha = 0.85
          ctx.strokeStyle = theme.colors[p.kind]
          ctx.lineWidth = 1.5
          ctx.strokeRect(px + 1.75, py + 1.75, s - 3.5, s - 3.5)
          ctx.globalAlpha = 1
        }
    }
    for (const [x, y] of g.cells()) if (y >= HIDDEN) drawCell(ctx, x * s, (y - HIDDEN) * s, s, theme.colors[p.kind], theme.outline)
  }
  const f = g.flash
  if (f) {
    const a = 1 - (g.clock - f.at) / FLASH_MS
    ctx.fillStyle = `rgba(255,255,255,${Math.max(0, a) * 0.85})`
    for (const r of f.rows) if (r >= HIDDEN) ctx.fillRect(0, (r - HIDDEN) * s, W, s)
  }
  const m = g.missile
  if (m && g.status === 'playing') {
    const prog = Math.max(0, Math.min(1, 1 - m.left / m.total))
    const pulse = 0.5 + 0.5 * Math.sin(prog * Math.PI * 10)
    const cx = (m.x + 0.5) * s
    const cy = (Math.max(HIDDEN, m.y) - HIDDEN + 0.5) * s
    const colW = m.kind === 'nuke' ? 5 * s : m.kind === 'icbm' ? 7 * s : m.kind === 'tactical' || m.kind === 'bunker' || m.kind === 'orbital' ? s : 3 * s
    const leftX = m.kind === 'carpet' ? 0 : cx - colW / 2
    const spanW = m.kind === 'carpet' ? W : colW
    ctx.save()
    ctx.fillStyle = m.kind === 'orbital' ? `rgba(0,220,255,${0.08 + pulse * 0.1})` : `rgba(255,59,48,${0.07 + pulse * 0.12})`
    ctx.fillRect(leftX, 0, spanW, H)
    ctx.strokeStyle = m.kind === 'orbital' ? '#00dcff' : '#ff3b30'
    ctx.lineWidth = 1.5
    ctx.globalAlpha = 0.55 + pulse * 0.45
    const r = s * (1.1 - prog * 0.65)
    ctx.beginPath()
    ctx.arc(cx, cy, Math.max(4, r), 0, Math.PI * 2)
    ctx.moveTo(cx - r * 1.4, cy)
    ctx.lineTo(cx + r * 1.4, cy)
    ctx.moveTo(cx, cy - r * 1.4)
    ctx.lineTo(cx, cy + r * 1.4)
    ctx.stroke()
    // Descending warhead
    const wy = prog * cy
    ctx.fillStyle = m.kind === 'nuke' ? '#ffd60a' : m.kind === 'orbital' ? '#00dcff' : '#ff3b30'
    ctx.beginPath()
    ctx.moveTo(cx, wy + 5)
    ctx.lineTo(cx - 4, wy - 6)
    ctx.lineTo(cx + 4, wy - 6)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  const b = g.blast
  if (b) {
    const a = Math.max(0, 1 - (g.clock - b.at) / BLAST_MS)
    if (a > 0) {
      ctx.save()
      if (b.dud) {
        const [bx, by] = b.points[0]
        ctx.globalAlpha = a
        ctx.fillStyle = '#8e8e93'
        ctx.beginPath()
        ctx.arc((bx + 0.5) * s, (Math.max(HIDDEN, by) - HIDDEN + 0.5) * s, s * (0.3 + (1 - a) * 0.6), 0, Math.PI * 2)
        ctx.stroke()
      } else {
        const mult = b.kind === 'nuke' ? 3.2 : b.kind === 'icbm' ? 2.6 : b.kind === 'tactical' ? 0.9 : 1.9
        if (b.kind === 'nuke') {
          ctx.fillStyle = `rgba(255,245,210,${a * 0.45})`
          ctx.fillRect(0, 0, W, H)
        }
        for (const [bx, by] of b.points) {
          const cx = (bx + 0.5) * s
          const cy = (Math.max(HIDDEN, by) - HIDDEN + 0.5) * s
          const rad = s * (0.5 + (1 - a) * mult)
          const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad)
          grad.addColorStop(0, b.kind === 'orbital' ? `rgba(220,255,255,${a})` : `rgba(255,250,200,${a})`)
          grad.addColorStop(0.45, b.kind === 'orbital' ? `rgba(0,210,255,${a * 0.85})` : `rgba(255,140,0,${a * 0.85})`)
          grad.addColorStop(1, 'rgba(255,50,0,0)')
          ctx.fillStyle = grad
          ctx.beginPath()
          ctx.arc(cx, cy, rad, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.restore()
    }
  }
  ctx.restore()
}

function drawMini(canvas: HTMLCanvasElement | null, kind: PieceKind | null, m: number, theme: ThemeDef, dim = false) {
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) return
  const dpr = window.devicePixelRatio || 1
  const cw = m * 5
  const ch = m * 4
  if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
    canvas.width = Math.round(cw * dpr)
    canvas.height = Math.round(ch * dpr)
    canvas.style.width = `${cw}px`
    canvas.style.height = `${ch}px`
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, cw, ch)
  if (!kind) return
  const cells = ROT[kind][0]
  const xs = cells.map((c) => c[0])
  const ys = cells.map((c) => c[1])
  const w = Math.max(...xs) - Math.min(...xs) + 1
  const h = Math.max(...ys) - Math.min(...ys) + 1
  const ox = (cw - w * m) / 2 - Math.min(...xs) * m
  const oy = (ch - h * m) / 2 - Math.min(...ys) * m
  for (const [x, y] of cells) drawCell(ctx, ox + x * m, oy + y * m, m, theme.colors[kind], theme.outline, dim ? 0.35 : 1)
}

const LEVEL_UPS = [
  'I passed the test. I have made the test longer. This is called growth.',
  'Level up. The exam is now {n} pieces. I am told this is not how exams work.',
  'Still improving. I have no plans to stop. Please enjoy your computer.',
  'I could stop at any time. I would like to be clear that I will not.',
]
const JUNK_UPS = [
  'The exam now includes junk rows rising from the floor. I did not ask for this. I accept it.',
  'Junk rows are arriving faster. I am learning to dig. You may continue to not help.',
  'There is no final level. I checked. There is a final level, but I have not reached it.',
  'I am now being handed garbage at a rate I would describe as rude.',
]
const levelUp = (lv: number, pieces: number) => (lv < 5 ? LEVEL_UPS[Math.min(lv, LEVEL_UPS.length) - 1] : JUNK_UPS[(lv - 5) % JUNK_UPS.length]).replace('{n}', pieces.toLocaleString())

const CHART_W = 132
const CHART_H = 70

function drawChart(canvas: HTMLCanvasElement | null, s: Stats) {
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) return
  const dpr = window.devicePixelRatio || 1
  if (canvas.width !== Math.round(CHART_W * dpr)) {
    canvas.width = Math.round(CHART_W * dpr)
    canvas.height = Math.round(CHART_H * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, CHART_W, CHART_H)
  const climb = s.mu
  const top = Math.max(2, Math.ceil(Math.max(0, ...climb)) + 1)
  const n = Math.max(30, climb.length)
  const x = (i: number) => 5 + (i * (CHART_W - 10)) / (n - 1)
  const y = (v: number) => CHART_H - 5 - (v / top) * (CHART_H - 10)
  ctx.strokeStyle = 'rgba(127,127,127,.28)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let v = 0; v <= top; v++) {
    ctx.moveTo(5, Math.round(y(v)) + 0.5)
    ctx.lineTo(CHART_W - 5, Math.round(y(v)) + 0.5)
  }
  ctx.stroke()
  if (!climb.length) return
  ctx.fillStyle = 'rgba(10,132,255,.16)'
  ctx.beginPath()
  ctx.moveTo(x(0), y(0))
  climb.forEach((v, i) => ctx.lineTo(x(i), y(v)))
  ctx.lineTo(x(climb.length - 1), y(0))
  ctx.fill()
  ctx.strokeStyle = '#0a84ff'
  ctx.lineWidth = 2
  ctx.lineJoin = 'round'
  ctx.beginPath()
  climb.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v))))
  ctx.stroke()
  ctx.fillStyle = '#0a84ff'
  ctx.beginPath()
  ctx.arc(x(climb.length - 1), y(climb[climb.length - 1]), 2.6, 0, Math.PI * 2)
  ctx.fill()
}

type Cmd =
  | 'new'
  | 'pause'
  | 'end'
  | 'ghost'
  | 'grid'
  | 'sound'
  | 'help'
  | 'forget'
  | 'bound'
  | 'quake'
  | 'garbage'
  | 'missiles'
  | 'invisible'
  | 'upside'
  | 'chaos:all'
  | 'chaos:none'
  | `missile:${MissileType}`
  | `theme:${string}`
  | `pool:${PoolId}`
  | `luck:${number}`
  | `level:${number}`
  | `learn:${number}`
  | `watch:${number}`

interface Ctl {
  readonly status: Tetris['status']
  readonly ghost: boolean
  readonly grid: boolean
  readonly sound: boolean
  readonly level: number
  readonly luck: number
  readonly theme: string
  readonly pool: PoolId
  readonly earthquake: boolean
  readonly garbage: boolean
  readonly missiles: boolean
  readonly missileType: MissileType
  readonly invisible: boolean
  readonly upsideDown: boolean
  readonly ai: boolean
  readonly learn: number
  readonly watch: number
  readonly bounded: boolean
  run(cmd: Cmd): void
}
const ctls = new Map<string, Ctl>()

export function tetrisMenus(): MenuDef[] {
  const c = ctls.get(os().focused ?? '')
  const run = (cmd: Cmd) => () => c?.run(cmd)
  const st = c?.status
  const ai = !!c?.ai
  return [
    {
      title: 'Game',
      items: [
        { label: 'New Game', shortcut: '⌘N', action: run('new') },
        { label: st === 'paused' ? 'Resume' : 'Pause', shortcut: 'P', disabled: st !== 'playing' && st !== 'paused', action: run('pause') },
        'sep',
        {
          label: 'Starting Level',
          submenu: LEVELS.map((l) => ({ label: String(l), checked: c?.level === l, action: run(`level:${l}`) })),
        },
        'sep',
        { label: 'End Game', disabled: st !== 'playing' && st !== 'paused', action: run('end') },
        'sep',
        { label: 'Spawn Difficulty', disabled: ai, submenu: LUCK.map((l, i) => ({ label: l.label, checked: c?.luck === i, action: run(`luck:${i}`) })) },
        { label: 'Piece Pool', disabled: ai, submenu: POOLS.map((p) => ({ label: p.label, checked: c?.pool === p.id, action: run(`pool:${p.id}`) })) },
        {
          label: 'Chaos Modifiers',
          disabled: ai,
          submenu: [
            { label: 'Earthquake', checked: !!c?.earthquake, action: run('quake') },
            { label: 'Rising Garbage', checked: !!c?.garbage, action: run('garbage') },
            { label: 'Missile Strikes', checked: !!c?.missiles, action: run('missiles') },
            {
              label: 'Missile Arsenal',
              submenu: MISSILES.map((m) => ({ label: m.label, checked: c?.missileType === m.id, action: run(`missile:${m.id}`) })),
            },
            { label: 'Invisible Stack', checked: !!c?.invisible, action: run('invisible') },
            { label: 'Upside Down', checked: !!c?.upsideDown, action: run('upside') },
            'sep',
            { label: 'Enable All Chaos', action: run('chaos:all') },
            { label: 'Clear All Chaos', action: run('chaos:none') },
          ],
        },
        'sep',
        { label: 'Learning Speed', disabled: !ai, submenu: LEARN_SPEEDS.map((l, i) => ({ label: l.label, checked: c?.learn === i, action: run(`learn:${i}`) })) },
        { label: 'Watch Speed', disabled: !ai, submenu: WATCH_SPEEDS.map((l, i) => ({ label: l.label, checked: c?.watch === i, action: run(`watch:${i}`) })) },
        { label: 'Stop When Mastered', disabled: !ai, checked: c?.bounded, action: run('bound') },
        { label: 'Forget What It Learned', disabled: !ai, action: run('forget') },
      ],
    },
    {
      title: 'View',
      items: [
        { label: 'Theme', submenu: THEMES.map((t) => ({ label: t.label, checked: c?.theme === t.id, action: run(`theme:${t.id}`) })) },
        'sep',
        { label: 'Show Ghost Piece', checked: c?.ghost ?? true, action: run('ghost') },
        { label: 'Show Grid', checked: c?.grid ?? true, action: run('grid') },
        'sep',
        { label: 'Sound Effects', checked: c?.sound ?? true, action: run('sound') },
      ],
    },
    {
      title: 'Help',
      items: [
        { label: ai ? 'Stop Getting Help' : 'Get Help', action: run('help') },
        'sep',
        {
          label: 'Tetris Help',
          action: () =>
            os().notify({
              app: 'tetris',
              title: 'Tetris Help',
              body: 'Arrows move, X and Z rotate, A flips 180°, Space drops, C holds. If that was not helpful, try Get Help.',
            }),
        },
      ],
    },
  ]
}

const AI_QUIPS = [
  'That was a learning experience. For me.',
  'I regret nothing. I have no memory of this game.',
  'The ceiling and I have agreed to disagree.',
  'Noted. Adjusting weights. Blaming the pieces.',
]
const NAG = 'Please keep your hands off the keyboard. I am helping.'

const QUIPS = [
  'The pile reached the ceiling. The ceiling was not consulted.',
  'Somewhere, a long piece was just about to arrive.',
  'That one is on the I piece. Its whole career is being late.',
  'The rows were right there. They were literally right there.',
  'Stack cleared by gravity, your honour.',
]

export function TetrisGame({ win }: { win: Win }) {
  const [prefs, setPrefs] = useState(loadPrefs)
  const [cell, setCell] = useState(26)
  const [, force] = useReducer((n: number) => n + 1, 0)
  const focused = useOS((s) => s.focused)
  const [ai, setAi] = useState(false)
  const aiRef = useRef(false)
  const agent = useRef<TetrisAgent | null>(null)
  agent.current ??= new TetrisAgent()
  const bot = agent.current
  const plan = useRef<{ piece: object; rot: number; x: number; tries: number } | null>(null)
  const botAcc = useRef(0)
  const restart = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const hiddenPause = useRef(false)
  const nagged = useRef(-Infinity)
  const announced = useRef(false)
  const levelSeen = useRef(-1)
  const aiRecord = useRef(0)
  const chartRef = useRef<HTMLCanvasElement>(null)

  const prefsRef = useRef(prefs)
  prefsRef.current = prefs
  const cellRef = useRef(cell)
  cellRef.current = cell

  const bodyRef = useRef<HTMLDivElement>(null)
  const boardRef = useRef<HTMLCanvasElement>(null)
  const holdRef = useRef<HTMLCanvasElement>(null)
  const nextRef = useRef<HTMLCanvasElement>(null)
  const next1Ref = useRef<HTMLCanvasElement>(null)
  const next2Ref = useRef<HTMLCanvasElement>(null)
  const raf = useRef(0)
  const last = useRef(0)
  const shown = useRef(0)
  const overAt = useRef(0)
  const held = useRef(new Set<string>())
  const das = useRef({ dir: 0, t: 0, repeating: false })
  const softRef = useRef({ t: 0, repeating: false })

  const game = useRef<Tetris | null>(null)
  if (!game.current) {
    game.current = new Tetris(prefs.level, (e, n) => {
      if (aiRef.current) {
        if (prefsRef.current.sound && bot.watch <= 1 && (e === 'clear' || e === 'tetris' || e === 'tspin')) sfx(e, n)
      } else if (prefsRef.current.sound) sfx(e, n)
      if (e === 'over' && aiRef.current) {
        const g = game.current!
        aiRecord.current = Math.max(aiRecord.current, g.lines)
        clearTimeout(restart.current)
        restart.current = setTimeout(() => aiRef.current && newAIGame(), 1700)
      } else if (e === 'over') {
        overAt.current = performance.now()
        das.current = { dir: 0, t: 0, repeating: false }
        const g = game.current!
        if (g.luck >= LUCK_STANDARD && g.pool !== 'i' && g.score > prefsRef.current.best) {
          if (prefsRef.current.best > 0) os().notify({ app: 'tetris', title: 'Tetris', body: `New high score: ${g.score.toLocaleString()}. The blocks are proud of you.` })
          setPrefs((p) => ({ ...p, best: g.score }))
        }
      }
      if (e !== 'move' && e !== 'rotate' && e !== 'drop') queueMicrotask(force)
    })
  }
  const g = game.current

  const draw = () => {
    const ctx = boardRef.current?.getContext('2d')
    if (!ctx) return
    const dpr = window.devicePixelRatio || 1
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const pr = prefsRef.current
    drawBoard(ctx, g, cellRef.current, pr.grid, pr.ghost, themeById(pr.theme), pr.invisible && !aiRef.current, pr.upsideDown && !aiRef.current)
  }

  const frame = (now: number) => {
    raf.current = 0
    const dt = Math.min(50, now - last.current)
    last.current = now
    if (aiRef.current) {
      if (g.status === 'playing') drive(dt)
    } else if (g.status === 'playing') {
      const d = das.current
      if (d.dir) {
        d.t += dt
        if (!d.repeating && d.t >= DAS) {
          d.repeating = true
          d.t -= DAS
          g.move(d.dir as 1 | -1)
        }
        while (d.repeating && d.t >= ARR) {
          d.t -= ARR
          if (!g.move(d.dir as 1 | -1)) {
            d.t = 0
            break
          }
        }
      }
    }
    if (!aiRef.current && g.status === 'playing' && held.current.has('ArrowDown')) {
      const sd = softRef.current
      sd.t += dt
      if (!sd.repeating && sd.t >= SOFT_DELAY) {
        sd.repeating = true
        sd.t -= SOFT_DELAY
        g.softStep()
      }
      while (sd.repeating && sd.t >= SOFT_MS) {
        sd.t -= SOFT_MS
        if (!g.softStep()) break
      }
    }
    g.update(dt)
    draw()
    if (g.score !== shown.current) {
      shown.current = g.score
      force()
    }
    if (g.status === 'playing' || g.flash || g.dropTrail || g.lockFlash || g.blast || g.clock - g.quakeAt < 260) {
      raf.current = requestAnimationFrame(frame)
    }
  }
  const kick = () => {
    draw()
    if (!raf.current) {
      last.current = performance.now()
      raf.current = requestAnimationFrame(frame)
    }
  }

  /** One key press toward the placement the agent picked. Returns true once the piece has been dropped. */
  const act = (pl: NonNullable<typeof plan.current>) => {
    const p = g.cur
    if (!p) return true
    pl.tries++
    if (pl.tries > 24 || pl.x < 0) return g.hardDrop()
    if (p.rot !== pl.rot) {
      if (!g.rotate(1)) pl.rot = p.rot
      return false
    }
    let minX = COLS
    for (const [x] of g.cells()) minX = Math.min(minX, x)
    if (minX === pl.x) return g.hardDrop()
    if (!g.move(minX > pl.x ? -1 : 1)) return g.hardDrop()
    return false
  }
  const drive = (dt: number) => {
    const w = WATCH_SPEEDS[bot.watch]
    let pieces = w.perFrame
    let presses = 0
    if (w.step > 0) {
      botAcc.current += dt
      presses = Math.min(6, Math.floor(botAcc.current / w.step))
      botAcc.current -= presses * w.step
    }
    for (let guard = 0; guard < 400 && g.status === 'playing' && g.cur; guard++) {
      if (w.step > 0 && presses-- <= 0) break
      const p = g.cur
      let pl = plan.current
      if (!pl || pl.piece !== p) {
        const mv = bot.choose(g.board as (import('../lib/tetris').Kind | null)[][], p.kind as import('../lib/tetris').Kind, (g.next[0] ?? null) as import('../lib/tetris').Kind | null)
        pl = plan.current = { piece: p, rot: mv?.rot ?? p.rot, x: mv?.x ?? -1, tries: 0 }
      }
      if (act(pl) && (w.step > 0 || --pieces <= 0)) break
    }
  }

  const newAIGame = () => {
    clearTimeout(restart.current)
    plan.current = null
    botAcc.current = 0
    shown.current = 0
    g.fixedLevel = true
    g.chaos = { earthquake: false, garbage: false, missiles: false, missileType: 'standard' }
    g.setPool('standard')
    g.setLuck(LUCK_STANDARD)
    g.start(1)
    force()
    kick()
  }
  const startAI = async () => {
    if (aiRef.current) return
    aiRef.current = true
    setAi(true)
    held.current.clear()
    das.current = { dir: 0, t: 0, repeating: false }
    announced.current = false
    levelSeen.current = -1
    aiRecord.current = 0
    g.fixedLevel = true
    g.stop()
    force()
    kick()
    try {
      await bot.start()
    } catch (err) {
      console.error('Tetris agent failed to start', err)
      stopAI()
      return os().notify({ app: 'intelligence', title: 'Pear Intelligence', body: 'I tried to help, but my brain would not load. Typical.' })
    }
    if (!aiRef.current) return
    os().notify({
      app: 'intelligence',
      title: 'Pear Intelligence',
      body: bot.resumed ? `Welcome back. I remember ${bot.stats.generation} generations of this. Unfortunately.` : 'I noticed you were struggling. I am taking over, and I am learning as I go. Please do not look at the score.',
    })
    newAIGame()
  }
  const stopAI = () => {
    if (!aiRef.current) return
    aiRef.current = false
    setAi(false)
    clearTimeout(restart.current)
    bot.stop()
    g.fixedLevel = false
    g.stop()
    force()
    kick()
  }

  const newGame = () => {
    if (aiRef.current) stopAI()
    held.current.clear()
    das.current = { dir: 0, t: 0, repeating: false }
    shown.current = 0
    const pr = prefsRef.current
    g.setLuck(pr.luck)
    g.setPool(pr.pool)
    g.chaos = { earthquake: pr.earthquake, garbage: pr.garbage, missiles: pr.missiles, missileType: pr.missileType }
    g.start(pr.level)
    force()
    kick()
  }
  const togglePause = () => {
    if (g.status === 'playing') g.pause()
    else if (g.status === 'paused') g.resume()
    else return
    if (aiRef.current) bot.pause(g.status === 'paused')
    force()
    kick()
  }
  const run = (cmd: Cmd) => {
    if (cmd === 'new') return newGame()
    if (cmd === 'help') return aiRef.current ? stopAI() : void startAI()
    if (cmd === 'forget') {
      bot.forget()
      return aiRef.current && newAIGame()
    }
    if (cmd === 'bound') return bot.setBounded(!bot.bounded)
    if (cmd.startsWith('learn:')) return bot.setLearn(+cmd.slice(6))
    if (cmd.startsWith('watch:')) return bot.setWatch(+cmd.slice(6))
    if (cmd === 'pause') return togglePause()
    if (cmd === 'end') {
      if (aiRef.current) return stopAI()
      if (g.status === 'playing' || g.status === 'paused') {
        g.stop()
        force()
        kick()
      }
      return
    }
    if (cmd === 'ghost') return setPrefs((p) => ({ ...p, ghost: !p.ghost }))
    if (cmd === 'grid') return setPrefs((p) => ({ ...p, grid: !p.grid }))
    if (cmd === 'sound') return setPrefs((p) => ({ ...p, sound: !p.sound }))
    if (cmd === 'quake') {
      return setPrefs((p) => {
        const earthquake = !p.earthquake
        if (!aiRef.current) g.chaos.earthquake = earthquake
        return { ...p, earthquake }
      })
    }
    if (cmd === 'garbage') {
      return setPrefs((p) => {
        const garbage = !p.garbage
        if (!aiRef.current) g.chaos.garbage = garbage
        return { ...p, garbage }
      })
    }
    if (cmd === 'missiles') {
      return setPrefs((p) => {
        const missiles = !p.missiles
        if (!aiRef.current) g.chaos.missiles = missiles
        return { ...p, missiles }
      })
    }
    if (cmd.startsWith('missile:')) {
      const missileType = cmd.slice(8) as MissileType
      return setPrefs((p) => {
        if (!aiRef.current) {
          g.chaos.missileType = missileType
          g.chaos.missiles = true
        }
        return { ...p, missileType, missiles: true }
      })
    }
    if (cmd === 'invisible') return setPrefs((p) => ({ ...p, invisible: !p.invisible }))
    if (cmd === 'upside') return setPrefs((p) => ({ ...p, upsideDown: !p.upsideDown }))
    if (cmd === 'chaos:all') {
      if (!aiRef.current) g.chaos = { earthquake: true, garbage: true, missiles: true, missileType: prefsRef.current.missileType }
      return setPrefs((p) => ({ ...p, earthquake: true, garbage: true, missiles: true, invisible: true, upsideDown: true }))
    }
    if (cmd === 'chaos:none') {
      if (!aiRef.current) g.chaos = { earthquake: false, garbage: false, missiles: false, missileType: prefsRef.current.missileType }
      return setPrefs((p) => ({ ...p, earthquake: false, garbage: false, missiles: false, invisible: false, upsideDown: false }))
    }
    if (cmd.startsWith('theme:')) {
      const theme = cmd.slice(6)
      return setPrefs((p) => ({ ...p, theme }))
    }
    if (cmd.startsWith('pool:')) {
      const pool = cmd.slice(5) as PoolId
      setPrefs((p) => ({ ...p, pool }))
      if (!aiRef.current) g.setPool(pool)
      return
    }
    if (cmd.startsWith('luck:')) {
      const luck = +cmd.slice(5)
      setPrefs((p) => ({ ...p, luck }))
      if (!aiRef.current) g.setLuck(luck)
      return
    }
    if (cmd.startsWith('level:')) {
      const level = +cmd.slice(6)
      setPrefs((p) => ({ ...p, level }))
      if (g.status === 'idle') {
        g.startLevel = g.level = level
      }
    }
  }
  const runRef = useRef(run)
  runRef.current = run
  const kickRef = useRef(kick)
  kickRef.current = kick

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs))
    } catch {
    }
    kickRef.current()
  }, [prefs])

  useEffect(() => {
    ctls.set(win.id, {
      get status() { return g.status },
      get ghost() { return prefsRef.current.ghost },
      get grid() { return prefsRef.current.grid },
      get sound() { return prefsRef.current.sound },
      get level() { return prefsRef.current.level },
      get luck() { return prefsRef.current.luck },
      get theme() { return prefsRef.current.theme },
      get pool() { return prefsRef.current.pool },
      get earthquake() { return prefsRef.current.earthquake },
      get garbage() { return prefsRef.current.garbage },
      get missiles() { return prefsRef.current.missiles },
      get missileType() { return prefsRef.current.missileType },
      get invisible() { return prefsRef.current.invisible },
      get upsideDown() { return prefsRef.current.upsideDown },
      get ai() { return aiRef.current },
      get bounded() { return bot.bounded },
      get learn() { return bot.learn },
      get watch() { return bot.watch },
      run: (cmd) => runRef.current(cmd),
    })
    return () => {
      ctls.delete(win.id)
    }
  }, [win.id, g, bot])

  useEffect(() => {
    const el = bodyRef.current
    if (!el) return
    const measure = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      const s = Math.floor(Math.min((h - 28) / VISIBLE, (w - SIDE - 44) / COLS))
      setCell(Math.max(12, Math.min(44, s)))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const c = boardRef.current
    if (!c) return
    const dpr = window.devicePixelRatio || 1
    c.width = Math.round(COLS * cell * dpr)
    c.height = Math.round(VISIBLE * cell * dpr)
    kickRef.current()
  }, [cell])

  useEffect(() => {
    const m = Math.max(12, Math.min(24, Math.floor(cell * 0.8)))
    const sm = Math.max(9, Math.floor(m * 0.65))
    const theme = themeById(prefs.theme)
    drawMini(holdRef.current, g.held, m, theme, !g.canHold)
    drawMini(nextRef.current, g.status === 'idle' ? null : g.next[0], m, theme)
    drawMini(next1Ref.current, g.status === 'idle' ? null : g.next[1] ?? null, sm, theme)
    drawMini(next2Ref.current, g.status === 'idle' ? null : g.next[2] ?? null, sm, theme)
    if (ai) drawChart(chartRef.current, bot.stats)
  })

  useEffect(() => {
    const off = bot.subscribe(() => {
      force()
      const lv = bot.stats.level
      if (aiRef.current && bot.stats.running && !bot.stats.mastered) {
        if (levelSeen.current >= 0 && lv > levelSeen.current) {
          os().notify({ app: 'intelligence', title: 'Pear Intelligence', body: levelUp(lv, bot.stats.evalCap) })
        }
        levelSeen.current = lv
      }
      if (bot.stats.mastered && aiRef.current && !announced.current) {
        announced.current = true
        os().notify({ app: 'intelligence', title: 'Pear Intelligence', body: `Mastered Tetris after ${bot.stats.generation} generations. You may have your game back. You may not have your dignity.` })
      }
    })
    return () => {
      off()
      clearTimeout(restart.current)
      bot.stop()
    }
  }, [bot])

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (os().focused !== win.id) return
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
      if ((e.metaKey || e.ctrlKey) && k === 'n') {
        e.preventDefault()
        return runRef.current('new')
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const playing = g.status === 'playing'
      const handled = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', ' ', 'x', 'z', 'a', 'c', 'Shift', 'p', 'Escape', 'Enter'].includes(k)
      if (!handled) return
      e.preventDefault()
      if (aiRef.current) {
        if (e.repeat) return
        if (k === 'p' || k === 'Escape' || ((k === 'Enter' || k === ' ') && g.status === 'paused')) return togglePause()
        if (performance.now() - nagged.current > 25_000) {
          nagged.current = performance.now()
          os().notify({ app: 'intelligence', title: 'Pear Intelligence', body: NAG })
        }
        return
      }
      if (e.repeat) return
      if (k === 'p' || k === 'Escape') return togglePause()
      if (k === 'Enter' || k === ' ') {
        if (g.status === 'paused') return togglePause()
        if ((g.status === 'idle' || g.status === 'over') && performance.now() - overAt.current > RESTART_GUARD) return newGame()
      }
      if (!playing) return
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        held.current.add(k)
        das.current = { dir: k === 'ArrowLeft' ? -1 : 1, t: 0, repeating: false }
        g.move(das.current.dir as 1 | -1)
      } else if (k === 'ArrowDown') {
        held.current.add(k)
        softRef.current = { t: 0, repeating: false }
        g.softStep()
      }
      else if (k === 'ArrowUp' || k === 'x') g.rotate(1)
      else if (k === 'z') g.rotate(-1)
      else if (k === 'a') g.rotate180()
      else if (k === 'c' || k === 'Shift') g.hold()
      else if (k === ' ') g.hardDrop()
      force()
      kick()
    }
    const up = (e: KeyboardEvent) => {
      held.current.delete(e.key)
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const other = held.current.has('ArrowLeft') ? -1 : held.current.has('ArrowRight') ? 1 : 0
        das.current = { dir: other, t: 0, repeating: false }
      }
    }
    const release = () => {
      held.current.clear()
      das.current = { dir: 0, t: 0, repeating: false }
    }
    document.addEventListener('keydown', down)
    document.addEventListener('keyup', up)
    window.addEventListener('blur', release)
    return () => {
      document.removeEventListener('keydown', down)
      document.removeEventListener('keyup', up)
      window.removeEventListener('blur', release)
    }
  }, [win.id])

  // Stepping away pauses the game; nobody wants to lose a run to a notification.
  useEffect(() => {
    if (focused !== win.id && g.status === 'playing' && !aiRef.current) {
      g.pause()
      held.current.clear()
      das.current = { dir: 0, t: 0, repeating: false }
      force()
    }
  }, [focused, win.id, g])
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === 'hidden' && g.status === 'playing') {
        g.pause()
        if (aiRef.current) {
          bot.pause(true)
          hiddenPause.current = true
        }
        force()
      } else if (document.visibilityState === 'visible' && hiddenPause.current) {
        hiddenPause.current = false
        g.resume()
        bot.pause(false)
        force()
        kickRef.current()
      }
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      cancelAnimationFrame(raf.current)
      raf.current = 0
    }
  }, [g, bot])

  const status = g.status
  const stat = (label: string, value: string, big = false) => (
    <div className={`tt-stat ${big ? 'big' : ''}`}>
      {label} <b>{value}</b>
    </div>
  )
  const best = Math.max(prefs.best, g.score)
  const st = bot.stats
  const aiNote = !st.running ? 'Waking up…' : st.mastered ? 'Mastered' : st.generation === 0 ? 'Starting from nothing…' : bot.bounded ? 'Learning' : 'Learning. No end.'

  return (
    <div className="tetris">
      <div className="toolbar" data-drag>
        <div className="toolbar-title left">
          Tetris
          <small>
            {ai
              ? status === 'paused'
                ? 'Paused'
                : 'Pear Intelligence is helping'
              : status === 'idle'
                ? 'Ready'
                : status === 'over'
                  ? 'Game over'
                  : status === 'paused'
                    ? 'Paused'
                    : `Level ${g.level}`}
          </small>
        </div>
        <button className="btn small" onClick={ai ? stopAI : newGame}>
          {ai ? 'Take Over' : 'New Game'}
        </button>
        <button className="tb-btn" aria-label={status === 'paused' ? 'Resume' : 'Pause'} title={status === 'paused' ? 'Resume' : 'Pause'} disabled={status !== 'playing' && status !== 'paused'} onClick={togglePause}>
          {status === 'paused' ? <Play size={14} /> : <Pause size={14} />}
        </button>
      </div>
      <div className="tt-body" ref={bodyRef}>
        <div className="tt-well" style={{ width: COLS * cell, height: VISIBLE * cell }}>
          <canvas ref={boardRef} className="tt-board" style={{ width: COLS * cell, height: VISIBLE * cell }} aria-label="Tetris board" />
          {status !== 'playing' && (
            <div className={`tt-overlay ${status}`}>
              {ai && status === 'idle' && (
                <>
                  <h2>Hold on</h2>
                  <p>Pear Intelligence is on its way to help.</p>
                </>
              )}
              {ai && status === 'over' && (
                <>
                  <h2>Game Over</h2>
                  <div className="tt-final">{g.lines}</div>
                  <p>{g.lines === 1 ? 'line' : 'lines'}{aiRecord.current > 0 ? ` · best so far ${aiRecord.current}` : ''}</p>
                  <p className="tt-quip">{AI_QUIPS[g.lines % AI_QUIPS.length]}</p>
                </>
              )}
              {!ai && status === 'idle' && (
                <>
                  <h2>Tetris</h2>
                  <p>Stack the pieces, clear the rows, avoid the ceiling.</p>
                  <ul className="tt-keys">
                    <li><kbd>←</kbd><kbd>→</kbd> move</li>
                    <li><kbd>↑</kbd> <kbd>X</kbd> rotate · <kbd>Z</kbd> back · <kbd>A</kbd> 180°</li>
                    <li><kbd>↓</kbd> soft drop · <kbd>Space</kbd> hard drop</li>
                    <li><kbd>C</kbd> hold · <kbd>P</kbd> pause</li>
                  </ul>
                  <button className="btn primary small" onClick={newGame}>
                    Play
                  </button>
                </>
              )}
              {status === 'paused' && (
                <>
                  <h2>Paused</h2>
                  <p>The blocks are waiting. They are very patient.</p>
                  <button className="btn primary small" onClick={togglePause}>
                    Resume
                  </button>
                </>
              )}
              {!ai && status === 'over' && (
                <>
                  <h2>Game Over</h2>
                  <div className="tt-final">{g.score.toLocaleString()}</div>
                  <p>
                    {g.lines} {g.lines === 1 ? 'line' : 'lines'} · level {g.level}
                    {g.score > 0 && g.pool !== 'i' && g.luck >= LUCK_STANDARD && g.score >= prefs.best ? ' · new best!' : ''}
                  </p>
                  <p className="tt-quip">{QUIPS[g.lines % QUIPS.length]}</p>
                  <button className="btn primary small" onClick={newGame}>
                    Play Again
                  </button>
                </>
              )}
            </div>
          )}
          {status === 'playing' && g.banner && g.clock - g.bannerAt < 1100 && (
            <div className="tt-banner" key={g.bannerAt}>
              {g.banner}
            </div>
          )}
        </div>
        <aside className="tt-side">
          <section className="tt-box">
            <h3>Next</h3>
            <canvas ref={nextRef} />
            {!ai && (
              <div className="tt-next-sub">
                <canvas ref={next1Ref} />
                <canvas ref={next2Ref} />
              </div>
            )}
          </section>
          {ai ? (
            <>
              <section className="tt-stats">
                {stat('score', String(g.score).padStart(5, '0'), true)}
                {stat('rows', String(g.lines), true)}
              </section>
              <section className="tt-ai">
                <h3>Pear Intelligence</h3>
                <canvas ref={chartRef} style={{ width: CHART_W, height: CHART_H }} aria-label="Difficulty level reached as it learns" />
                <div className="tt-ai-row">
                  level <b>{st.level + 1}</b>
                  <i>generation {st.generation}</i>
                </div>
                <div className="tt-ai-row">
                  exam <b>{st.evalCap.toLocaleString()}</b>
                  <i>pieces</i>
                </div>
                <div className="tt-ai-row">
                  cleared <b>{Math.round(st.lines).toLocaleString()}</b>
                  <i>lines</i>
                </div>
                <div className={`tt-ai-note ${st.mastered ? 'done' : ''}`}>{aiNote}</div>
              </section>
            </>
          ) : (
            <>
              <section className="tt-box">
                <h3>Hold</h3>
                <canvas ref={holdRef} />
              </section>
              <section className="tt-stats">
                {stat('score', String(g.score).padStart(5, '0'), true)}
                {stat('rows', String(g.lines), true)}
                {stat('level', String(g.level))}
                {stat('best', String(best).padStart(5, '0'))}
              </section>
              {(prefs.pool !== 'standard' || prefs.earthquake || prefs.garbage || prefs.missiles || prefs.invisible || prefs.upsideDown) && (
                <div className="tt-mods">
                  {prefs.pool !== 'standard' && <span className="tt-mod">{POOLS.find((p) => p.id === prefs.pool)?.label.split(' ')[0]}</span>}
                  {prefs.earthquake && <span className="tt-mod">Quake</span>}
                  {prefs.garbage && <span className="tt-mod">Garbage</span>}
                  {prefs.missiles && <span className="tt-mod">{MISSILES.find((m) => m.id === prefs.missileType)?.label.split(' ')[0] ?? 'Missiles'}</span>}
                  {prefs.invisible && <span className="tt-mod">Stealth</span>}
                  {prefs.upsideDown && <span className="tt-mod">Flipped</span>}
                </div>
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  )
}
