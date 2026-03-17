import { Chess } from 'https://esm.sh/chess.js@1.3.1';

const boardEl = document.getElementById('board');
const statusEl = document.getElementById('status');
const movesEl = document.getElementById('moves');

const modeEl = document.getElementById('mode');
const humanColorEl = document.getElementById('humanColor');
const depthEl = document.getElementById('depth');
const newGameEl = document.getElementById('newGame');
const undoEl = document.getElementById('undo');

const promotionModal = document.getElementById('promotionModal');
const promotionButtons = [...document.querySelectorAll('.promotion-btn')];

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS_ASC = ['1', '2', '3', '4', '5', '6', '7', '8'];
const RANKS_DESC = ['8', '7', '6', '5', '4', '3', '2', '1'];

const PIECE_GLYPHS = {
  wp: '♙',
  wn: '♘',
  wb: '♗',
  wr: '♖',
  wq: '♕',
  wk: '♔',
  bp: '♟',
  bn: '♞',
  bb: '♝',
  br: '♜',
  bq: '♛',
  bk: '♚'
};

const PIECE_VALUES = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000
};

const MATE_SCORE = 999999;

let game = new Chess();
let orientation = 'w';
let selectedSquare = null;
let legalTargets = [];
let lastMoveSquares = [];
let pendingPromotion = null;
let botThinking = false;

function currentMode() {
  return modeEl.value;
}

function humanColor() {
  return humanColorEl.value;
}

function botColor() {
  return humanColor() === 'w' ? 'b' : 'w';
}

function searchDepth() {
  return Number(depthEl.value);
}

function isBotMode() {
  return currentMode() === 'bot';
}

function sideName(color) {
  return color === 'w' ? 'White' : 'Black';
}

function clearSelection() {
  selectedSquare = null;
  legalTargets = [];
}

function syncControls() {
  const bot = isBotMode();
  humanColorEl.disabled = !bot;
  depthEl.disabled = !bot;
}

function squareColor(square) {
  const fileIndex = FILES.indexOf(square[0]);
  const rank = Number(square[1]);
  return (fileIndex + rank) % 2 === 0 ? 'light' : 'dark';
}

function centralBonus(fileIndex, rankNumber) {
  const fileDist = Math.abs(3.5 - fileIndex);
  const rankDist = Math.abs(3.5 - (rankNumber - 1));
  return 3.5 - (fileDist + rankDist) / 2;
}

function evaluatePosition(chess) {
  const board = chess.board();
  let score = 0;
  let nonPawnMaterial = 0;
  const kings = [];

  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const piece = board[row][col];
      if (!piece) continue;

      const rank = 8 - row;
      const center = centralBonus(col, rank);
      let value = PIECE_VALUES[piece.type];

      if (piece.type === 'p') {
        value += piece.color === 'w' ? (rank - 2) * 10 : (7 - rank) * 10;
      }

      if (piece.type === 'n' || piece.type === 'b') {
        value += center * 14;
      }

      if (piece.type === 'r') {
        value += center * 4;
      }

      if (piece.type === 'q') {
        value += center * 2;
      }

      if (piece.type === 'k') {
        kings.push({ color: piece.color, col, rank });
      } else if (piece.type !== 'p') {
        nonPawnMaterial += PIECE_VALUES[piece.type];
      }

      score += piece.color === 'w' ? value : -value;
    }
  }

  if (nonPawnMaterial <= 2600) {
    for (const king of kings) {
      const activity = centralBonus(king.col, king.rank) * 18;
      score += king.color === 'w' ? activity : -activity;
    }
  }

  return score;
}

function orderedMoves(chess) {
  return chess.moves({ verbose: true }).sort((a, b) => moveOrderingScore(b) - moveOrderingScore(a));
}

function moveOrderingScore(move) {
  let score = 0;

  if (move.captured) {
    score += 10 * PIECE_VALUES[move.captured] - PIECE_VALUES[move.piece];
  }

  if (move.promotion) {
    score += 800 + PIECE_VALUES[move.promotion];
  }

  if (move.san.includes('+')) score += 50;
  if (move.san.includes('#')) score += 100000;

  return score;
}

function toMoveObject(move) {
  return move.promotion
    ? { from: move.from, to: move.to, promotion: move.promotion }
    : { from: move.from, to: move.to };
}

