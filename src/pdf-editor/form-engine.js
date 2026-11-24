/**
 * Docly AcroForm Engine
 * Detects PDF interactive form fields (Text, Checkbox, Radio, Dropdown),
 * renders editable HTML controls matching field coordinates,
 * provides "Highlight Fields" visual guide,
 * and flattens filled values on PDF export via pdf-lib.
 */

export class FormEngine {
  constructor(store, eventBus, toasts) {
    this.store = store;
    this.eventBus = eventBus;
    this.toasts = toasts;
    this.fieldsHighlighted = true;
    this.formFields = new Map(); // pageNum -> Array of field definitions
  }

  clear() {
    this.formFields.clear();
  }

  /**
   * Scan PDF for AcroForm fields using PDF.js page annotations or pdf-lib
   */
  async scanPageAnnotations(page, pageNum, viewport) {
    if (this.formFields.has(pageNum)) {
      return this.formFields.get(pageNum);
    }
    try {
      const annotations = await page.getAnnotations();
      if (!annotations || annotations.length === 0) {
        this.formFields.set(pageNum, []);
        return [];
      }

      const fields = [];
      annotations.forEach((annot) => {
        // Look for Widget annotations (AcroForm fields)
        if (annot.subtype === 'Widget' || annot.fieldType) {
          const [x1, y1, x2, y2] = annot.rect;
          const rect = [...viewport.convertToViewportPoint(x1, y1), ...viewport.convertToViewportPoint(x2, y2)];
          const minX = Math.min(rect[0], rect[2]);
          const minY = Math.min(rect[1], rect[3]);
          const width = Math.abs(rect[2] - rect[0]);
          const height = Math.abs(rect[3] - rect[1]);

          fields.push({
            id: annot.id || `field_${pageNum}_${fields.length}`,
            name: annot.fieldName || annot.id || `Field_${fields.length}`,
            fieldType: annot.fieldType, // 'Tx' (Text), 'Btn' (Checkbox/Radio), 'Ch' (Choice/Dropdown)
            fieldValue: annot.fieldValue || annot.buttonValue || '',
            checkBox: annot.checkBox || false,
            radioButton: annot.radioButton || false,
            readOnly: annot.readOnly || false,
            options: annot.options || [],
            left: minX,
            top: minY,
            width,
            height,
            pdfRect: annot.rect,
            pageNum
          });
        }
      });

      this.formFields.set(pageNum, fields);
      return fields;
    } catch (err) {
      console.warn(`Failed reading annotations for page ${pageNum}:`, err);
      return [];
    }
  }

