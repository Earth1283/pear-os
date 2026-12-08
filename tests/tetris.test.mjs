import test from 'node:test'
import assert from 'node:assert/strict'
import { COLS, GARBAGE_MS, ROWS, Tetris, CURSED_KINDS } from '../src/lib/tetris.ts'

test('180 degree rotation flips piece orientation', () => {
  const g = new Tetris(1)
  g.start(1)
  g.cur = { kind: 'T', rot: 0, x: 3, y: 5 }
  assert.equal(g.rotate180(), true)
  assert.equal(g.cur.rot, 2)
})

test('T-Spin Double is detected and awarded bonus points', () => {
  const events = []
  const g = new Tetris(1, (e, n) => events.push([e, n]))
  g.start(1)
  // Build a classic T-spin slot at rows 20..21 with overhang at (5, 19)
  for (let x = 0; x < COLS; x++) {
    if (x < 3 || x > 5) g.board[20][x] = 'G'
    if (x !== 4) g.board[21][x] = 'G'
  }
  g.board[20][3] = null
  g.board[20][4] = null
  g.board[20][5] = null
  g.board[19][5] = 'G'
  // Place T at (3, 19) rotated 0, then rotate clockwise -> rot 1? Wait: rot 2 fills row 20 (3..5) and (4,21)!
  // Let's put T at rot 1 at (3, 19) and rotate clockwise to rot 2:
  // rot 2 of T has cells (0,1),(1,1),(2,1),(1,2) -> at x=3, y=19 that's (3,20),(4,20),(5,20),(4,21).
  g.cur = { kind: 'T', rot: 1, x: 3, y: 19 }
  assert.equal(g.rotate(1), true)
  assert.equal(g.cur.rot, 2)
  assert.equal(g.hardDrop(), true)
  assert.ok(events.some(([e, n]) => e === 'tspin' && n === 2))
  assert.match(g.banner, /T-Spin Double/)
  assert.ok(g.score >= 1200)
})

test('All Clear awards 1000 * level bonus', () => {
  const g = new Tetris(2)
  g.start(2)
  for (let x = 0; x < COLS - 4; x++) g.board[ROWS - 1][x] = 'G'
  // Place horizontal I piece at x=6, y=ROWS-2 (since I rot=0 has cells at y=1)
  g.cur = { kind: 'I', rot: 0, x: 6, y: ROWS - 2 }
  assert.equal(g.hardDrop(), true)
  assert.match(g.banner, /All Clear!/)
  assert.ok(g.score >= 200 + 2000)
})

test('piece pools deal expected pieces', () => {
  const g = new Tetris(1)
  g.setPool('i')
  g.start(1)
  assert.equal(g.cur.kind, 'I')
  assert.ok(g.next.every((k) => k === 'I'))

  g.setPool('cursed')
  g.start(1)
  const seen = new Set([g.cur.kind, ...g.next])
  for (let i = 0; i < 20; i++) {
    g.hardDrop()
    if (g.cur) seen.add(g.cur.kind)
  }
  assert.ok(CURSED_KINDS.some((k) => seen.has(k)))
})

test('rising garbage pushes a row with one hole and earthquake shifts rows', () => {
  const events = []
  const g = new Tetris(1, (e) => events.push(e), () => 0.25)
  g.chaos = { earthquake: true, garbage: true }
  g.start(1)
  g.update(GARBAGE_MS + 10)
  assert.ok(events.includes('garbage'))
  const bottom = g.board[ROWS - 1]
  assert.equal(bottom.filter((c) => c === 'G').length, COLS - 1)
  assert.equal(bottom.filter((c) => c === null).length, 1)

  for (let i = 0; i < 5; i++) g.hardDrop()
  assert.ok(events.includes('quake'))
})

test('missile strikes support multiple ordnance types', () => {
  const events = []
  const g = new Tetris(1, (e, n) => events.push([e, n]), () => 0.1)
  g.start(1)
  // Fill bottom 3 rows in column 5 and neighbors
  for (let y = ROWS - 3; y < ROWS; y++) {
    for (let x = 3; x <= 7; x++) g.board[y][x] = 'G'
  }
  // Tactical nuke (5x5)
  g.triggerMissile(5, 'nuke')
  assert.ok(g.missile)
  g.update(g.missile.left + 10)
  assert.ok(events.some(([e, n]) => e === 'missile' && n === 15))

  // Orbital laser (full column)
  for (let y = 5; y < ROWS; y++) g.board[y][2] = 'G'
  g.triggerMissile(2, 'orbital')
  g.update(g.missile.left + 10)
  for (let y = 5; y < ROWS; y++) assert.equal(g.board[y][2], null)

  // Budget surplus dud (rand() = 0.1 < 0.5 -> dud leaves 'G')
  g.triggerMissile(4, 'dud')
  g.update(g.missile.left + 10)
  assert.equal(g.board[ROWS - 1][4], 'G')
  assert.equal(g.blast?.dud, true)
})
