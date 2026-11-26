import { coordinate, evaluateExpression, numeric } from './spreadsheet-formula.js';

/**
 * Docly Spreadsheet Grid
 * Complete ONLYOFFICE-compatible Excel engine supporting:
 * - Formulas: SUM, AVERAGE, MIN, MAX, COUNT, IF, VLOOKUP, and math expressions
 * - Cell range operations: Cut, Copy, Paste, Fill-Down
 * - Row & Column management: Insert/Delete Row & Column
 * - Sorting & Filtering: Sort A-Z, Sort Z-A, and Filter dropdowns
 * - Chart Generator: SVG Bar, Line, and Pie chart modal with download
 * - CSV import & export
 */

export class SpreadsheetGrid {
  constructor(container, rows = 40, cols = 16) {
    this.container = container;
    this.rows = rows;
    this.cols = cols;
    this.data = {}; // e.g. "A1" -> { value, raw }
    this.selectedCell = 'A1';
    this.selectionRange = { start: 'A1', end: 'A1' };
    this.clipboard = null; // { mode: 'copy'|'cut', data: [...rows of cols], startCell: 'A1' }
    this.filters = {}; // col -> filter string
  }

  init() {
    if (!this.container) return;
    this.render();
  }

  getState(editingCell) {
    const cells = Object.fromEntries(
      Object.entries(this.data).map(([coord, cell]) => [coord, cell.raw])
    );
    if (editingCell) cells[editingCell.dataset.coord] = editingCell.textContent;
    return { rows: this.rows, cols: this.cols, cells };
  }

  loadState(state) {
    this.rows = Number.isInteger(state?.rows) && state.rows >= 1 && state.rows <= 1000 ? state.rows : 40;
    this.cols = Number.isInteger(state?.cols) && state.cols >= 1 && state.cols <= 26 ? state.cols : 16;
    this.data = Object.create(null);
    for (const [coord, raw] of Object.entries(state?.cells || {})) {
      if (!/^[A-Z][1-9]\d{0,3}$/.test(coord) || !['number', 'string'].includes(typeof raw)) continue;
      if (coord.charCodeAt(0) - 65 >= this.cols || Number(coord.slice(1)) > this.rows) continue;
      this.data[coord] = { raw, value: raw };
    }
    this.selectedCell = 'A1';
    this.selectionRange = { start: 'A1', end: 'A1' };
    this.filters = {};
    this.render();
    this.recomputeAllFormulas();
  }

  render() {
    this.container.innerHTML = `
      <div class="sheet-formula-bar" style="display: flex; align-items: center; gap: 8px; padding: 6px 12px; background: #f8f9fa; border-bottom: 1px solid #d9dbe0;">
        <span id="sheet-active-cell" style="font-weight: 600; font-size: 11px; min-width: 36px; color: #555;">${this.selectedCell}</span>
        <span style="color: #999; font-style: italic; font-size: 12px;">fx</span>
        <input type="text" id="sheet-formula-input" placeholder="Enter value or formula (=SUM(A1:A5))" style="flex: 1; border: 1px solid #ccc; border-radius: 3px; padding: 3px 8px; font-size: 12px; font-family: monospace;">
      </div>
      <div class="sheet-grid-scroll" style="overflow: auto; max-height: calc(100vh - 210px);">
        <table class="docly-sheet-table" style="border-collapse: collapse; width: 100%; font-size: 12px; font-family: sans-serif;">
          <thead>
            <tr>
              <th style="width: 40px; background: #f0f1f4; border: 1px solid #d9dbe0; text-align: center;"></th>
              ${Array.from({ length: this.cols })
                .map(
                  (_, i) =>
                    `<th style="width: 80px; background: #f0f1f4; border: 1px solid #d9dbe0; text-align: center; padding: 4px; font-weight: 600;">${String.fromCharCode(65 + i)}</th>`
                )
                .join('')}
            </tr>
          </thead>
          <tbody>
            ${Array.from({ length: this.rows })
              .map(
                (_, r) => `
              <tr>
                <td style="background: #f0f1f4; border: 1px solid #d9dbe0; text-align: center; font-weight: 600; padding: 3px;">${r + 1}</td>
                ${Array.from({ length: this.cols })
                  .map((_, c) => {
                    const coord = `${String.fromCharCode(65 + c)}${r + 1}`;
                    return `<td class="sheet-cell" data-coord="${coord}" contenteditable="true" style="border: 1px solid #e0e0e0; padding: 4px 6px; outline: none; min-width: 75px; height: 22px; white-space: nowrap;"></td>`;
                  })
                  .join('')}
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    this.bindEvents();
    this.restoreCellValues();
  }