  /**
   * Render interactive HTML form controls on page overlay
   */
  renderFormFieldsOnPage(pageWrap, fields, _pageNum) {
    if (!pageWrap || !fields || fields.length === 0) return;

    let formLayer = pageWrap.querySelector('.page-form-layer');
    if (!formLayer) {
      formLayer = document.createElement('div');
      formLayer.className = `page-form-layer ${this.fieldsHighlighted ? 'fields-highlighted' : ''}`;
      formLayer.style.position = 'absolute';
      formLayer.style.inset = '0';
      formLayer.style.pointerEvents = 'none';
      formLayer.style.zIndex = '20';
      pageWrap.appendChild(formLayer);
    }
    formLayer.innerHTML = '';

    const activeDoc = this.store.getState().documents.find((d) => d.id === this.store.getState().activeDocId);
    if (!activeDoc.formData) activeDoc.formData = {};

    fields.forEach((field) => {
      const wrap = document.createElement('div');
      wrap.className = `docly-form-widget ${this.fieldsHighlighted ? 'highlighted' : ''}`;
      wrap.style.position = 'absolute';
      wrap.style.left = `${field.left}px`;
      wrap.style.top = `${field.top}px`;
      wrap.style.width = `${Math.max(field.width, 18)}px`;
      wrap.style.height = `${Math.max(field.height, 18)}px`;
      wrap.style.pointerEvents = 'auto';
      wrap.dataset.fieldName = field.name;

      const savedVal = activeDoc.formData[field.name] !== undefined ? activeDoc.formData[field.name] : field.fieldValue;

      // 1. Text Field
      if (field.fieldType === 'Tx' || !field.fieldType) {
        if (field.height > 40) {
          // Multiline Textarea
          const textarea = document.createElement('textarea');
          textarea.className = 'form-input-text form-multiline';
          textarea.value = savedVal || '';
          textarea.placeholder = field.name;
          textarea.disabled = field.readOnly;
          textarea.addEventListener('input', (e) => {
            activeDoc.formData[field.name] = e.target.value;
            this.eventBus.emit('form:changed', { name: field.name, value: e.target.value });
          });
          wrap.appendChild(textarea);
        } else {
          // Single-line text input
          const input = document.createElement('input');
          input.type = 'text';
          input.className = 'form-input-text';
          input.value = savedVal || '';
          input.placeholder = field.name;
          input.disabled = field.readOnly;
          input.addEventListener('input', (e) => {
            activeDoc.formData[field.name] = e.target.value;
            this.eventBus.emit('form:changed', { name: field.name, value: e.target.value });
          });
          wrap.appendChild(input);
        }
      }
      // 2. Checkbox
      else if (field.checkBox || (field.fieldType === 'Btn' && !field.radioButton)) {
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'form-input-checkbox';
        checkbox.checked = Boolean(savedVal);
        checkbox.disabled = field.readOnly;
        checkbox.addEventListener('change', (e) => {
          activeDoc.formData[field.name] = e.target.checked;
          this.eventBus.emit('form:changed', { name: field.name, value: e.target.checked });
        });
        wrap.appendChild(checkbox);
      }
      // 3. Radio Button
      else if (field.radioButton) {
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = field.name;
        radio.className = 'form-input-radio';
        radio.checked = Boolean(savedVal);
        radio.disabled = field.readOnly;
        radio.addEventListener('change', (e) => {
          activeDoc.formData[field.name] = e.target.checked;
          this.eventBus.emit('form:changed', { name: field.name, value: e.target.checked });
        });
        wrap.appendChild(radio);
      }
      // 4. Dropdown Choice
      else if (field.fieldType === 'Ch' || (field.options && field.options.length > 0)) {
        const select = document.createElement('select');
        select.className = 'form-input-select';
        select.disabled = field.readOnly;

        field.options.forEach((opt) => {
          const optVal = typeof opt === 'object' ? (opt.exportValue || opt.displayValue) : opt;
          const optLabel = typeof opt === 'object' ? opt.displayValue : opt;
          const optionEl = document.createElement('option');
          optionEl.value = optVal;
          optionEl.textContent = optLabel;
          if (optVal === savedVal) optionEl.selected = true;
          select.appendChild(optionEl);
        });

        select.addEventListener('change', (e) => {
          activeDoc.formData[field.name] = e.target.value;
          this.eventBus.emit('form:changed', { name: field.name, value: e.target.value });
        });
        wrap.appendChild(select);
      }

      formLayer.appendChild(wrap);
    });
  }

  /**
   * Toggle visual field highlighting across all rendered pages
   */
  toggleFieldHighlight(forceState = null) {
    this.fieldsHighlighted = forceState !== null ? forceState : !this.fieldsHighlighted;
    document.querySelectorAll('.page-form-layer').forEach((layer) => {
      layer.classList.toggle('fields-highlighted', this.fieldsHighlighted);
    });
    document.querySelectorAll('.docly-form-widget').forEach((widget) => {
      widget.classList.toggle('highlighted', this.fieldsHighlighted);
    });

    const btn = document.getElementById('btn-pdf-highlight-fields');
    if (btn) btn.classList.toggle('active', this.fieldsHighlighted);

    if (this.toasts) {
      this.toasts.show(
        this.fieldsHighlighted ? 'Form field highlights enabled' : 'Form field highlights hidden',
        'info',
        1000
      );
    }
  }

  /**
   * Flatten user filled values into the pdf-lib PDFDocument
   */
  async applyAndFlattenForm(pdfDoc, formData) {
    if (!pdfDoc || !formData) return;
    try {
      const form = pdfDoc.getForm();
      if (!form) return;

      const fields = form.getFields();
      if (!fields || fields.length === 0) return;

      fields.forEach((field) => {
        const name = field.getName();
        if (formData[name] === undefined) return;

        const val = formData[name];
        const constructorName = field.constructor ? field.constructor.name : '';

        try {
          if (constructorName.includes('PDFTextField') || typeof field.setText === 'function') {
            field.setText(String(val || ''));
          } else if (constructorName.includes('PDFCheckBox') || typeof field.check === 'function') {
            if (val) field.check();
            else field.uncheck();
          } else if (constructorName.includes('PDFDropdown') || typeof field.select === 'function') {
            field.select(String(val));
          } else if (constructorName.includes('PDFRadioGroup') || typeof field.select === 'function') {
            if (val) field.select(String(val));
          }
        } catch (fieldErr) {
          console.warn(`Could not set value for field "${name}":`, fieldErr);
        }
      });

      // Flatten the entire form to permanently bake into document appearance streams
      form.flatten();
      console.log('PDF Form successfully flattened on export.');
    } catch (err) {
      console.warn('Form flattening warning (document might have no AcroForm):', err);
    }
  }
}
