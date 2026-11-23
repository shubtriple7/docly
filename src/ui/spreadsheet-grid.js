/**
 * Docly Spreadsheet Grid
 * Interactive Excel-compatible grid component with formula evaluation (=SUM, =AVERAGE).
 */

export class SpreadsheetGrid {
  constructor(container, rows = 35, cols = 15) {
    this.container = container;
    this.rows = rows;
    this.cols = cols;
    this.data = {}; // e.g. "A1" -> { value, raw }
    this.selectedCell = 'A1';
  }

  init() {
    if (!this.container) return;
    this.render();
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
  }

  bindEvents() {
    const formulaInput = this.container.querySelector('#sheet-formula-input');
    const activeLabel = this.container.querySelector('#sheet-active-cell');

    this.container.querySelectorAll('.sheet-cell').forEach((cell) => {
      cell.addEventListener('focus', () => {
        this.selectedCell = cell.dataset.coord;
        if (activeLabel) activeLabel.textContent = this.selectedCell;
        const raw =
          (this.data[this.selectedCell] && this.data[this.selectedCell].raw) || cell.textContent;
        if (formulaInput) formulaInput.value = raw;
      });

      cell.addEventListener('blur', () => {
        this.setCellValue(cell.dataset.coord, cell.textContent);
      });

      cell.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          cell.blur();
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
      cell.textContent = computed;
    }
    return computed;
  }

  evaluateFormula(expr) {
    const upper = String(expr).slice(1).toUpperCase().trim();
    if (upper.startsWith('SUM(') && upper.endsWith(')')) {
      const range = upper.slice(4, -1);
      const values = this.getRangeValues(range);
      return values.reduce((acc, v) => acc + (parseFloat(v) || 0), 0);
    }
    if (upper.startsWith('AVERAGE(') && upper.endsWith(')')) {
      const range = upper.slice(8, -1);
      const values = this.getRangeValues(range);
      if (values.length === 0) return 0;
      const sum = values.reduce((acc, v) => acc + (parseFloat(v) || 0), 0);
      return Math.round((sum / values.length) * 100) / 100;
    }
    try {
      // Basic math parser
      const sanitized = upper.replace(/[^0-9+\-*/().]/g, '');
      return Function(`"use strict"; return (${sanitized})`)();
    } catch {
      return '#VALUE!';
    }
  }

  getRangeValues(rangeStr) {
    const parts = rangeStr.split(':');
    if (parts.length !== 2) return [];

    const start = parts[0].trim();
    const end = parts[1].trim();
    const startCol = start.charCodeAt(0) - 65;
    const startRow = parseInt(start.slice(1), 10);
    const endCol = end.charCodeAt(0) - 65;
    const endRow = parseInt(end.slice(1), 10);

    const values = [];
    for (let c = Math.min(startCol, endCol); c <= Math.max(startCol, endCol); c++) {
      for (let r = Math.min(startRow, endRow); r <= Math.max(startRow, endRow); r++) {
        const coord = `${String.fromCharCode(65 + c)}${r}`;
        const val = this.data[coord] ? this.data[coord].value : null;
        if (val !== null && val !== undefined && val !== '') {
          values.push(val);
        }
      }
    }
    return values;
  }
}
