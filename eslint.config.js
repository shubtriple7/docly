module.exports = [
  {
    ignores: ['node_modules/**', 'vendor/**', 'dist/**', 'assets/**']
  },
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        AbortController: 'readonly',
        AbortSignal: 'readonly',
        Node: 'readonly',
        Notification: 'readonly',
        ReadableStream: 'readonly',
        Response: 'readonly',
        XMLSerializer: 'readonly',
        atob: 'readonly',
        confirm: 'readonly',
        crypto: 'readonly',
        localStorage: 'readonly',
        location: 'readonly',
        navigator: 'readonly',
        prompt: 'readonly',
        queueMicrotask: 'readonly',
        window: 'readonly',
        document: 'readonly',
        console: 'readonly',
        process: 'readonly',
        __dirname: 'readonly',
        require: 'readonly',
        module: 'readonly',
        exports: 'readonly',
        pdfjsLib: 'readonly',
        PDFLib: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        fetch: 'readonly',
        Uint8Array: 'readonly',
        ArrayBuffer: 'readonly',
        Blob: 'readonly',
        FileReader: 'readonly',
        TextDecoder: 'readonly',
        TextEncoder: 'readonly',
        URL: 'readonly',
        Image: 'readonly',
        customElements: 'readonly',
        HTMLCanvasElement: 'readonly',
        HTMLElement: 'readonly',
        requestAnimationFrame: 'readonly',
        cancelAnimationFrame: 'readonly',
        IntersectionObserver: 'readonly',
        Event: 'readonly',
        CustomEvent: 'readonly'
      }
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-undef': 'error',
      'semi': ['error', 'always'],
      'no-console': 'off'
    }
  },
  {
    files: ['main.js', 'preload.js', 'server.js', 'src/pdf-editor/pdf-recovery.js', 'tests/**/*.js'],
    languageOptions: { globals: { Buffer: 'readonly' } }
  }
];
