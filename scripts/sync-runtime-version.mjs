#!/usr/bin/env node
/**
 * Sync WhatsApp Web version across the runtime sources.
 *
 * Source of truth precedence:
 *   1. --version <2.3000.xxxx> argument
 *   2. WA_VERSION environment variable
 *   3. src/Defaults/baileys-version.json
 *
 * Writes:
 *   - src/Defaults/baileys-version.json
 *   - src/Defaults/index.ts        (const version = [...])
 *   - src/Utils/generics.ts        (const baileysVersion = [...])
 *
 * Fail-closed: exits non-zero if a target pattern is missing or ambiguous.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const JSON_PATH = join(ROOT, 'src/Defaults/baileys-version.json')
const INDEX_PATH = join(ROOT, 'src/Defaults/index.ts')
const GENERICS_PATH = join(ROOT, 'src/Utils/generics.ts')

function fail(message) {
	console.error(`❌ sync-runtime-version: ${message}`)
	process.exit(1)
}

function parseVersion(value) {
	const raw = String(value).trim()
	const match = raw.match(/^v?(\d+)\.(\d+)\.(\d+)$/)
	if (!match) {
		fail(`invalid version "${value}" (expected e.g. 2.3000.1061028956)`)
	}
	return [Number(match[1]), Number(match[2]), Number(match[3])]
}

function readArgVersion() {
	const args = process.argv.slice(2)
	for (let i = 0; i < args.length; i++) {
		if (args[i] === '--version') {
			const value = args[i + 1]
			if (!value) fail('--version requires a value')
			return value
		}
		if (args[i].startsWith('--version=')) {
			return args[i].slice('--version='.length)
		}
	}
	return process.env.WA_VERSION || undefined
}

function readJsonVersion() {
	let parsed
	try {
		parsed = JSON.parse(readFileSync(JSON_PATH, 'utf8'))
	} catch (error) {
		fail(`cannot read ${JSON_PATH}: ${error.message}`)
	}
	const version = parsed?.version
	if (!Array.isArray(version) || version.length !== 3 || version.some(n => !Number.isInteger(n))) {
		fail(`invalid version array in ${JSON_PATH}`)
	}
	return version
}

function rewriteConst(filePath, pattern, render) {
	let content
	try {
		content = readFileSync(filePath, 'utf8')
	} catch (error) {
		fail(`cannot read ${filePath}: ${error.message}`)
	}
	const matches = content.match(new RegExp(pattern.source, 'g')) || []
	if (matches.length !== 1) {
		fail(`expected exactly one match for ${pattern} in ${filePath}, found ${matches.length}`)
	}
	const next = content.replace(pattern, render)
	if (next !== content) {
		writeFileSync(filePath, next)
		return true
	}
	return false
}

const argVersion = readArgVersion()
const version = argVersion ? parseVersion(argVersion) : readJsonVersion()

// Keep baileys-version.json in canonical format (multi-line with tab).
const jsonContent = `{\n\t"version": [${version.join(', ')}]\n}\n`
if (readFileSync(JSON_PATH, 'utf8') !== jsonContent) {
	writeFileSync(JSON_PATH, jsonContent)
}

const indexChanged = rewriteConst(
	INDEX_PATH,
	/const version = \[\d+,\s*\d+,\s*\d+\]/,
	`const version = [${version.join(', ')}]`
)

const genericsChanged = rewriteConst(
	GENERICS_PATH,
	/const baileysVersion = \[\d+,\s*\d+,\s*\d+\]/,
	`const baileysVersion = [${version.join(', ')}]`
)

console.log(`✓ Version ${version.join('.')} synced`)
console.log(`  - baileys-version.json`)
console.log(`  - src/Defaults/index.ts${indexChanged ? ' (updated)' : ' (unchanged)'}`)
console.log(`  - src/Utils/generics.ts${genericsChanged ? ' (updated)' : ' (unchanged)'}`)
