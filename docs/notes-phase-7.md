# Phase 7 — PDF Processing

## ES Modules vs CommonJS (The Node.js Module Clash)
- **CommonJS**: The legacy Node.js module system (`require()` and `module.exports`).
- **ES Modules (ESM)**: The modern JavaScript standard (`import` and `export`), which we are using via `"type": "module"` in our `package.json`.
- **The Problem**: Node v24 has incredibly strict module resolution. When an ES Module environment tries to `import` a 4-year-old CommonJS package like `pdf-parse`, Node often misinterprets the exports, wrapping the executable function inside nested objects (e.g., `module.default.default`) or failing entirely.

## Bypassing the Package Bug
- `pdf-parse` has a known bug in its main `index.js` file when loaded in strict modern Node environments: it exports an object of internal classes (like `PDFParse`, `PasswordException`) instead of the actual parser function.
- **The Fix**: Instead of relying on the package's broken default export, we bypassed it entirely and targeted the internal worker script directly.
- To do this in an ES Module file, we had to construct a custom `require` function:
```javascript
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const extractText = require('pdf-parse/lib/pdf-parse.js'); // Direct bypass!