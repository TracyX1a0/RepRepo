/**
 * src/polyfills.js
 *
 * Sets up Node-compat globals that isomorphic-git and its CJS dependencies
 * (sha.js → safe-buffer → buffer) need in the browser.
 *
 * This module must be the very first import in main.jsx so that Buffer is
 * available on globalThis before any isomorphic-git code executes.
 */
import { Buffer } from 'buffer'

if (typeof globalThis.Buffer === 'undefined') {
  globalThis.Buffer = Buffer
}