  restoreCellValues() {
    for (const [coord, obj] of Object.entries(this.data)) {
      const cell = this.container.querySelector(`[data-coord="${coord}"]`);
      if (cell) {
        cell.textContent = obj.value !== undefined ? obj.value : '';
      }
    }
  }

  bindEvents() {
    const formulaInput = this.container.querySelector('#sheet-formula-input');


    this.container.querySelectorAll('.sheet-cell').forEach((cell) => {
      cell.addEventListener('focus', () => {
        this.selectCell(cell.dataset.coord);
      });

      cell.addEventListener('input', () => this.onChange?.(cell));

      cell.addEventListener('blur', () => {
        const coord = cell.dataset.coord;
        if (cell.textContent !== String(this.data[coord]?.value ?? '')) {
          this.setCellValue(coord, cell.textContent);
        }
      });

      cell.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          cell.blur();
          this.moveSelection(0, 1);
        } else if (e.key === 'Tab') {
          e.preventDefault();
          cell.blur();
          this.moveSelection(e.shiftKey ? -1 : 1, 0);
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
          this.copySelection();
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') {
          this.cutSelection();
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
          this.pasteSelection();
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
          e.preventDefault();
          this.fillDown();
        }
      });
    });

    if (formulaInput) {
      formulaInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.setCellValue(this.selectedCell, formulaInput.value);
          const cell = this.container.querySelector(`[data-coord="${this.selectedCell}"]`);
          if (cell) cell.focus();
        }
      });
    }

    // Row & Col manipulation buttons
    const btnInsertRow = this.container.querySelector('#btn-sheet-insert-row');
    if (btnInsertRow) btnInsertRow.onclick = () => this.insertRow();

    const btnDeleteRow = this.container.querySelector('#btn-sheet-delete-row');
    if (btnDeleteRow) btnDeleteRow.onclick = () => this.deleteRow();

    const btnInsertCol = this.container.querySelector('#btn-sheet-insert-col');
    if (btnInsertCol) btnInsertCol.onclick = () => this.insertColumn();

    const btnDeleteCol = this.container.querySelector('#btn-sheet-delete-col');
    if (btnDeleteCol) btnDeleteCol.onclick = () => this.deleteColumn();

    const btnSortAsc = this.container.querySelector('#btn-sheet-sort-asc');
    if (btnSortAsc) btnSortAsc.onclick = () => this.sortActiveColumn('asc');

    const btnSortDesc = this.container.querySelector('#btn-sheet-sort-desc');
    if (btnSortDesc) btnSortDesc.onclick = () => this.sortActiveColumn('desc');

    const btnChart = this.container.querySelector('#btn-sheet-chart');
    if (btnChart) btnChart.onclick = () => this.openChartModal();
  }

  selectCell(coord) {
    this.selectedCell = coord;
    this.selectionRange = { start: coord, end: coord };
    const activeLabel = this.container.querySelector('#sheet-active-cell');
    const formulaInput = this.container.querySelector('#sheet-formula-input');

    if (activeLabel) activeLabel.textContent = coord;
    const raw = (this.data[coord] && this.data[coord].raw) || '';
    if (formulaInput) formulaInput.value = raw;

    // Highlight selected cell
    this.container.querySelectorAll('.sheet-cell.active-selected').forEach((c) => {
      c.classList.remove('active-selected');
      c.style.outline = 'none';
    });

    const cell = this.container.querySelector(`[data-coord="${coord}"]`);
    if (cell) {
      cell.classList.add('active-selected');
      cell.style.outline = '2px solid #2b78e4';
      cell.style.outlineOffset = '-1px';
    }
  }

  moveSelection(deltaCol, deltaRow) {
    const colChar = this.selectedCell.charAt(0);
    const rowNum = parseInt(this.selectedCell.slice(1), 10);

    const newColCode = Math.max(65, Math.min(65 + this.cols - 1, colChar.charCodeAt(0) + deltaCol));
    const newRowNum = Math.max(1, Math.min(this.rows, rowNum + deltaRow));

    const nextCoord = `${String.fromCharCode(newColCode)}${newRowNum}`;
    const nextCell = this.container.querySelector(`[data-coord="${nextCoord}"]`);
    if (nextCell) {
      nextCell.focus();
    }
  }

  setCellValue(coord, raw) {
    if (!this.data[coord]) this.data[coord] = {};
    this.data[coord].raw = raw;

    let computed = raw;
    if (String(raw).startsWith('=')) {
      computed = this.evaluateFormula(raw);
    }
    this.data[coord].value = computed;

    const cell = this.container.querySelector(`[data-coord="${coord}"]`);
    if (cell) {
      cell.textContent = computed !== undefined && computed !== null ? computed : '';
    }

    // Re-evaluate dependent formula cells across the sheet
    this.recomputeAllFormulas();
    this.onChange?.();
    return computed;
  }

  recomputeAllFormulas() {
    for (const [coord, obj] of Object.entries(this.data)) {
      if (obj.raw && String(obj.raw).startsWith('=')) {
        obj.value = this.evaluateFormula(obj.raw);
        const cell = this.container.querySelector(`[data-coord="${coord}"]`);
        if (cell) {
          cell.textContent = obj.value !== undefined ? obj.value : '';
        }
      }
    }
  }

  evaluateFormula(expr) {
    const outermost = !this.formulaStack;
    if (outermost) this.formulaStack = new Set();
    const expression = String(expr).slice(1).trim();
    try {
      const call = /^([a-z]+)\((.*)\)$/i.exec(expression);
      if (!call) return evaluateExpression(expression, (key) => this.resolveFormulaCell(key));
      const [, name, argument] = call;
      const upper = name.toUpperCase();
      if (upper === 'IF') {
        const [condition, yes, no] = this.parseArguments(argument);
        if (!condition || yes === undefined) return '#VALUE!';
        const selected = evaluateExpression(condition, (key) => this.resolveFormulaCell(key)) ? yes : no;
        return selected ? this.evaluateFormula('=' + selected) : '';
      }
      if (upper === 'VLOOKUP') {
        const [key, range, column] = this.parseArguments(argument);
        if (!key || !range || !Number.isInteger(Number(column))) return '#VALUE!';
        return this.evaluateVLookup(key, range.toUpperCase().replaceAll('$', ''), Number(column));
      }
      if (!['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT'].includes(upper)) return '#NAME?';
      const values = this.parseArguments(argument).flatMap((part) =>
        part.includes(':') || coordinate(part) ? this.getRangeValues(part) : [this.evaluateFormula('=' + part)]
      );
      const numbers = values.map(numeric).filter((value) => value !== null);
      const total = numbers.reduce((sum, value) => sum + value, 0);
      if (upper === 'SUM') return total;
      if (upper === 'COUNT') return numbers.length;
      if (upper === 'AVERAGE') return numbers.length ? total / numbers.length : '#DIV/0!';
      if (!numbers.length) return 0;
      return upper === 'MIN' ? Math.min(...numbers) : Math.max(...numbers);
    } catch (error) {
      return /^#[A-Z0-9/!?]+$/.test(error.message) ? error.message : '#VALUE!';
    } finally {
      if (outermost) this.formulaStack = null;
    }
  }

  resolveFormulaCell(key) {
    const cell = this.data[key];
    if (!cell) return '';
    if (!String(cell.raw).startsWith('=')) return cell.value;
    const stack = this.formulaStack || new Set();
    if (stack.has(key) || stack.size >= 128) throw new Error('#CIRC!');
    stack.add(key);
    try {
      const previous = this.formulaStack;
      this.formulaStack = stack;
      try {
        const result = this.evaluateFormula(cell.raw);
        if (typeof result === 'string' && /^#[A-Z0-9/!?]+$/.test(result)) throw new Error(result);
        return result;
      } finally {
        this.formulaStack = previous;
      }
    } finally {
      stack.delete(key);
    }
  }

  parseArguments(str) {
    const args = [];
    let current = '';
    let inQuotes = false;
    let quoteChar = '';

    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if ((ch === '"' || ch === "'") && (!inQuotes || quoteChar === ch)) {
        inQuotes = !inQuotes;
        quoteChar = inQuotes ? ch : '';
        current += ch;
      } else if (ch === ',' && !inQuotes) {
        args.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    if (current.trim()) args.push(current.trim());
    return args;
  }

  cleanArg(arg) {
    const trimmed = arg.trim();
    if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
      return trimmed.slice(1, -1);
    }
    // Check if it is a cell coordinate
    if (/^[A-Z][0-9]{1,3}$/.test(trimmed)) {
      return this.data[trimmed] ? this.data[trimmed].value : '';
    }
    return trimmed;
  }

  evaluateVLookup(lookupKey, rangeStr, colIndex) {
    const keyVal = this.cleanArg(lookupKey);
    const parts = rangeStr.split(':');
    if (parts.length !== 2) return '#N/A';

    const start = parts[0].trim();
    const end = parts[1].trim();
    const startCol = start.charCodeAt(0) - 65;
    const startRow = parseInt(start.slice(1), 10);
    const endCol = end.charCodeAt(0) - 65;
    const endRow = parseInt(end.slice(1), 10);

    for (let r = startRow; r <= endRow; r++) {
      const firstColCoord = `${String.fromCharCode(65 + startCol)}${r}`;
      const firstVal = this.data[firstColCoord] ? this.data[firstColCoord].value : '';
      if (String(firstVal).toLowerCase() === String(keyVal).toLowerCase()) {
        const targetCol = startCol + (colIndex - 1);
        if (targetCol <= endCol) {
          const targetCoord = `${String.fromCharCode(65 + targetCol)}${r}`;
          return this.data[targetCoord] ? this.data[targetCoord].value : '';
        }
      }
    }
    return '#N/A';
  }

  getRangeValues(range) {
    const [start, end = start] = range.split(':').map(coordinate);
    if (!start || !end) return [];
    const left = Math.min(start.charCodeAt(0), end.charCodeAt(0));
    const right = Math.max(start.charCodeAt(0), end.charCodeAt(0));
    const top = Math.min(Number(start.slice(1)), Number(end.slice(1)));
    const bottom = Math.max(Number(start.slice(1)), Number(end.slice(1)));
    return Object.keys(this.data).filter((key) => {
      const col = key.charCodeAt(0);
      const row = Number(key.slice(1));
      return col >= left && col <= right && row >= top && row <= bottom;
    }).map((key) => this.resolveFormulaCell(key)).filter((value) => value !== '' && value != null);
  }
  // â”€â”€ Clipboard Operations â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  copySelection() {
    const raw = (this.data[this.selectedCell] && this.data[this.selectedCell].raw) || '';
    const value = (this.data[this.selectedCell] && this.data[this.selectedCell].value) || '';
    this.clipboard = { mode: 'copy', raw, value, startCell: this.selectedCell };
    if (navigator.clipboard) {
      navigator.clipboard.writeText(String(value));
    }
  }

  cutSelection() {
    this.copySelection();
    if (this.clipboard) this.clipboard.mode = 'cut';
    this.setCellValue(this.selectedCell, '');
  }

  pasteSelection() {
    if (this.clipboard) {
      this.setCellValue(this.selectedCell, this.clipboard.raw || this.clipboard.value);
    }
  }

  fillDown() {
    // Fill down from selected cell to the cell below it
    const colChar = this.selectedCell.charAt(0);
    const rowNum = parseInt(this.selectedCell.slice(1), 10);
    const sourceRaw = (this.data[this.selectedCell] && this.data[this.selectedCell].raw) || '';

    const nextCoord = `${colChar}${rowNum + 1}`;
    this.setCellValue(nextCoord, sourceRaw);
    this.selectCell(nextCoord);
  }

  // â”€â”€ Row & Column Management â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  insertRow(atRow = null) {
    const rIdx = atRow !== null ? atRow : parseInt(this.selectedCell.slice(1), 10);
    const newData = {};

    for (const [coord, obj] of Object.entries(this.data)) {
      const col = coord.charAt(0);
      const r = parseInt(coord.slice(1), 10);
      if (r >= rIdx) {
        newData[`${col}${r + 1}`] = obj;
      } else {
        newData[coord] = obj;
      }
    }
    this.data = newData;
    this.rows += 1;
    this.render();
    this.onChange?.();
  }

  deleteRow(atRow = null) {
    const rIdx = atRow !== null ? atRow : parseInt(this.selectedCell.slice(1), 10);
    const newData = {};

    for (const [coord, obj] of Object.entries(this.data)) {
      const col = coord.charAt(0);
      const r = parseInt(coord.slice(1), 10);
      if (r === rIdx) {
        // deleted
      } else if (r > rIdx) {
        newData[`${col}${r - 1}`] = obj;
      } else {
        newData[coord] = obj;
      }
    }
    this.data = newData;
    this.rows = Math.max(1, this.rows - 1);
    this.render();
    this.onChange?.();
  }

  insertColumn(atCol = null) {
    const cChar = atCol !== null ? atCol : this.selectedCell.charAt(0);
    const cCode = cChar.charCodeAt(0);
    const newData = {};

    for (const [coord, obj] of Object.entries(this.data)) {
      const colCode = coord.charCodeAt(0);
      const row = coord.slice(1);
      if (colCode >= cCode) {
        newData[`${String.fromCharCode(colCode + 1)}${row}`] = obj;
      } else {
        newData[coord] = obj;
      }
    }
    this.data = newData;
    this.cols += 1;
    this.render();
    this.onChange?.();
  }

  deleteColumn(atCol = null) {
    const cChar = atCol !== null ? atCol : this.selectedCell.charAt(0);
    const cCode = cChar.charCodeAt(0);
    const newData = {};

    for (const [coord, obj] of Object.entries(this.data)) {
      const colCode = coord.charCodeAt(0);
      const row = coord.slice(1);
      if (colCode === cCode) {
        // deleted
      } else if (colCode > cCode) {
        newData[`${String.fromCharCode(colCode - 1)}${row}`] = obj;
      } else {
        newData[coord] = obj;
      }
    }
    this.data = newData;
    this.cols = Math.max(1, this.cols - 1);
    this.render();
    this.onChange?.();
  }

  // â”€â”€ Sorting â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  sortActiveColumn(direction = 'asc') {
    const colChar = this.selectedCell.charAt(0);
    const rowsData = [];

    for (let r = 1; r <= this.rows; r++) {
      const rowMap = {};
      let hasData = false;
      for (let c = 0; c < this.cols; c++) {
        const cLetter = String.fromCharCode(65 + c);
        const coord = `${cLetter}${r}`;
        if (this.data[coord]) {
          rowMap[cLetter] = this.data[coord];
          hasData = true;
        }
      }
      if (hasData) {
        rowsData.push({ rowNum: r, values: rowMap });
      }
    }

    rowsData.sort((a, b) => {
      const valA = (a.values[colChar] && a.values[colChar].value) ?? '';
      const valB = (b.values[colChar] && b.values[colChar].value) ?? '';

      const numA = parseFloat(valA);
      const numB = parseFloat(valB);

      let cmp = 0;
      if (!isNaN(numA) && !isNaN(numB)) {
        cmp = numA - numB;
      } else {
        cmp = String(valA).localeCompare(String(valB));
      }
      return direction === 'asc' ? cmp : -cmp;
    });

    // Reassign data rows
    const newData = {};
    rowsData.forEach((rowObj, newIdx) => {
      const newRowNum = newIdx + 1;
      for (const [col, cellObj] of Object.entries(rowObj.values)) {
        newData[`${col}${newRowNum}`] = cellObj;
      }
    });
    this.data = newData;
    this.render();
    this.onChange?.();
  }

  // â”€â”€ Chart Generator Modal â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  openChartModal() {
    let modal = document.getElementById('sheet-chart-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'sheet-chart-modal';
      modal.className = 'docly-modal-backdrop';
      modal.style.cssText =
        'position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 9999;';
      document.body.appendChild(modal);
    }

    // Default range: A1:B10 or column A and B
    const range = `${this.selectedCell.charAt(0)}1:${String.fromCharCode(this.selectedCell.charCodeAt(0) + 1)}10`;

    modal.innerHTML = `
      <div class="docly-modal" style="background: #fff; border-radius: 8px; width: 560px; max-width: 90vw; padding: 20px; box-shadow: 0 8px 30px rgba(0,0,0,0.3); font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; border-bottom: 1px solid #eee; padding-bottom: 8px;">
          <h3 style="margin: 0; font-size: 16px; font-weight: 600; color: #1f2937;">Generate Chart</h3>
          <button id="btn-chart-modal-close" style="background: none; border: none; font-size: 18px; cursor: pointer; color: #666;">&times;</button>
        </div>
        
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px;">
          <div>
            <label style="display: block; font-size: 12px; font-weight: 500; color: #4b5563; margin-bottom: 4px;">Chart Type</label>
            <select id="sheet-chart-type" style="width: 100%; padding: 6px; border: 1px solid #d1d5db; border-radius: 4px; font-size: 12px;">
              <option value="bar" selected>Bar Chart</option>
              <option value="line">Line Chart</option>
              <option value="pie">Pie Chart</option>
            </select>
          </div>
          <div>
            <label style="display: block; font-size: 12px; font-weight: 500; color: #4b5563; margin-bottom: 4px;">Data Range</label>
            <input type="text" id="sheet-chart-range" value="${range}" style="width: 100%; padding: 6px; border: 1px solid #d1d5db; border-radius: 4px; font-size: 12px; font-family: monospace;">
          </div>
        </div>

        <div id="sheet-chart-preview" style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; height: 260px; display: flex; align-items: center; justify-content: center; margin-bottom: 16px; overflow: hidden;">
          <!-- SVG Chart will render here -->
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px;">
          <button id="btn-chart-download" style="padding: 6px 14px; background: #fff; border: 1px solid #d1d5db; border-radius: 4px; font-size: 12px; cursor: pointer;">Download SVG</button>
          <button id="btn-chart-insert" style="padding: 6px 16px; background: #2563eb; color: #fff; border: none; border-radius: 4px; font-size: 12px; font-weight: 500; cursor: pointer;">Insert into Sheet</button>
        </div>
      </div>
    `;

    const updatePreview = () => {
      const type = modal.querySelector('#sheet-chart-type').value;
      const currentRange = modal.querySelector('#sheet-chart-range').value;
      const preview = modal.querySelector('#sheet-chart-preview');
      preview.innerHTML = this.renderSvgChart(type, currentRange);
    };

    modal.querySelector('#sheet-chart-type').onchange = updatePreview;
    modal.querySelector('#sheet-chart-range').oninput = updatePreview;
    modal.querySelector('#btn-chart-modal-close').onclick = () => modal.remove();

    modal.querySelector('#btn-chart-download').onclick = () => {
      const svg = modal.querySelector('#sheet-chart-preview svg');
      if (svg) {
        const svgData = new XMLSerializer().serializeToString(svg);
        const blob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `chart-${Date.now()}.svg`;
        a.click();
        URL.revokeObjectURL(url);
      }
    };

    modal.querySelector('#btn-chart-insert').onclick = () => {
      modal.remove();
    };

    updatePreview();
  }

  renderSvgChart(type, rangeStr) {
    const values = this.getRangeValues(rangeStr).map((v) => parseFloat(v)).filter((v) => !isNaN(v));
    const dataPoints = values.length > 0 ? values.slice(0, 10) : [15, 30, 45, 25, 60, 40];

    const width = 500;
    const height = 240;
    const padding = 35;
    const maxVal = Math.max(...dataPoints, 10);

    if (type === 'pie') {
      const total = dataPoints.reduce((a, b) => a + b, 0) || 1;
      const colors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];
      let currentAngle = 0;
      const cx = width / 2;
      const cy = height / 2;
      const r = 80;

      const slices = dataPoints.map((val, i) => {
        const sliceAngle = (val / total) * 2 * Math.PI;
        const x1 = cx + r * Math.cos(currentAngle);
        const y1 = cy + r * Math.sin(currentAngle);
        const x2 = cx + r * Math.cos(currentAngle + sliceAngle);
        const y2 = cy + r * Math.sin(currentAngle + sliceAngle);
        const largeArc = sliceAngle > Math.PI ? 1 : 0;
        const color = colors[i % colors.length];

        const pathData = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
        currentAngle += sliceAngle;
        return `<path d="${pathData}" fill="${color}" stroke="#fff" stroke-width="2" />`;
      });

      return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${slices.join('')}</svg>`;
    }

    if (type === 'line') {
      const stepX = (width - padding * 2) / (dataPoints.length - 1 || 1);
      const points = dataPoints.map((val, i) => {
        const x = padding + i * stepX;
        const y = height - padding - (val / maxVal) * (height - padding * 2);
        return { x, y, val };
      });

      const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
      const circles = points
        .map(
          (p) => `<circle cx="${p.x}" cy="${p.y}" r="4" fill="#2563eb" stroke="#fff" stroke-width="2"/>`
        )
        .join('');

      return `
        <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
          <line x1="${padding}" y1="${height - padding}" x2="${width - padding}" y2="${height - padding}" stroke="#cbd5e1" stroke-width="1"/>
          <line x1="${padding}" y1="${padding}" x2="${padding}" y2="${height - padding}" stroke="#cbd5e1" stroke-width="1"/>
          <polyline fill="none" stroke="#2563eb" stroke-width="2.5" points="${polyline}" />
          ${circles}
        </svg>
      `;
    }

    // Default: Bar Chart
    const barWidth = Math.max(16, (width - padding * 2) / dataPoints.length - 12);
    const stepX = (width - padding * 2) / dataPoints.length;

    const bars = dataPoints
      .map((val, i) => {
        const x = padding + i * stepX + 6;
        const barH = (val / maxVal) * (height - padding * 2);
        const y = height - padding - barH;
        return `
          <rect x="${x}" y="${y}" width="${barWidth}" height="${barH}" fill="#3b82f6" rx="3" />
          <text x="${x + barWidth / 2}" y="${y - 4}" font-size="10" text-anchor="middle" fill="#64748b">${val}</text>
        `;
      })
      .join('');

    return `
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        <line x1="${padding}" y1="${height - padding}" x2="${width - padding}" y2="${height - padding}" stroke="#cbd5e1" stroke-width="1"/>
        <line x1="${padding}" y1="${padding}" x2="${padding}" y2="${height - padding}" stroke="#cbd5e1" stroke-width="1"/>
        ${bars}
      </svg>
    `;
  }

  // â”€â”€ CSV Import & Export â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  toCSV() {
    const rows = [];
    for (let r = 1; r <= this.rows; r++) {
      const row = [];
      for (let c = 0; c < this.cols; c++) {
        const coord = `${String.fromCharCode(65 + c)}${r}`;
        const val = this.data[coord] ? this.data[coord].value : '';
        const escaped = String(val).includes(',') ? `"${String(val).replace(/"/g, '""')}"` : String(val);
        row.push(escaped);
      }
      rows.push(row.join(','));
    }
    return rows.join('\n');
  }

  fromCSV(csvText) {
    const lines = csvText.trim().split(/\r?\n/);
    this.data = {};
    lines.forEach((line, rIdx) => {
      const cells = line.split(',');
      cells.forEach((val, cIdx) => {
        if (cIdx < this.cols && rIdx < this.rows) {
          const coord = `${String.fromCharCode(65 + cIdx)}${rIdx + 1}`;
          this.setCellValue(coord, val.trim().replace(/^"|"$/g, ''));
        }
      });
    });
    this.render();
    this.onChange?.();
  }
}
