(() => {
  const MAX_LEFTOVER_PASSES = 6;
  const KEYBOARD_ROWS = [
    ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
    ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
    ['Z', 'X', 'C', 'V', 'B', 'N', 'M', 'BACK'],
  ];

  const gridEl = document.getElementById('grid');
  const keyboardEl = document.getElementById('keyboard');
  const acrossListEl = document.getElementById('across-list');
  const downListEl = document.getElementById('down-list');
  const messageEl = document.getElementById('message');
  const unitNameEl = document.getElementById('unit-name');
  const checkBtn = document.getElementById('check-btn');
  const revealBtn = document.getElementById('reveal-btn');
  const newPuzzleBtn = document.getElementById('new-puzzle-btn');
  const statsLineEl = document.getElementById('stats-line');

  const params = new URLSearchParams(window.location.search);
  const unitId = params.get('unit') || 'unit1';

  let entries = [];
  let layout = null; // { width, height, grid, words }
  let values = [];
  let solved = new Set();
  let selected = null; // { r, c, dir }
  let gameOver = false;

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function key(r, c) {
    return `${r},${c}`;
  }

  // Places `word` at (row, col) going across or down, and reports how many
  // cells intersect an already-placed word. Returns -1 if the placement
  // would conflict with existing letters or run directly alongside another
  // word (which would spell an unintended extra word).
  function canPlaceWord(cellMap, word, row, col, dir) {
    const dr = dir === 'down' ? 1 : 0;
    const dc = dir === 'across' ? 1 : 0;

    if (cellMap.has(key(row - dr, col - dc))) return -1;
    if (cellMap.has(key(row + dr * word.length, col + dc * word.length))) return -1;

    let intersections = 0;
    for (let i = 0; i < word.length; i++) {
      const r = row + dr * i;
      const c = col + dc * i;
      const existing = cellMap.get(key(r, c));
      if (existing !== undefined) {
        if (existing !== word[i]) return -1;
        intersections++;
      } else {
        // A perpendicular neighbour with a letter would mean this new word
        // runs flush against another one without actually crossing it.
        if (cellMap.has(key(r + dc, c + dr)) || cellMap.has(key(r - dc, c - dr))) return -1;
      }
    }
    return intersections;
  }

  function placeWord(cellMap, word, row, col, dir) {
    const dr = dir === 'down' ? 1 : 0;
    const dc = dir === 'across' ? 1 : 0;
    for (let i = 0; i < word.length; i++) {
      cellMap.set(key(row + dr * i, col + dc * i), word[i]);
    }
  }

  function findBestPlacement(cellMap, placed, word) {
    let best = null;
    for (const p of placed) {
      const pdr = p.dir === 'down' ? 1 : 0;
      const pdc = p.dir === 'across' ? 1 : 0;
      const newDir = p.dir === 'across' ? 'down' : 'across';
      const ndr = newDir === 'down' ? 1 : 0;
      const ndc = newDir === 'across' ? 1 : 0;

      for (let i = 0; i < p.word.length; i++) {
        const pr = p.row + pdr * i;
        const pc = p.col + pdc * i;
        for (let j = 0; j < word.length; j++) {
          if (word[j] !== p.word[i]) continue;
          const row = pr - ndr * j;
          const col = pc - ndc * j;
          const score = canPlaceWord(cellMap, word, row, col, newDir);
          if (score > 0 && (!best || score > best.score)) {
            best = { row, col, dir: newDir, score };
          }
        }
      }
    }
    return best;
  }

  function generateLayout(rawEntries) {
    const sorted = shuffle(rawEntries).sort((a, b) => b.word.length - a.word.length);
    const cellMap = new Map();
    const placed = [];

    placeWord(cellMap, sorted[0].word, 0, 0, 'across');
    placed.push({ ...sorted[0], row: 0, col: 0, dir: 'across' });

    let remaining = sorted.slice(1);
    for (let pass = 0; pass < MAX_LEFTOVER_PASSES && remaining.length; pass++) {
      const stillRemaining = [];
      for (const entry of remaining) {
        const placement = findBestPlacement(cellMap, placed, entry.word);
        if (placement) {
          placeWord(cellMap, entry.word, placement.row, placement.col, placement.dir);
          placed.push({ ...entry, row: placement.row, col: placement.col, dir: placement.dir });
        } else {
          stillRemaining.push(entry);
        }
      }
      remaining = stillRemaining;
    }

    // Rare fallback for words that share no letters with anything else --
    // drop them in below the main grid so the unit is still fully playable.
    if (remaining.length) {
      let dropRow = Math.max(...placed.map((p) => p.row)) + 2;
      let minCol = Math.min(...placed.map((p) => p.col));
      for (const entry of remaining) {
        placeWord(cellMap, entry.word, dropRow, minCol, 'across');
        placed.push({ ...entry, row: dropRow, col: minCol, dir: 'across' });
        dropRow += 2;
      }
    }

    let minR = Infinity, maxR = -Infinity, minC = Infinity, maxC = -Infinity;
    for (const k of cellMap.keys()) {
      const [r, c] = k.split(',').map(Number);
      minR = Math.min(minR, r); maxR = Math.max(maxR, r);
      minC = Math.min(minC, c); maxC = Math.max(maxC, c);
    }

    for (const p of placed) {
      p.row -= minR;
      p.col -= minC;
    }

    const height = maxR - minR + 1;
    const width = maxC - minC + 1;
    const grid = Array.from({ length: height }, () => Array(width).fill(null));

    for (const p of placed) {
      const dr = p.dir === 'down' ? 1 : 0;
      const dc = p.dir === 'across' ? 1 : 0;
      for (let i = 0; i < p.word.length; i++) {
        const r = p.row + dr * i;
        const c = p.col + dc * i;
        if (!grid[r][c]) grid[r][c] = { letter: p.word[i], number: null, across: null, down: null };
      }
    }

    placed.sort((a, b) => (a.row - b.row) || (a.col - b.col));
    let num = 1;
    const numberAt = new Map();
    for (let r = 0; r < height; r++) {
      for (let c = 0; c < width; c++) {
        if (!grid[r][c]) continue;
        const startsAcross = (c === 0 || !grid[r][c - 1]) && c + 1 < width && grid[r][c + 1];
        const startsDown = (r === 0 || !grid[r - 1][c]) && r + 1 < height && grid[r + 1][c];
        if (startsAcross || startsDown) numberAt.set(key(r, c), num++);
      }
    }
    for (const [k, n] of numberAt) {
      const [r, c] = k.split(',').map(Number);
      grid[r][c].number = n;
    }

    placed.forEach((p, idx) => {
      p.index = idx;
      p.number = numberAt.get(key(p.row, p.col));
      const dr = p.dir === 'down' ? 1 : 0;
      const dc = p.dir === 'across' ? 1 : 0;
      p.cells = [];
      for (let i = 0; i < p.word.length; i++) {
        const r = p.row + dr * i;
        const c = p.col + dc * i;
        p.cells.push({ r, c });
        if (p.dir === 'across') grid[r][c].across = idx;
        else grid[r][c].down = idx;
      }
    });

    return { width, height, grid, words: placed };
  }

  function showMessage(text, ms) {
    messageEl.textContent = text;
    if (ms) {
      setTimeout(() => {
        if (messageEl.textContent === text) messageEl.textContent = '';
      }, ms);
    }
  }

  function updateStatsDisplay() {
    if (statsLineEl) statsLineEl.textContent = Stats.summaryText('crossword');
  }

  function activeWordIndex(cellData, dir) {
    return dir === 'across' ? cellData.across : cellData.down;
  }

  function renderGrid() {
    gridEl.style.gridTemplateColumns = `repeat(${layout.width}, 1fr)`;
    gridEl.innerHTML = '';
    for (let r = 0; r < layout.height; r++) {
      for (let c = 0; c < layout.width; c++) {
        const cellData = layout.grid[r][c];
        const cell = document.createElement('div');
        cell.dataset.r = String(r);
        cell.dataset.c = String(c);
        if (!cellData) {
          cell.className = 'cell blocked';
          gridEl.appendChild(cell);
          continue;
        }
        cell.className = 'cell';
        if (cellData.number) {
          const numEl = document.createElement('span');
          numEl.className = 'cell-number';
          numEl.textContent = cellData.number;
          cell.appendChild(numEl);
        }
        const letterEl = document.createElement('span');
        letterEl.className = 'cell-letter';
        letterEl.textContent = values[r][c];
        cell.appendChild(letterEl);
        cell.addEventListener('click', () => handleCellClick(r, c));
        gridEl.appendChild(cell);
      }
    }
    renderHighlights();
  }

  function renderClueLists() {
    acrossListEl.innerHTML = '';
    downListEl.innerHTML = '';
    const across = layout.words.filter((w) => w.dir === 'across').sort((a, b) => a.number - b.number);
    const down = layout.words.filter((w) => w.dir === 'down').sort((a, b) => a.number - b.number);

    for (const [listEl, list] of [[acrossListEl, across], [downListEl, down]]) {
      for (const w of list) {
        const li = document.createElement('li');
        li.dataset.index = String(w.index);
        li.textContent = `${w.number}. ${w.clue} (${w.word.length})`;
        li.addEventListener('click', () => {
          selectCell(w.cells[0].r, w.cells[0].c, w.dir);
        });
        listEl.appendChild(li);
      }
    }
  }

  function renderHighlights() {
    gridEl.querySelectorAll('.cell.selected').forEach((el) => el.classList.remove('selected'));
    gridEl.querySelectorAll('.cell.active-word').forEach((el) => el.classList.remove('active-word'));
    acrossListEl.querySelectorAll('li.active-clue').forEach((el) => el.classList.remove('active-clue'));
    downListEl.querySelectorAll('li.active-clue').forEach((el) => el.classList.remove('active-clue'));

    if (!selected) return;
    const cellData = layout.grid[selected.r][selected.c];
    const wordIdx = activeWordIndex(cellData, selected.dir);
    if (wordIdx !== null && wordIdx !== undefined) {
      const word = layout.words[wordIdx];
      for (const { r, c } of word.cells) {
        const el = gridEl.querySelector(`[data-r="${r}"][data-c="${c}"]`);
        if (el) el.classList.add('active-word');
      }
      const li = (word.dir === 'across' ? acrossListEl : downListEl)
        .querySelector(`[data-index="${wordIdx}"]`);
      if (li) li.classList.add('active-clue');
    }
    const selEl = gridEl.querySelector(`[data-r="${selected.r}"][data-c="${selected.c}"]`);
    if (selEl) selEl.classList.add('selected');
  }

  function selectCell(r, c, dir) {
    const cellData = layout.grid[r][c];
    if (!cellData) return;
    if (dir === 'across' && cellData.across === null) dir = 'down';
    if (dir === 'down' && cellData.down === null) dir = 'across';
    selected = { r, c, dir };
    renderHighlights();
  }

  function handleCellClick(r, c) {
    if (gameOver) return;
    const cellData = layout.grid[r][c];
    if (!cellData) return;
    let dir = 'across';
    if (selected && selected.r === r && selected.c === c) {
      dir = selected.dir === 'across' ? 'down' : 'across';
    } else if (selected) {
      dir = selected.dir;
    }
    selectCell(r, c, dir);
  }

  function moveSelection(dr, dc, axisDir) {
    if (!selected) return;
    const nr = selected.r + dr;
    const nc = selected.c + dc;
    if (nr < 0 || nr >= layout.height || nc < 0 || nc >= layout.width) return;
    if (!layout.grid[nr][nc]) return;
    selectCell(nr, nc, axisDir);
  }

  function checkWordAt(index, { flashWrong }) {
    const word = layout.words[index];
    if (solved.has(index)) return;
    const filled = word.cells.every(({ r, c }) => values[r][c]);
    if (!filled) return;
    const typed = word.cells.map(({ r, c }) => values[r][c]).join('');
    if (typed === word.word) {
      solved.add(index);
      for (const { r, c } of word.cells) {
        const el = gridEl.querySelector(`[data-r="${r}"][data-c="${c}"]`);
        if (el) el.classList.add('correct');
      }
      const li = (word.dir === 'across' ? acrossListEl : downListEl)
        .querySelector(`[data-index="${index}"]`);
      if (li) li.classList.add('solved');
      checkForWin();
    } else if (flashWrong) {
      for (const { r, c } of word.cells) {
        const el = gridEl.querySelector(`[data-r="${r}"][data-c="${c}"]`);
        if (el) {
          el.classList.add('wrong');
          setTimeout(() => el.classList.remove('wrong'), 600);
        }
      }
    }
  }

  function checkForWin() {
    if (solved.size === layout.words.length) {
      gameOver = true;
      showMessage('You solved the whole crossword! Well done!');
      Stats.record('crossword', true);
      updateStatsDisplay();
    }
  }

  function handleCheck() {
    if (gameOver) return;
    for (let i = 0; i < layout.words.length; i++) {
      checkWordAt(i, { flashWrong: true });
    }
  }

  function handleReveal() {
    if (gameOver) return;
    for (const word of layout.words) {
      for (const { r, c } of word.cells) {
        values[r][c] = layout.grid[r][c].letter;
      }
    }
    renderGrid();
    for (let i = 0; i < layout.words.length; i++) {
      solved.add(i);
      const word = layout.words[i];
      for (const { r, c } of word.cells) {
        const el = gridEl.querySelector(`[data-r="${r}"][data-c="${c}"]`);
        if (el) el.classList.add('correct');
      }
      const li = (word.dir === 'across' ? acrossListEl : downListEl)
        .querySelector(`[data-index="${i}"]`);
      if (li) li.classList.add('solved');
    }
    gameOver = true;
    showMessage('Here\'s the completed crossword.');
    Stats.record('crossword', false);
    updateStatsDisplay();
  }

  function handleKey(k) {
    if (gameOver || !selected) return;
    const { r, c } = selected;
    const cellData = layout.grid[r][c];
    const wordIdx = activeWordIndex(cellData, selected.dir);
    const word = wordIdx !== null && wordIdx !== undefined ? layout.words[wordIdx] : null;

    if (k === 'BACK') {
      if (values[r][c]) {
        values[r][c] = '';
        renderCellLetter(r, c);
      } else if (word) {
        const idx = word.cells.findIndex((cell) => cell.r === r && cell.c === c);
        if (idx > 0) {
          const prev = word.cells[idx - 1];
          values[prev.r][prev.c] = '';
          renderCellLetter(prev.r, prev.c);
          selectCell(prev.r, prev.c, selected.dir);
        }
      }
      return;
    }

    if (/^[A-Z]$/.test(k)) {
      values[r][c] = k;
      renderCellLetter(r, c);
      if (cellData.across !== null) checkWordAt(cellData.across, { flashWrong: false });
      if (cellData.down !== null) checkWordAt(cellData.down, { flashWrong: false });
      if (word) {
        const idx = word.cells.findIndex((cell) => cell.r === r && cell.c === c);
        if (idx >= 0 && idx + 1 < word.cells.length) {
          const next = word.cells[idx + 1];
          selectCell(next.r, next.c, selected.dir);
        }
      }
    }
  }

  function renderCellLetter(r, c) {
    const el = gridEl.querySelector(`[data-r="${r}"][data-c="${c}"] .cell-letter`);
    if (el) el.textContent = values[r][c];
  }

  function buildKeyboard() {
    keyboardEl.innerHTML = '';
    for (const rowKeys of KEYBOARD_ROWS) {
      const row = document.createElement('div');
      row.className = 'kb-row';
      for (const k of rowKeys) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'key';
        if (k === 'BACK') {
          btn.classList.add('wide');
          btn.textContent = 'Del';
        } else {
          btn.textContent = k;
        }
        btn.addEventListener('click', () => handleKey(k));
        row.appendChild(btn);
      }
      keyboardEl.appendChild(row);
    }
  }

  document.addEventListener('keydown', (e) => {
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
    if (gameOver) return;
    if (/^[a-zA-Z]$/.test(e.key)) {
      handleKey(e.key.toUpperCase());
      e.preventDefault();
    } else if (e.key === 'Backspace') {
      handleKey('BACK');
      e.preventDefault();
    } else if (e.key === 'ArrowLeft') {
      moveSelection(0, -1, 'across');
      e.preventDefault();
    } else if (e.key === 'ArrowRight') {
      moveSelection(0, 1, 'across');
      e.preventDefault();
    } else if (e.key === 'ArrowUp') {
      moveSelection(-1, 0, 'down');
      e.preventDefault();
    } else if (e.key === 'ArrowDown') {
      moveSelection(1, 0, 'down');
      e.preventDefault();
    }
  });

  function startPuzzle() {
    layout = generateLayout(entries);
    values = Array.from({ length: layout.height }, () => Array(layout.width).fill(''));
    solved = new Set();
    selected = null;
    gameOver = false;
    messageEl.textContent = '';
    renderGrid();
    renderClueLists();
    const first = layout.words.slice().sort((a, b) => a.number - b.number)[0];
    if (first) selectCell(first.cells[0].r, first.cells[0].c, first.dir);
  }

  checkBtn.addEventListener('click', handleCheck);
  revealBtn.addEventListener('click', handleReveal);
  newPuzzleBtn.addEventListener('click', startPuzzle);

  fetch(`units/${unitId}.json`)
    .then((res) => {
      if (!res.ok) throw new Error('Unit not found');
      return res.json();
    })
    .then((data) => {
      entries = data.entries.map((e) => ({ word: e.word.toUpperCase(), clue: e.clue }));
      unitNameEl.textContent = data.unitName || unitId;
      buildKeyboard();
      startPuzzle();
      updateStatsDisplay();
    })
    .catch(() => {
      unitNameEl.textContent = '';
      messageEl.textContent = "Couldn't load this unit. Ask your teacher to check the link.";
    });
})();
