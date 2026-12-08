// Tetris rules, with no UI in sight: 7-bag randomiser, SRS rotation and wall kicks, hold, ghost,
// lock delay with move resets, guideline scoring. The app drives it with `update(dt)` and listens to events.

export type Kind = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L'
export const KINDS: Kind[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L']

export type CursedKind = 'DOT' | 'DOM' | 'COR' | 'PLUS' | 'U' | 'DIAG'
export const CURSED_KINDS: CursedKind[] = ['DOT', 'DOM', 'COR', 'PLUS', 'U', 'DIAG']
export type PieceKind = Kind | CursedKind
export type CellKind = PieceKind | 'G'
export const ALL_KINDS: PieceKind[] = [...KINDS, ...CURSED_KINDS]

export const POOLS = [
  { id: 'standard', label: 'Standard (7-Bag)' },
  { id: 'cursed', label: 'Cursed (Pentominoes & Friends)' },
  { id: 'sz', label: 'Oops! All S & Z' },
  { id: 'i', label: 'Oops! All I' },
] as const
export type PoolId = (typeof POOLS)[number]['id']

export const MISSILES = [
  { id: 'standard', label: 'Standard Ordnance (3×3)' },
  { id: 'tactical', label: 'Tactical Precision (1×1)' },
  { id: 'bunker', label: 'Bunker Buster (Column Drill)' },
  { id: 'orbital', label: 'Orbital Laser (Full Column)' },
  { id: 'carpet', label: 'Carpet Bombing (Row Sweep)' },
  { id: 'cluster', label: 'Cluster Munition (Scatter)' },
  { id: 'nuke', label: 'Tactical Nuke (5×5)' },
  { id: 'icbm', label: 'ICBM (7×3 Wide)' },
  { id: 'dud', label: 'Budget Surplus (50% Dud)' },
  { id: 'random', label: "Dealer's Choice (Random)" },
] as const
export type MissileType = (typeof MISSILES)[number]['id']

export interface ChaosOpts {
  earthquake: boolean
  garbage: boolean
  missiles: boolean
  missileType: MissileType
}

export const COLS = 10
export const ROWS = 22
/** The top two rows are the spawn area and are not drawn. */
export const HIDDEN = 2
export const VISIBLE = ROWS - HIDDEN

export const LOCK_MS = 500
export const MAX_RESETS = 15
export const SOFT_MS = 45
/** How long ↓ must be held before it starts repeating; a tap is exactly one row. */
export const SOFT_DELAY = 160
export const FLASH_MS = 260
const MAX_LEVEL = 20
const PREVIEW = 5

type Cell = [number, number]

/**
 * How the next piece is chosen. `p` is the chance that the game looks at your board and hands you the piece
 * that suits it best (`sign` 1) or worst (`sign` -1); otherwise it deals from the 7-bag as usual.
 * The preview stays honest: a piece is chosen the moment it enters the preview, against the board as it
 * stands after your last lock, so it cannot react to the piece you are still holding.
 */
export const LUCK = [
  { label: 'Convenient', p: 0.85, sign: 1 },
  { label: 'Kind', p: 0.4, sign: 1 },
  { label: 'Standard', p: 0, sign: 1 },
  { label: 'Unlucky', p: 0.4, sign: -1 },
  { label: 'Rooting Against You', p: 1, sign: -1 },
]
export const LUCK_STANDARD = 2

const SHAPE: Record<PieceKind, string[]> = {
  I: ['....', 'XXXX', '....', '....'],
  O: ['XX', 'XX'],
  T: ['.X.', 'XXX', '...'],
  S: ['.XX', 'XX.', '...'],
  Z: ['XX.', '.XX', '...'],
  J: ['X..', 'XXX', '...'],
  L: ['..X', 'XXX', '...'],
  DOT: ['X'],
  DOM: ['XX', '..'],
  COR: ['X.', 'XX'],
  PLUS: ['.X.', 'XXX', '.X.'],
  U: ['X.X', 'XXX', '...'],
  DIAG: ['X..', '.X.', '..X'],
}

function rotations(kind: PieceKind): Cell[][] {
  let m = SHAPE[kind].map((r) => r.split(''))
  const out: Cell[][] = []
  for (let i = 0; i < 4; i++) {
    const cells: Cell[] = []
    m.forEach((row, y) => row.forEach((ch, x) => ch === 'X' && cells.push([x, y])))
    out.push(cells)
    const n = m.length
    const prev = m
    m = prev.map((_, r) => prev.map((__, c) => prev[n - 1 - c][r]))
  }
  return out
}

/** ROT[kind][rotation] is the list of filled [x, y] cells inside the piece's box. */
export const ROT = Object.fromEntries(ALL_KINDS.map((k) => [k, rotations(k)])) as Record<PieceKind, Cell[][]>

// Super Rotation System kicks, written the way the guideline does (y points up).
const KICK_JLSTZ: Record<string, Cell[]> = {
  '01': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '10': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '12': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '21': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '23': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '32': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '30': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '03': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
}
const KICK_I: Record<string, Cell[]> = {
  '01': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '10': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '12': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  '21': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '23': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '32': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '30': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '03': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
}
const KICK_180: Cell[] = [[0, 0], [0, -1], [1, 0], [-1, 0], [0, 1], [1, -1], [-1, -1]]
const NO_KICK: Cell[] = [[0, 0]]

const kicks = (kind: PieceKind, from: number, to: number) =>
  kind === 'O' || kind === 'DOT' || kind === 'PLUS' ? NO_KICK : (kind === 'I' ? KICK_I : KICK_JLSTZ)[`${from}${to}`] ?? NO_KICK

export interface Piece {
  kind: PieceKind
  rot: number
  x: number
  y: number
}

export type Status = 'idle' | 'playing' | 'paused' | 'over'
export type Ev = 'move' | 'rotate' | 'lock' | 'hold' | 'drop' | 'clear' | 'tetris' | 'tspin' | 'quake' | 'garbage' | 'missileWarn' | 'missile' | 'level' | 'over'

const LINE_POINTS = [0, 100, 300, 500, 800]
export const CLEAR_NAMES = ['', 'Single', 'Double', 'Triple', 'Tetris']

export const TRAIL_MS = 180
export const GARBAGE_MS = 12000
export const MISSILE_MS = 9000
export const MISSILE_WARN_MS = 2200
export const BLAST_MS = 380
const QUAKE_LOCKS = 5

export class Tetris {
  board: (CellKind | null)[][] = Tetris.empty()
  cur: Piece | null = null
  held: PieceKind | null = null
  queue: PieceKind[] = []
  status: Status = 'idle'
  score = 0
  lines = 0
  level: number
  combo = -1
  b2b = false
  /** Rows that just cleared, for a brief flash. */
  flash: { rows: number[]; at: number } | null = null
  /** Brief vertical beam on hard drop. */
  dropTrail: { cells: Cell[]; kind: PieceKind; fromY: number; toY: number; at: number } | null = null
  /** Cells that just locked (used by Invisible Stack to briefly reveal). */
  lockFlash: { cells: Cell[]; at: number } | null = null
  /** Incoming missile lock-on warning. */
  missile: { x: number; y: number; left: number; total: number; kind: Exclude<MissileType, 'random'> } | null = null
  /** Active detonation visual. */
  blast: { points: Cell[]; kind: Exclude<MissileType, 'random'>; dud?: boolean; at: number } | null = null
  /** Clock time of the most recent earthquake, for screen-shake. */
  quakeAt = -Infinity
  /** Label for the last clear, shown until the next one. */
  banner = ''
  /** Clock time of the most recent banner, for pop animation. */
  bannerAt = 0
  clock = 0
  /** When set the level stays put however many lines clear (the AI demo uses this). */
  fixedLevel = false

  /** Index into LUCK. Only the 7-bag deals pieces when this is Standard. */
  luck = LUCK_STANDARD
  pool: PoolId = 'standard'
  chaos: ChaosOpts = { earthquake: false, garbage: false, missiles: false, missileType: 'standard' }

  private bag: PieceKind[] = []
  canHold = true
  private acc = 0
  private lockT = 0
  private resets = 0
  private lowest = 0
  private lastAction: 'move' | 'rotate' | 'drop' | null = null
  private lastKickBig = false
  private locks = 0
  private garbageAcc = 0
  private missileAcc = 0

  startLevel: number
  private emit: (e: Ev, n?: number) => void
  private rand: () => number

  constructor(
    startLevel = 1,
    emit: (e: Ev, n?: number) => void = () => {},
    rand: () => number = Math.random,
  ) {
    this.startLevel = startLevel
    this.emit = emit
    this.rand = rand
    this.level = startLevel
  }

  static empty() {
    return Array.from({ length: ROWS }, () => Array<CellKind | null>(COLS).fill(null))
  }

  start(level = this.startLevel) {
    this.startLevel = level
    this.level = level
    this.board = Tetris.empty()
    this.held = null
    this.queue = []
    this.bag = []
    this.score = this.lines = 0
    this.combo = -1
    this.b2b = false
    this.flash = null
    this.dropTrail = null
    this.lockFlash = null
    this.missile = null
    this.blast = null
    this.quakeAt = -Infinity
    this.banner = ''
    this.bannerAt = 0
    this.canHold = true
    this.locks = 0
    this.garbageAcc = 0
    this.missileAcc = 0
    this.status = 'playing'
    this.refill()
    this.spawn(this.queue.shift()!)
    this.refill()
  }

  /** Back to the empty, not-yet-started board. */
  stop() {
    this.status = 'idle'
    this.cur = null
    this.board = Tetris.empty()
    this.held = null
    this.queue = []
    this.score = this.lines = 0
    this.level = this.startLevel
    this.combo = -1
    this.b2b = false
    this.flash = null
    this.dropTrail = null
    this.lockFlash = null
    this.missile = null
    this.blast = null
    this.quakeAt = -Infinity
    this.banner = ''
    this.bannerAt = 0
    this.locks = 0
    this.garbageAcc = 0
    this.missileAcc = 0
  }

  pause() {
    if (this.status === 'playing') this.status = 'paused'
  }
  resume() {
    if (this.status === 'paused') this.status = 'playing'
  }

  get next() {
    return this.queue.slice(0, PREVIEW)
  }

  /** Seconds-per-row curve from the guideline, in milliseconds. */
  get interval() {
    const l = Math.min(this.level, MAX_LEVEL) - 1
    return Math.max(16, 1000 * Math.pow(0.8 - l * 0.007, l))
  }

  /** Changes how pieces are dealt, from the next one chosen on. */
  setLuck(i: number) {
    this.luck = Math.min(LUCK.length - 1, Math.max(0, i | 0))
    if (this.luck !== LUCK_STANDARD) this.queue.length = Math.min(this.queue.length, 1)
    this.refill()
  }

  /** Changes the piece pool, resetting the bag and upcoming queue (beyond the immediate next piece). */
  setPool(pool: PoolId) {
    if (this.pool === pool) return
    this.pool = pool
    this.bag = []
    this.queue.length = Math.min(this.queue.length, 1)
    this.refill()
  }

  private poolKinds(): PieceKind[] {
    if (this.pool === 'cursed') return ALL_KINDS
    if (this.pool === 'sz') return ['S', 'Z']
    if (this.pool === 'i') return ['I']
    return KINDS
  }

  private refill() {
    const { p, sign } = LUCK[this.luck]
    // Pieces that are chosen against the board are only chosen when they are about to be shown.
    const want = p > 0 ? 1 : 7 + PREVIEW
    while (this.queue.length < want) this.queue.push(p > 0 && this.rand() < p ? this.pick(sign) : this.fromBag())
  }

  private fromBag(): PieceKind {
    if (!this.bag.length) {
      this.bag = [...this.poolKinds()]
      for (let i = this.bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.rand() * (i + 1))
        ;[this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]
      }
    }
    return this.bag.pop()!
  }

  /** The piece whose best landing on this board is the best (sign 1) or worst (sign -1), ties broken at random. */
  private pick(sign: number): PieceKind {
    const kinds = this.poolKinds()
    const rated = kinds.map((k) => ({ k, v: sign * this.rate(k) }))
    const top = Math.max(...rated.map((r) => r.v))
    const best = rated.filter((r) => r.v >= top - 1e-9)
    return best[Math.floor(this.rand() * best.length)].k
  }

  /** How good the best landing for `kind` is on the current board. Higher is easier to live with. */
  private rate(kind: PieceKind) {
    let best = -Infinity
    for (let rot = 0; rot < 4; rot++) {
      for (let x = -2; x < COLS; x++) {
        if (this.collides(kind, rot, x, 0)) continue
        let y = 0
        while (!this.collides(kind, rot, x, y + 1)) y++
        best = Math.max(best, this.value(kind, rot, x, y))
      }
    }
    return best
  }

  /** A classic hand-tuned board score: reward lines, punish holes, bumpiness and height. A topped-out board is the worst there is. */
  private value(kind: PieceKind, rot: number, px: number, py: number) {
    const cells = ROT[kind][rot].map(([cx, cy]) => [px + cx, py + cy])
    if (cells.every(([, y]) => y < HIDDEN)) return -1e3
    const grid = this.board.map((r) => r.map(Boolean))
    for (const [x, y] of cells) if (y >= 0) grid[y][x] = true
    const kept = grid.filter((r) => !r.every(Boolean))
    const lines = ROWS - kept.length
    const rows = [...Array.from({ length: lines }, () => Array<boolean>(COLS).fill(false)), ...kept]
    let holes = 0
    let bump = 0
    let agg = 0
    let prev = 0
    for (let x = 0; x < COLS; x++) {
      let h = 0
      for (let y = 0; y < ROWS; y++) {
        if (rows[y][x]) {
          if (!h) h = ROWS - y
        } else if (h) holes++
      }
      agg += h
      if (x) bump += Math.abs(h - prev)
      prev = h
    }
    return 0.76 * lines - 0.36 * holes - 0.18 * bump - 0.51 * agg
  }

  private collides(kind: PieceKind, rot: number, x: number, y: number) {
    for (const [cx, cy] of ROT[kind][rot]) {
      const nx = x + cx
      const ny = y + cy
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true
      if (ny >= 0 && this.board[ny][nx]) return true
    }
    return false
  }

  private spawn(kind: PieceKind) {
    const x = kind === 'O' ? 4 : kind === 'DOT' || kind === 'DOM' || kind === 'COR' ? 4 : 3
    const p: Piece = { kind, rot: 0, x, y: 0 }
    this.cur = p
    this.acc = this.lockT = this.resets = 0
    this.lastAction = null
    this.lastKickBig = false
    if (this.collides(kind, 0, p.x, p.y)) return this.end()
    // Pieces appear a row above the visible field and drop straight in.
    if (!this.collides(kind, 0, p.x, p.y + 1)) p.y++
    this.lowest = p.y
  }

  private end() {
    this.status = 'over'
    this.cur = null
    this.emit('over')
  }

  cells(p: Piece = this.cur!): Cell[] {
    return ROT[p.kind][p.rot].map(([cx, cy]) => [p.x + cx, p.y + cy])
  }

  get grounded() {
    const p = this.cur
    return !!p && this.collides(p.kind, p.rot, p.x, p.y + 1)
  }

  ghostY() {
    const p = this.cur
    if (!p) return 0
    let y = p.y
    while (!this.collides(p.kind, p.rot, p.x, y + 1)) y++
    return y
  }

  /** A successful shift or turn restarts the lock timer, up to MAX_RESETS times per row reached. */
  private touched() {
    if (!this.grounded) this.lockT = 0
    else if (this.resets < MAX_RESETS) {
      this.lockT = 0
      this.resets++
    }
  }

  private get live() {
    return this.status === 'playing' && !!this.cur
  }

  move(dx: -1 | 1) {
    const p = this.cur
    if (!this.live || !p || this.collides(p.kind, p.rot, p.x + dx, p.y)) return false
    p.x += dx
    this.lastAction = 'move'
    this.touched()
    this.emit('move')
    return true
  }

  rotate(dir: 1 | -1) {
    const p = this.cur
    if (!this.live || !p) return false
    const to = (p.rot + dir + 4) % 4
    const table = kicks(p.kind, p.rot, to)
    for (let i = 0; i < table.length; i++) {
      const [kx, ky] = table[i]
      if (this.collides(p.kind, to, p.x + kx, p.y - ky)) continue
      p.rot = to
      p.x += kx
      p.y -= ky
      this.lastAction = 'rotate'
      this.lastKickBig = i === table.length - 1 && Math.abs(ky) >= 2
      if (p.y > this.lowest) {
        this.lowest = p.y
        this.resets = 0
      }
      this.touched()
      this.emit('rotate')
      return true
    }
    return false
  }

  rotate180() {
    const p = this.cur
    if (!this.live || !p) return false
    const to = (p.rot + 2) % 4
    const table = p.kind === 'O' || p.kind === 'DOT' || p.kind === 'PLUS' ? NO_KICK : KICK_180
    for (const [kx, ky] of table) {
      if (this.collides(p.kind, to, p.x + kx, p.y - ky)) continue
      p.rot = to
      p.x += kx
      p.y -= ky
      this.lastAction = 'rotate'
      this.lastKickBig = false
      if (p.y > this.lowest) {
        this.lowest = p.y
        this.resets = 0
      }
      this.touched()
      this.emit('rotate')
      return true
    }
    return false
  }

  hold() {
    const p = this.cur
    if (!this.live || !p || !this.canHold) return false
    const swap = this.held
    this.held = p.kind
    this.spawn(swap ?? this.take())
    this.canHold = false
    this.emit('hold')
    return true
  }

  hardDrop() {
    const p = this.cur
    if (!this.live || !p) return false
    const fromY = p.y
    const y = this.ghostY()
    this.score += 2 * (y - fromY)
    p.y = y
    if (y > fromY) {
      this.lastAction = 'drop'
      this.dropTrail = { cells: this.cells(p), kind: p.kind, fromY, toY: y, at: this.clock }
    }
    this.emit('drop')
    this.lock()
    return true
  }

  private take() {
    const k = this.queue.shift()!
    this.refill()
    return k
  }

  /** One row down on the player's say-so, worth a point. */
  softStep() {
    const p = this.cur
    if (!this.live || !p || this.collides(p.kind, p.rot, p.x, p.y + 1)) return false
    p.y++
    this.score++
    this.acc = 0
    this.lastAction = 'move'
    if (p.y > this.lowest) {
      this.lowest = p.y
      this.resets = 0
    }
    if (this.grounded) this.lockT = 0
    return true
  }

  update(dt: number) {
    this.clock += dt
    if (this.flash && this.clock - this.flash.at > FLASH_MS) this.flash = null
    if (this.dropTrail && this.clock - this.dropTrail.at > TRAIL_MS) this.dropTrail = null
    if (this.lockFlash && this.clock - this.lockFlash.at > 420) this.lockFlash = null
    if (this.blast && this.clock - this.blast.at > BLAST_MS) this.blast = null
    const p = this.cur
    if (this.status !== 'playing' || !p) return
    if (this.chaos.garbage) {
      this.garbageAcc += dt
      if (this.garbageAcc >= GARBAGE_MS) {
        this.garbageAcc -= GARBAGE_MS
        this.pushGarbage()
        if ((this.status as Status) !== 'playing') return
      }
    } else {
      this.garbageAcc = 0
    }
    if (this.missile) {
      this.missile.left -= dt
      if (this.missile.left <= 0) this.detonateMissile()
    } else if (this.chaos.missiles) {
      this.missileAcc += dt
      if (this.missileAcc >= MISSILE_MS) {
        this.missileAcc -= MISSILE_MS
        this.triggerMissile()
      }
    } else {
      this.missileAcc = 0
    }
    if (this.grounded) {
      this.lockT += dt
      if (this.lockT >= LOCK_MS) this.lock()
      return
    }
    const iv = this.interval
    this.acc += dt
    while (this.acc >= iv && this.cur === p && !this.collides(p.kind, p.rot, p.x, p.y + 1)) {
      this.acc -= iv
      p.y++
      this.lastAction = 'move'
      if (p.y > this.lowest) {
        this.lowest = p.y
        this.resets = 0
      }
    }
    if (this.grounded) {
      this.acc = 0
      this.lockT = 0
    }
  }

  private tspinKind(p: Piece): 'full' | 'mini' | null {
    if (p.kind !== 'T' || this.lastAction !== 'rotate') return null
    const cx = p.x + 1
    const cy = p.y + 1
    const hit = (x: number, y: number) => x < 0 || x >= COLS || y >= ROWS || (y >= 0 && !!this.board[y][x])
    const corners = [hit(cx - 1, cy - 1), hit(cx + 1, cy - 1), hit(cx + 1, cy + 1), hit(cx - 1, cy + 1)]
    if (corners.filter(Boolean).length < 3) return null
    const front = [corners[p.rot], corners[(p.rot + 1) % 4]]
    return (front[0] && front[1]) || this.lastKickBig ? 'full' : 'mini'
  }

  private lock() {
    const p = this.cur!
    const tspin = this.tspinKind(p)
    const cells = this.cells(p)
    for (const [x, y] of cells) if (y >= 0) this.board[y][x] = p.kind
    this.lockFlash = { cells, at: this.clock }
    const lockedOut = cells.every(([, y]) => y < HIDDEN)
    this.emit('lock')
    this.clearLines(tspin)
    if (lockedOut) return this.end()
    this.locks++
    if (this.chaos.earthquake && this.locks % QUAKE_LOCKS === 0) this.earthquake()
    this.canHold = true
    this.spawn(this.take())
  }

  private pushGarbage() {
    if (this.board[0].some(Boolean)) return this.end()
    const hole = Math.floor(this.rand() * COLS)
    const row = Array.from({ length: COLS }, (_, x) => (x === hole ? null : ('G' as CellKind)))
    this.board = [...this.board.slice(1), row]
    const p = this.cur
    if (p && this.collides(p.kind, p.rot, p.x, p.y)) {
      if (p.y > 0 && !this.collides(p.kind, p.rot, p.x, p.y - 1)) p.y--
      else return this.end()
    }
    this.emit('garbage')
  }

  private earthquake() {
    const occupied: number[] = []
    for (let y = HIDDEN; y < ROWS; y++) {
      if (this.board[y].some(Boolean) && !this.board[y].every(Boolean)) occupied.push(y)
    }
    if (!occupied.length) return
    const count = Math.min(occupied.length, 2 + Math.floor(this.rand() * 3))
    for (let i = 0; i < count; i++) {
      const idx = Math.floor(this.rand() * occupied.length)
      const y = occupied.splice(idx, 1)[0]
      const dir = this.rand() < 0.5 ? -1 : 1
      const row = this.board[y]
      this.board[y] = dir === 1 ? [row[COLS - 1], ...row.slice(0, COLS - 1)] : [...row.slice(1), row[0]]
    }
    this.quakeAt = this.clock
    this.banner = 'Tectonic disagreement'
    this.bannerAt = this.clock
    this.emit('quake')
  }

  /** Lock onto a column with an incoming missile warning. */
  triggerMissile(col?: number, kindOverride?: MissileType) {
    const rawKind = kindOverride ?? this.chaos.missileType
    const nonRandom = MISSILES.filter((m) => m.id !== 'random')
    const kind: Exclude<MissileType, 'random'> =
      rawKind === 'random' ? nonRandom[Math.floor(this.rand() * nonRandom.length)].id : rawKind
    const occupiedCols: number[] = []
    for (let x = 0; x < COLS; x++) {
      if (this.board.some((r, y) => y >= HIDDEN && r[x] !== null)) occupiedCols.push(x)
    }
    const x =
      col !== undefined
        ? Math.max(0, Math.min(COLS - 1, col))
        : occupiedCols.length
          ? occupiedCols[Math.floor(this.rand() * occupiedCols.length)]
          : Math.floor(this.rand() * COLS)
    let y = ROWS - 1
    for (let r = HIDDEN; r < ROWS; r++) {
      if (this.board[r][x] !== null) {
        y = r
        break
      }
    }
    const total = kind === 'icbm' ? 3800 : kind === 'tactical' ? 1400 : MISSILE_WARN_MS
    this.missile = { x, y, left: total, total, kind }
    this.emit('missileWarn')
  }

  private detonateMissile() {
    const m = this.missile
    this.missile = null
    if (!m) return
    let y = ROWS - 1
    for (let r = HIDDEN; r < ROWS; r++) {
      if (this.board[r][m.x] !== null) {
        y = r
        break
      }
    }
    const clearCell = (cx: number, cy: number) => {
      if (cx >= 0 && cx < COLS && cy >= HIDDEN && cy < ROWS && this.board[cy][cx] !== null) {
        this.board[cy][cx] = null
        return 1
      }
      return 0
    }
    const blastBox = (cx: number, cy: number, rx: number, ry: number) => {
      let c = 0
      for (let dy = -ry; dy <= ry; dy++) for (let dx = -rx; dx <= rx; dx++) c += clearCell(cx + dx, cy + dy)
      return c
    }

    let cleared = 0
    let dud = false
    const points: Cell[] = [[m.x, y]]

    if (m.kind === 'tactical') {
      cleared += clearCell(m.x, y)
    } else if (m.kind === 'bunker') {
      for (let r = y; r < Math.min(ROWS, y + 6); r++) {
        cleared += clearCell(m.x, r)
        points.push([m.x, r])
      }
    } else if (m.kind === 'orbital') {
      for (let r = HIDDEN; r < ROWS; r++) {
        cleared += clearCell(m.x, r)
        if (r % 3 === 0) points.push([m.x, r])
      }
    } else if (m.kind === 'carpet') {
      points.length = 0
      for (let cx = 1; cx < COLS; cx += 2) {
        cleared += blastBox(cx, y, 0, 1)
        points.push([cx, y])
      }
    } else if (m.kind === 'cluster') {
      cleared += blastBox(m.x, y, 1, 1)
      for (let i = 0; i < 3; i++) {
        const sx = Math.floor(this.rand() * COLS)
        const sy = Math.max(HIDDEN, Math.min(ROWS - 1, y - 2 + Math.floor(this.rand() * 5)))
        cleared += blastBox(sx, sy, 1, 1)
        points.push([sx, sy])
      }
    } else if (m.kind === 'nuke') {
      cleared += blastBox(m.x, y, 2, 2)
    } else if (m.kind === 'icbm') {
      cleared += blastBox(m.x, y, 3, 1)
    } else if (m.kind === 'dud') {
      if (this.rand() < 0.5) {
        dud = true
        const dropY = this.board[y][m.x] === null ? y : Math.max(HIDDEN, y - 1)
        if (this.board[dropY][m.x] === null) this.board[dropY][m.x] = 'G'
      } else {
        cleared += blastBox(m.x, y, 1, 1)
      }
    } else {
      cleared += blastBox(m.x, y, 1, 1)
    }

    this.blast = { points, kind: m.kind, dud, at: this.clock }
    if (!dud) this.quakeAt = this.clock
    const label =
      dud
        ? 'Dud. Left a souvenir.'
        : m.kind === 'nuke'
          ? 'Tactical nuke deployed'
          : m.kind === 'orbital'
            ? 'Orbital laser fired'
            : m.kind === 'icbm'
              ? 'ICBM impact'
              : cleared > 0
                ? 'Direct hit'
                : 'Airspace cleared'
    this.banner = label
    this.bannerAt = this.clock
    this.emit('missile', cleared)
  }

  private clearLines(tspin: 'full' | 'mini' | null = null) {
    const rows: number[] = []
    this.board.forEach((r, y) => r.every(Boolean) && rows.push(y))
    const n = rows.length
    if (!n) {
      this.combo = -1
      if (tspin) {
        const pts = (tspin === 'full' ? 400 : 100) * this.level
        this.score += pts
        this.banner = tspin === 'full' ? 'T-Spin' : 'Mini T-Spin'
        this.bannerAt = this.clock
        this.emit('tspin', 0)
      }
      return
    }
    this.board = [...Array.from({ length: n }, () => Array<CellKind | null>(COLS).fill(null)), ...this.board.filter((_, y) => !rows.includes(y))]
    const allClear = this.board.every((r) => r.every((c) => c === null))
    const hard = n === 4 || (tspin !== null && n > 0)
    const tspinPts = tspin === 'full' ? [400, 800, 1200, 1600][n] : tspin === 'mini' ? [100, 200, 400, 400][n] : 0
    let pts = (tspin ? tspinPts : LINE_POINTS[n]) * this.level
    const bonus = hard && this.b2b
    if (bonus) pts = Math.floor(pts * 1.5)
    this.b2b = hard
    this.combo++
    if (this.combo > 0) pts += 50 * this.combo * this.level
    if (allClear) pts += 1000 * this.level
    this.score += pts
    this.lines += n
    const baseName = tspin ? `${tspin === 'mini' ? 'Mini ' : ''}T-Spin ${CLEAR_NAMES[n]}` : CLEAR_NAMES[n]
    this.banner =
      baseName +
      (bonus ? ' · back-to-back' : '') +
      (this.combo > 0 ? ` · ${this.combo + 1} combo` : '') +
      (allClear ? ' · All Clear!' : '')
    this.bannerAt = this.clock
    this.flash = { rows, at: this.clock }
    this.emit(tspin ? 'tspin' : hard ? 'tetris' : 'clear', n)
    const lvl = this.fixedLevel ? this.level : Math.min(MAX_LEVEL, this.startLevel + Math.floor(this.lines / 10))
    if (lvl > this.level) {
      this.level = lvl
      this.emit('level', lvl)
    }
  }
}
