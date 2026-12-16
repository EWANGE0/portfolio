/*
 * Jungle Game (斗兽棋) rules, ported from the original Java Swing version
 * (assets/jungle-game-legacy). Pure functions only: no DOM, no network.
 *
 * Board: 7 columns (x 0–6) × 9 rows (y 0–8). Blue starts at the top.
 * Who moves first is a coin toss (newGame picks at random unless told).
 *
 * Kept from the Java version:
 *  - Ranks: Elephant 7 > Lion 6 > Tiger 5 > Leopard 4 > Wolf 3 > Dog 2 > Cat 1 > Mouse 0.
 *  - Equal ranks can capture each other. The mouse can capture the elephant;
 *    the elephant cannot capture the mouse.
 *  - Only the mouse may enter the river.
 *  - Lion and tiger leap across the river vertically; lion and leopard leap
 *    horizontally. A mouse in the river does NOT block a leap ("I'll stick with that").
 *
 * Added from the "Upgrades I might make" list in Jpieces.java:
 *  - Turns (players alternate; the first player is chosen at random).
 *  - Traps: an animal standing on any trap can be captured by any enemy.
 *  - Winning: reach the other side's den, capture every enemy piece, or leave
 *    the opponent with no legal move.
 *  - (Standard rule) An animal may not enter its own den.
 */
(function (global) {
  'use strict';

  const COLS = 7, ROWS = 9;
  const ANIMALS = [
    { rank: 0, name: 'Mouse',    emoji: '🐭' },
    { rank: 1, name: 'Cat',      emoji: '🐱' },
    { rank: 2, name: 'Dog',      emoji: '🐶' },
    { rank: 3, name: 'Wolf',     emoji: '🐺' },
    { rank: 4, name: 'Leopard',  emoji: '🐆' },
    { rank: 5, name: 'Tiger',    emoji: '🐯' },
    { rank: 6, name: 'Lion',     emoji: '🦁' },
    { rank: 7, name: 'Elephant', emoji: '🐘' },
  ];
  const MOUSE = 0, LEOPARD = 4, TIGER = 5, LION = 6, ELEPHANT = 7;

  const DEN = { blue: [3, 0], red: [3, 8] };
  const TRAPS = [[2, 0], [4, 0], [3, 1], [2, 8], [4, 8], [3, 7]];

  // Starting squares from JChessBoard.java (light pieces = blue, dark = red).
  const START = {
    blue: { 0: [0, 2], 1: [5, 1], 2: [1, 1], 3: [4, 2], 4: [2, 2], 5: [6, 0], 6: [0, 0], 7: [6, 2] },
    red:  { 0: [6, 6], 1: [1, 7], 2: [5, 7], 3: [2, 6], 4: [4, 6], 5: [0, 8], 6: [6, 8], 7: [0, 6] },
  };

  const other = (side) => (side === 'blue' ? 'red' : 'blue');
  const inBounds = (x, y) => x >= 0 && x < COLS && y >= 0 && y < ROWS;
  const isRiver = (x, y) => (x === 1 || x === 2 || x === 4 || x === 5) && y >= 3 && y <= 5;
  const isTrap = (x, y) => TRAPS.some(([tx, ty]) => tx === x && ty === y);
  const denOf = (x, y) => (x === DEN.blue[0] && y === DEN.blue[1] ? 'blue'
    : x === DEN.red[0] && y === DEN.red[1] ? 'red' : null);

  const randomSide = () => (crypto.getRandomValues(new Uint8Array(1))[0] & 1 ? 'blue' : 'red');

  function newGame(firstTurn = randomSide()) {
    const pieces = [];
    for (const side of ['blue', 'red']) {
      for (const a of ANIMALS) {
        const [x, y] = START[side][a.rank];
        pieces.push({ id: `${side}-${a.rank}`, side, rank: a.rank, x, y });
      }
    }
    return { pieces, turn: firstTurn, firstTurn, winner: null, reason: null, moveNo: 0, last: null, captured: { blue: [], red: [] } };
  }

  const pieceAt = (state, x, y) => state.pieces.find((p) => p.x === x && p.y === y) || null;

  function canCapture(attacker, defender) {
    if (attacker.side === defender.side) return false;
    if (isTrap(defender.x, defender.y)) return true;
    if (attacker.rank === MOUSE) return defender.rank === MOUSE || defender.rank === ELEPHANT;
    if (attacker.rank === ELEPHANT) return defender.rank !== MOUSE;
    return defender.rank <= attacker.rank;
  }

  // Leap landing squares, exactly as listed in the Java code.
  function leaps(p) {
    const out = [];
    const horizontal = p.rank === LEOPARD || p.rank === LION;
    const vertical = p.rank === TIGER || p.rank === LION;
    if (horizontal && p.y >= 3 && p.y <= 5) {
      if (p.x === 0) out.push([3, p.y]);
      if (p.x === 3) out.push([0, p.y], [6, p.y]);
      if (p.x === 6) out.push([3, p.y]);
    }
    if (vertical && (p.x === 1 || p.x === 2 || p.x === 4 || p.x === 5)) {
      if (p.y === 2) out.push([p.x, 6]);
      if (p.y === 6) out.push([p.x, 2]);
    }
    return out;
  }

  function legalMoves(state, piece) {
    const moves = [];
    const candidates = [[piece.x + 1, piece.y], [piece.x - 1, piece.y], [piece.x, piece.y + 1], [piece.x, piece.y - 1], ...leaps(piece)];
    for (const [x, y] of candidates) {
      if (!inBounds(x, y)) continue;
      if (isRiver(x, y) && piece.rank !== MOUSE) continue;
      if (denOf(x, y) === piece.side) continue;
      const target = pieceAt(state, x, y);
      if (target && !canCapture(piece, target)) continue;
      moves.push({ x, y, capture: !!target });
    }
    return moves;
  }

  const hasAnyMove = (state, side) =>
    state.pieces.some((p) => p.side === side && legalMoves(state, p).length > 0);

  // Returns a new state, or null if the move is illegal.
  function applyMove(state, from, to) {
    if (state.winner) return null;
    const piece = pieceAt(state, from[0], from[1]);
    if (!piece || piece.side !== state.turn) return null;
    const move = legalMoves(state, piece).find((m) => m.x === to[0] && m.y === to[1]);
    if (!move) return null;

    const next = JSON.parse(JSON.stringify(state));
    const target = pieceAt(next, to[0], to[1]);
    if (target) {
      next.pieces = next.pieces.filter((p) => p !== target);
      next.captured[piece.side].push(target.rank);
    }
    const moved = pieceAt(next, from[0], from[1]);
    moved.x = to[0]; moved.y = to[1];
    next.moveNo += 1;
    next.last = { from: [...from], to: [...to] };
    next.turn = other(piece.side);

    const enemy = other(piece.side);
    if (denOf(to[0], to[1]) === enemy) { next.winner = piece.side; next.reason = 'den'; }
    else if (!next.pieces.some((p) => p.side === enemy)) { next.winner = piece.side; next.reason = 'wipeout'; }
    else if (!hasAnyMove(next, enemy)) { next.winner = piece.side; next.reason = 'stuck'; }
    return next;
  }

  global.JungleRules = {
    COLS, ROWS, ANIMALS, other, randomSide, isRiver, isTrap, denOf, newGame, pieceAt, legalMoves, applyMove,
  };
})(window);
