"use strict"

/**
 * CommonJS bridge to the vendored `@dnuzi/baileys@0.1.4` subtree.
 *
 * The vendored subtree is pure ESM (it has its own package.json with
 * `"type": "module"`), so it cannot be `require()`d. This module loads it with
 * a dynamic `import()` once and caches the namespace.
 *
 *   const { loadDnuzi } = require("@rafz/baileys/lib/dnuzi")
 *   const dnuzi = await loadDnuzi()
 *   dnuzi.makeWASocket(...)   // dnuzi's own socket, 425 exports
 */

const path = require("path")

const ENTRY = path.join(__dirname, "..", "dnuzi", "src", "index.js")

let namespace = null
let pending = null

/**
 * Load (once) and return the vendored @dnuzi/baileys namespace.
 * @returns {Promise<Record<string, any>>}
 */
function loadDnuzi() {
	if (namespace) return Promise.resolve(namespace)
	if (!pending) {
		pending = import(ENTRY).then(
			(mod) => {
				namespace = mod
				return mod
			},
			(err) => {
				pending = null
				throw err
			}
		)
	}
	return pending
}

/**
 * Synchronous accessor for code that already awaited `loadDnuzi()`.
 * @returns {Record<string, any>}
 */
function dnuzi() {
	if (!namespace) {
		throw new Error(
			"Vendored @dnuzi/baileys is not loaded yet — call `await loadDnuzi()` first."
		)
	}
	return namespace
}

/** True once the vendored module has been loaded. */
function isDnuziLoaded() {
	return namespace !== null
}

module.exports = { loadDnuzi, dnuzi, isDnuziLoaded, ENTRY }
