#!/usr/bin/env node
/**
 * Verify WhatsApp version is consistent across:
 *   - WAProto/WAProto.proto header  (/// WhatsApp Version: 2.3000.xxxx)
 *   - src/Defaults/baileys-version.json
 *   - src/Defaults/index.ts        (const version = [...])
 *   - src/Utils/generics.ts        (const baileysVersion = [...])
 *
 * Fail-closed: exits non-zero when any source disagrees or cannot be parsed.
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PROTO_PATH = join(ROOT, 'WAProto/WAProto.proto')
const JSON_PATH = join(ROOT, 'src/Defaults/baileys-version.json')
const INDEX_PATH = join(ROOT, 'src/Defaults/index.ts')
const GENERICS_PATH = join(ROOT, 'src/Utils/generics.ts')

function fail(message) {
	console.error(`❌ check-version-sync: ${message}`)
	process.exit(1)
}

function readFile(filePath) {
	try {
		return readFileSync(filePath, 'utf8')
	} catch (error) {
		fail(`cannot read ${filePath}: ${error.message}`)
	}
}

function protoVersion() {
	const header = readFile(PROTO_PATH).split('\n').slice(0, 10).join('\n')
	const match = header.match(/\/\/\/\s*WhatsApp Version:\s*(\d+\.\d+\.\d+)/)
	if (!match) fail('cannot find "WhatsApp Version" header in WAProto/WAProto.proto')
	return match[1]
}

function jsonVersion() {
	let parsed
	try {
		parsed = JSON.parse(readFile(JSON_PATH))
	} catch (error) {
		fail(`invalid JSON in ${JSON_PATH}: ${error.message}`)
	}
	const version = parsed?.version
	if (!Array.isArray(version) || version.length !== 3 || version.some(n => !Number.isInteger(n))) {
		fail(`invalid version array in ${JSON_PATH}`)
	}
	return version.join('.')
}

function constVersion(filePath, name) {
	const content = readFile(filePath)
	const regex = new RegExp(`const ${name} = \\[(\\d+),\\s*(\\d+),\\s*(\\d+)\\]`)
	const match = content.match(regex)
	if (!match) fail(`cannot find "const ${name}" in ${filePath}`)
	return `${match[1]}.${match[2]}.${match[3]}`
}

const sources = {
	'WAProto/WAProto.proto': protoVersion(),
	'src/Defaults/baileys-version.json': jsonVersion(),
	'src/Defaults/index.ts': constVersion(INDEX_PATH, 'version'),
	'src/Utils/generics.ts': constVersion(GENERICS_PATH, 'baileysVersion')
}

const values = Object.values(sources)
const unique = [...new Set(values)]

if (unique.length !== 1) {
	console.error('❌ WhatsApp version mismatch:')
	for (const [file, value] of Object.entries(sources)) {
		console.error(`  - ${file}: ${value}`)
	}
	process.exit(1)
}

console.log(`✓ WhatsApp version consistent: ${unique[0]}`)