function minimax(chess, depth, alpha, beta) {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -MATE_SCORE - depth : MATE_SCORE + depth;
  }

  if (
    chess.isStalemate() ||
    chess.isThreefoldRepetition() ||
    chess.isInsufficientMaterial() ||
    chess.isDraw()
  ) {
    return 0;
  }

  if (depth === 0) {
    return evaluatePosition(chess);
  }

  const moves = orderedMoves(chess);

  if (chess.turn() === 'w') {
    let maxEval = -Infinity;

    for (const move of moves) {
      chess.move(toMoveObject(move));
      const evalScore = minimax(chess, depth - 1, alpha, beta);
      chess.undo();

      if (evalScore > maxEval) maxEval = evalScore;
      if (evalScore > alpha) alpha = evalScore;
      if (beta <= alpha) break;
    }

    return maxEval;
  }

  let minEval = Infinity;

  for (const move of moves) {
    chess.move(toMoveObject(move));
    const evalScore = minimax(chess, depth - 1, alpha, beta);
    chess.undo();

    if (evalScore < minEval) minEval = evalScore;
    if (evalScore < beta) beta = evalScore;
    if (beta <= alpha) break;
  }

  return minEval;
}

function findBestMove(chess, depth, color) {
  const moves = orderedMoves(chess);
  if (moves.length === 0) return null;

  let bestScore = color === 'w' ? -Infinity : Infinity;
  let bestMoves = [];

  for (const move of moves) {
    chess.move(toMoveObject(move));
    const score = minimax(chess, depth - 1, -Infinity, Infinity);
    chess.undo();

    if (color === 'w') {
      if (score > bestScore) {
        bestScore = score;
        bestMoves = [move];
      } else if (score === bestScore) {
        bestMoves.push(move);
      }
    } else {
      if (score < bestScore) {
        bestScore = score;
        bestMoves = [move];
      } else if (score === bestScore) {
        bestMoves.push(move);
      }
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

function getDisplaySquares() {
  const files = orientation === 'w' ? FILES : [...FILES].reverse();
  const ranks = orientation === 'w' ? RANKS_DESC : RANKS_ASC;
  const squares = [];

  for (const rank of ranks) {
    for (const file of files) {
      squares.push(file + rank);
    }
  }

  return squares;
}

function getKingSquareInCheck() {
  if (!game.inCheck()) return null;
  const checkedColor = game.turn();
  const board = game.board();

  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const piece = board[row][col];
      if (piece && piece.type === 'k' && piece.color === checkedColor) {
        return FILES[col] + (8 - row);
      }
    }
  }

  return null;
}

function renderBoard() {
  boardEl.innerHTML = '';
  const displaySquares = getDisplaySquares();
  const checkedKingSquare = getKingSquareInCheck();

  displaySquares.forEach((square, index) => {
    const row = Math.floor(index / 8);
    const col = index % 8;
    const piece = game.get(square);
    const isSelected = selectedSquare === square;
    const isLastMove = lastMoveSquares.includes(square);
    const isInCheck = checkedKingSquare === square;

    const targetMoves = legalTargets.filter(move => move.to === square);
    const isLegalTarget = targetMoves.length > 0;
    const isCapture = targetMoves.some(move => move.captured || move.san.includes('x'));

    const squareEl = document.createElement('button');
    squareEl.type = 'button';
    squareEl.className = `square ${squareColor(square)}`;

    if (isSelected) squareEl.classList.add('selected');
    if (isLastMove) squareEl.classList.add('last-move');
    if (isInCheck) squareEl.classList.add('in-check');
    if (isLegalTarget) {
      squareEl.classList.add(isCapture ? 'legal-capture' : 'legal-target');
    }

    squareEl.dataset.square = square;
    squareEl.addEventListener('click', () => onSquareClick(square));

    if (piece) {
      const pieceEl = document.createElement('span');
      pieceEl.className = 'piece';
      pieceEl.textContent = PIECE_GLYPHS[piece.color + piece.type];
      squareEl.appendChild(pieceEl);
    }

    if (col === 0) {
      const rankEl = document.createElement('span');
      rankEl.className = 'coord rank';
      rankEl.textContent = square[1];
      squareEl.appendChild(rankEl);
    }

    if (row === 7) {
      const fileEl = document.createElement('span');
      fileEl.className = 'coord file';
      fileEl.textContent = square[0];
      squareEl.appendChild(fileEl);
    }

    boardEl.appendChild(squareEl);
  });
}

function renderMoves() {
  const history = game.history();
  if (history.length === 0) {
    movesEl.innerHTML = '<div class="muted">No moves yet.</div>';
    return;
  }

  const rows = [];
  for (let i = 0; i < history.length; i += 2) {
    rows.push(`
      <div class="move-row">
        <span>${Math.floor(i / 2) + 1}.</span>
        <span>${history[i] ?? ''}</span>
        <span>${history[i + 1] ?? ''}</span>
      </div>
    `);
  }

  movesEl.innerHTML = rows.join('');
  movesEl.scrollTop = movesEl.scrollHeight;
}

function renderStatus() {
  if (botThinking) {
    statusEl.textContent = `Bot (${sideName(botColor())}) is thinking...`;
    return;
  }

  if (game.isCheckmate()) {
    const winner = game.turn() === 'w' ? 'Black' : 'White';
    statusEl.textContent = `Checkmate. ${winner} wins.`;
    return;
  }

  if (game.isStalemate()) {
    statusEl.textContent = 'Draw by stalemate.';
    return;
  }

  if (game.isThreefoldRepetition()) {
    statusEl.textContent = 'Draw by threefold repetition.';
    return;
  }

  if (game.isInsufficientMaterial()) {
    statusEl.textContent = 'Draw by insufficient material.';
    return;
  }

  if (game.isDraw()) {
    statusEl.textContent = 'Draw.';
    return;
  }

  let text = `${sideName(game.turn())} to move`;

  if (isBotMode()) {
    text += game.turn() === humanColor() ? ' (you)' : ' (bot)';
  }

  if (game.inCheck()) {
    text += ' — check';
  }

  statusEl.textContent = text;
}

function render() {
  renderBoard();
  renderMoves();
  renderStatus();
}

function syncLastMoveFromHistory() {
  const history = game.history({ verbose: true });
  const last = history.at(-1);
  lastMoveSquares = last ? [last.from, last.to] : [];
}

function isHumanTurn() {
  if (!isBotMode()) return true;
  return game.turn() === humanColor();
}

function selectSquare(square) {
  selectedSquare = square;
  legalTargets = game.moves({ square, verbose: true });
}

function openPromotionModal(from, to) {
  pendingPromotion = { from, to };
  promotionModal.classList.remove('hidden');
  promotionModal.setAttribute('aria-hidden', 'false');
}

function closePromotionModal() {
  pendingPromotion = null;
  promotionModal.classList.add('hidden');
  promotionModal.setAttribute('aria-hidden', 'true');
}

function getMatchingMoves(from, to) {
  return game.moves({ square: from, verbose: true }).filter(move => move.to === to);
}

function applyMove(from, to, promotionPiece = null) {
  const matchingMoves = getMatchingMoves(from, to);
  if (matchingMoves.length === 0) return false;

  const needsPromotion = matchingMoves.some(move => move.promotion);
  if (needsPromotion && !promotionPiece) {
    openPromotionModal(from, to);
    return false;
  }

  const moveData = promotionPiece
    ? { from, to, promotion: promotionPiece }
    : { from, to };

  try {
    const move = game.move(moveData);
    lastMoveSquares = [move.from, move.to];
    clearSelection();
    orientation = game.turn();
    render();
    maybeMakeBotMove();
    return true;
  } catch {
    return false;
  }
}

function onSquareClick(square) {
  if (botThinking || pendingPromotion) return;
  if (!isHumanTurn()) return;

  const piece = game.get(square);

  if (!selectedSquare) {
    if (piece && piece.color === game.turn()) {
      selectSquare(square);
      render();
    }
    return;
  }

  if (square === selectedSquare) {
    clearSelection();
    render();
    return;
  }

  const clickedOwnPiece = piece && piece.color === game.turn();
  const isLegalDestination = legalTargets.some(move => move.to === square);

  if (isLegalDestination) {
    applyMove(selectedSquare, square);
    return;
  }

  if (clickedOwnPiece) {
    selectSquare(square);
    render();
    return;
  }

  clearSelection();
  render();
}

function maybeMakeBotMove() {
  if (!isBotMode()) return;
  if (game.isGameOver()) return;
  if (game.turn() !== botColor()) return;

  botThinking = true;
  render();

  window.setTimeout(() => {
    const bestMove = findBestMove(game, searchDepth(), botColor());
    botThinking = false;

    if (!bestMove) {
      render();
      return;
    }

    const move = game.move(toMoveObject(bestMove));
    lastMoveSquares = [move.from, move.to];
    orientation = game.turn();
    render();
  }, 160);
}

function startNewGame() {
  game = new Chess();
  orientation = game.turn();
  clearSelection();
  lastMoveSquares = [];
  closePromotionModal();
  botThinking = false;
  syncControls();
  render();
  maybeMakeBotMove();
}

function undoMove() {
  if (botThinking || pendingPromotion) return;

  if (isBotMode()) {
    if (game.history().length === 0) return;

    game.undo();

    if (game.history().length > 0 && game.turn() !== humanColor()) {
      game.undo();
    }
  } else {
    if (game.history().length === 0) return;
    game.undo();
  }

  clearSelection();
  syncLastMoveFromHistory();
  orientation = game.turn();
  render();
  maybeMakeBotMove();
}

promotionButtons.forEach(button => {
  button.addEventListener('click', () => {
    if (!pendingPromotion) return;
    const { from, to } = pendingPromotion;
    const piece = button.dataset.piece;
    closePromotionModal();
    applyMove(from, to, piece);
  });
});

newGameEl.addEventListener('click', startNewGame);
undoEl.addEventListener('click', undoMove);

modeEl.addEventListener('change', startNewGame);
humanColorEl.addEventListener('change', startNewGame);

depthEl.addEventListener('change', () => {
  syncControls();
  render();
});

startNewGame();
