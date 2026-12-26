#!/usr/bin/env node
/**
 * Preserve fork-specific WAProto schema fields after proto-extract overwrites
 * WAProto/WAProto.proto with a new upstream extraction.
 *
 * The script is fail-closed: it patches fields that upstream dropped and then
 * verifies that every required fork field is still present with the expected
 * wire number. If anything is missing or conflicts, it exits non-zero so the
 * workflow never opens a broken proto PR.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const protoPath = resolve(repoRoot, 'WAProto/WAProto.proto')

let lines = readFileSync(protoPath, 'utf8').split('\n')
let patches = 0

function fail(message) {
	console.error(`❌ preserve-fork-proto-fields: ${message}`)
	process.exit(1)
}

function braceDelta(line) {
	let delta = 0
	let quote = null
	for (let i = 0; i < line.length; i++) {
		const ch = line[i]
		if (quote) {
			if (ch === '\\') {
				i++
				continue
			}
			if (ch === quote) quote = null
			continue
		}
		if (ch === '/' && line[i + 1] === '/') break
		if (ch === '"' || ch === "'") {
			quote = ch
			continue
		}
		if (ch === '{') delta++
		else if (ch === '}') delta--
	}
	return delta
}

function findTopLevelBlock(name) {
	const header = `message ${name} {`
	const start = lines.findIndex(l => l === header)
	if (start === -1) return null
	let depth = 0
	for (let i = start; i < lines.length; i++) {
		depth += braceDelta(lines[i])
		if (depth === 0) return [start, i]
	}
	fail(`unclosed top-level block ${header}`)
}

function findBlock(header, from, to) {
	const start = lines.findIndex((l, i) => i >= from && i <= to && l.trim() === header)
	if (start === -1) return null
	let depth = 0
	for (let i = start; i <= to; i++) {
		depth += braceDelta(lines[i])
		if (depth === 0) return [start, i]
	}
	fail(`unclosed block ${header}`)
}

function findScope(pathParts) {
	let range = findTopLevelBlock(pathParts[0])
	if (!range) return null
	for (const part of pathParts.slice(1)) {
		range = findBlock(`message ${part} {`, range[0] + 1, range[1])
		if (!range) return null
	}
	return range
}

function directFields(range) {
	const fields = []
	let depth = 0
	for (let i = range[0] + 1; i < range[1]; i++) {
		const line = lines[i]
		if (depth === 0) {
			const m = line.match(
				/^(\s*)(?:(?:optional|repeated|required)\s+)?(?:map<[^>]+>|[A-Za-z_][\w.]*)\s+([A-Za-z_]\w*)\s*=\s*(\d+)\s*;/
			)
			if (m) {
				fields.push({ line: i, indent: m[1], name: m[2], number: Number(m[3]) })
			}
		}
		depth += braceDelta(line)
	}
	return fields
}

function enumValues(range) {
	const values = []
	let depth = 0
	for (let i = range[0] + 1; i < range[1]; i++) {
		const line = lines[i]
		if (depth === 0) {
			const m = line.match(/^(\s*)([A-Za-z_]\w*)\s*=\s*(\d+)\s*;/)
			if (m) values.push({ line: i, indent: m[1], name: m[2], number: Number(m[3]) })
		}
		depth += braceDelta(line)
	}
	return values
}

function ensureField(scopePath, decl, number, name) {
	const scope = findScope(scopePath)
	if (!scope) fail(`missing parent message for ${scopePath.join('.')}`)
	const fields = directFields(scope)
	const existingName = fields.find(f => f.name === name)
	const existingNumber = fields.find(f => f.number === number)
	if (existingName) {
		if (existingName.number !== number) {
			fail(`${scopePath.join('.')}.${name} exists with number ${existingName.number}, expected ${number}`)
		}
		return
	}
	if (existingNumber) {
		fail(`${scopePath.join('.')}.${name}=${number} conflicts with existing field ${existingNumber.name}`)
	}
	const headerIndent = lines[scope[0]].match(/^\s*/)[0]
	const indent = fields[0]?.indent ?? `${headerIndent}    `
	const at =
		fields.find(f => f.number > number)?.line ??
		(fields.length ? fields[fields.length - 1].line + 1 : scope[1])
	lines.splice(at, 0, `${indent}${decl} = ${number};`)
	patches++
}

function ensureFieldNumber(scopePath, name, number) {
	const scope = findScope(scopePath)
	if (!scope) fail(`missing parent message for ${scopePath.join('.')}`)
	const fields = directFields(scope)
	const field = fields.find(f => f.name === name)
	if (!field) fail(`${scopePath.join('.')}.${name} missing`)
	if (field.number === number) return
	const conflict = fields.find(f => f.number === number && f.name !== name)
	if (conflict) {
		fail(`${scopePath.join('.')}.${name} needs number ${number}, already used by ${conflict.name}`)
	}
	const updated = lines[field.line].replace(new RegExp(`(=\\s*)${field.number}(\\s*;)`), `$1${number}$2`)
	if (updated === lines[field.line]) fail(`unable to renumber ${scopePath.join('.')}.${name}`)
	lines[field.line] = updated
	patches++
}

function ensureTopLevelMessage(name, messageLines, anchorBefore) {
	if (findTopLevelBlock(name)) return
	const anchor = findTopLevelBlock(anchorBefore)
	if (!anchor) fail(`missing top-level anchor message ${anchorBefore}`)
	lines.splice(anchor[0], 0, ...messageLines, '')
	patches++
}

function ensureNestedMessage(scopePath, name, messageLines, anchorBefore) {
	const scope = findScope(scopePath)
	if (!scope) fail(`missing parent message for ${scopePath.join('.')}`)
	if (findBlock(`message ${name} {`, scope[0] + 1, scope[1])) return
	const anchor = findBlock(`message ${anchorBefore} {`, scope[0] + 1, scope[1])
	const indent = lines[scope[0]].match(/^\s*/)[0]
	const at = anchor ? anchor[0] : scope[1]
	lines.splice(at, 0, ...messageLines.map(l => (l ? `${indent}${l}` : l)))
	patches++
}

function ensureNestedEnum(scopePath, name, enumLines, anchorAfterMessage) {
	const scope = findScope(scopePath)
	if (!scope) fail(`missing parent message for ${scopePath.join('.')}`)
	if (findBlock(`enum ${name} {`, scope[0] + 1, scope[1])) return
	const anchor = findBlock(`message ${anchorAfterMessage} {`, scope[0] + 1, scope[1])
	if (!anchor) fail(`missing nested anchor message ${anchorAfterMessage}`)
	lines.splice(anchor[1] + 1, 0, '', ...enumLines)
	patches++
}

function ensureEnumValue(scopePath, enumName, name, number) {
	const scope = findScope(scopePath)
	if (!scope) fail(`missing parent message for ${scopePath.join('.')}`)
	const enumRange = findBlock(`enum ${enumName} {`, scope[0] + 1, scope[1])
	if (!enumRange) fail(`missing enum ${scopePath.join('.')}.${enumName}`)
	const values = enumValues(enumRange)
	const existingName = values.find(v => v.name === name)
	if (existingName) {
		if (existingName.number !== number) {
			fail(`${enumName}.${name} exists with number ${existingName.number}, expected ${number}`)
		}
		return
	}
	const existingNumber = values.find(v => v.number === number)
	if (existingNumber) {
		const hasAlias = lines
			.slice(enumRange[0] + 1, enumRange[1])
			.some(l => l.trim() === 'option allow_alias = true;')
		if (!hasAlias) {
			const indent = values[0]?.indent ?? `${lines[enumRange[0]].match(/^\s*/)[0]}    `
			lines.splice(enumRange[0] + 1, 0, `${indent}option allow_alias = true;`)
			patches++
		}
	}
	const refreshed = findBlock(`enum ${enumName} {`, scope[0] + 1, scope[1])
	const refreshedValues = enumValues(refreshed)
	const indent = refreshedValues[0]?.indent ?? `${lines[refreshed[0]].match(/^\s*/)[0]}    `
	const at = refreshedValues.length ? refreshedValues[refreshedValues.length - 1].line + 1 : refreshed[1]
	lines.splice(at, 0, `${indent}${name} = ${number};`)
	patches++
}

// ---------------------------------------------------------------------------
// 1. Restore fork top-level messages (upstream extraction dropped them).
// ---------------------------------------------------------------------------
ensureTopLevelMessage(
	'LIDMigrationMapping',
	[
		'message LIDMigrationMapping {',
		'    uint64 pn = 1;',
		'    uint64 assignedLid = 2;',
		'    optional uint64 latestLid = 3;',
		'}'
	],
	'LIDMigrationMappingSyncMessage'
)
ensureTopLevelMessage(
	'LIDMigrationMappingSyncPayload',
	[
		'message LIDMigrationMappingSyncPayload {',
		'    repeated LIDMigrationMapping pnToLidMappings = 1;',
		'    optional uint64 chatDbMigrationTimestamp = 2;',
		'}'
	],
	'LIDMigrationMappingSyncMessage'
)

// ---------------------------------------------------------------------------
// 2. Message.MediaKeyDomain enum + fields on media messages.
// ---------------------------------------------------------------------------
ensureNestedEnum(
	['Message'],
	'MediaKeyDomain',
	[
		'    enum MediaKeyDomain {',
		'        UNSET = 0;',
		'        E2EE_CHAT = 1;',
		'        STATUS = 2;',
		'        CAPI = 3;',
		'        BOT = 4;',
		'    }'
	],
	'MMSThumbnailMetadata'
)
ensureField(['Message', 'AudioMessage'], 'optional Message.MediaKeyDomain mediaKeyDomain', 23, 'mediaKeyDomain')
ensureField(['Message', 'StickerMessage'], 'optional Message.MediaKeyDomain mediaKeyDomain', 23, 'mediaKeyDomain')
ensureField(['Message', 'ImageMessage'], 'optional Message.MediaKeyDomain mediaKeyDomain', 33, 'mediaKeyDomain')
ensureField(['Message', 'VideoMessage'], 'optional Message.MediaKeyDomain mediaKeyDomain', 32, 'mediaKeyDomain')
ensureField(['Message', 'MMSThumbnailMetadata'], 'optional Message.MediaKeyDomain mediaKeyDomain', 8, 'mediaKeyDomain')
ensureField(['Message', 'DocumentMessage'], 'optional Message.MediaKeyDomain mediaKeyDomain', 22, 'mediaKeyDomain')
ensureFieldNumber(['Message'], 'pollResultSnapshotMessageV3', 114)

// ---------------------------------------------------------------------------
// 3. RequestLocationMessage is part of the fork schema; keep it even if a
//    future extraction drops it again.
// ---------------------------------------------------------------------------
ensureNestedMessage(
	['Message'],
	'RequestLocationMessage',
	[
		'message RequestLocationMessage {',
		'    optional ContextInfo contextInfo = 1;',
		'}',
		''
	],
	'RequestPhoneNumberMessage'
)
ensureField(['Message'], 'optional RequestLocationMessage requestLocationMessage', 136, 'requestLocationMessage')

// ---------------------------------------------------------------------------
// 4. BotUserSelectionMode.REASONING_MODE alias (upstream renamed value name).
// ---------------------------------------------------------------------------
ensureEnumValue(['BotModeSelectionMetadata'], 'BotUserSelectionMode', 'REASONING_MODE', 1)

// ---------------------------------------------------------------------------
// 5. Fail-closed guard: verify every required fork field with exact numbers.
// ---------------------------------------------------------------------------
function assertField(scopePath, name, number) {
	const scope = findScope(scopePath)
	if (!scope) fail(`guard: missing parent ${scopePath.join('.')}`)
	const field = directFields(scope).find(f => f.name === name)
	if (!field) fail(`guard: ${scopePath.join('.')}.${name} missing`)
	if (field.number !== number) fail(`guard: ${scopePath.join('.')}.${name}=${field.number}, expected ${number}`)
}

function assertTopLevelFields(name, expected) {
	const range = findTopLevelBlock(name)
	if (!range) fail(`guard: top-level message ${name} missing`)
	const fields = directFields(range)
	for (const [fieldName, fieldNumber] of expected) {
		const field = fields.find(f => f.name === fieldName)
		if (!field) fail(`guard: ${name}.${fieldName} missing`)
		if (field.number !== fieldNumber) fail(`guard: ${name}.${fieldName}=${field.number}, expected ${fieldNumber}`)
	}
}

function assertEnumValue(scopePath, enumName, name, number) {
	const scope = findScope(scopePath)
	if (!scope) fail(`guard: missing parent ${scopePath.join('.')}`)
	const enumRange = findBlock(`enum ${enumName} {`, scope[0] + 1, scope[1])
	if (!enumRange) fail(`guard: enum ${scopePath.join('.')}.${enumName} missing`)
	const values = enumValues(enumRange)
	const value = values.find(v => v.name === name)
	if (!value) fail(`guard: ${enumName}.${name} missing`)
	if (value.number !== number) fail(`guard: ${enumName}.${name}=${value.number}, expected ${number}`)
	const hasDuplicateNumber = values.some(v => v.name !== name && v.number === number)
	const hasAlias = lines
		.slice(enumRange[0] + 1, enumRange[1])
		.some(l => l.trim() === 'option allow_alias = true;')
	if (hasDuplicateNumber && !hasAlias) fail(`guard: ${enumName} must keep option allow_alias = true`)
}

function assertNoDuplicateNumbers(scopePath) {
	const scope = findScope(scopePath)
	if (!scope) fail(`guard: missing parent ${scopePath.join('.')}`)
	const seen = new Map()
	for (const field of directFields(scope)) {
		if (seen.has(field.number)) {
			fail(
				`guard: duplicate field number ${field.number} in ${scopePath.join('.')} (${seen.get(field.number)} and ${field.name})`
			)
		}
		seen.set(field.number, field.name)
	}
}

assertTopLevelFields('LIDMigrationMapping', [
	['pn', 1],
	['assignedLid', 2],
	['latestLid', 3]
])
assertTopLevelFields('LIDMigrationMappingSyncPayload', [
	['pnToLidMappings', 1],
	['chatDbMigrationTimestamp', 2]
])
assertTopLevelFields('LIDMigrationMappingSyncMessage', [['encodedMappingPayload', 1]])
assertTopLevelFields('StickerAudio', [
	['url', 1],
	['mimetype', 2],
	['fileSha256', 3],
	['fileLength', 4],
	['seconds', 5],
	['mediaKey', 7],
	['fileEncSha256', 8],
	['directPath', 9],
	['mediaKeyTimestamp', 10],
	['waveform', 19]
])
assertField(['Message'], 'audioStickerMessage', 134)
assertField(['Message'], 'audioStickerPackMessage', 142)
assertField(['Message'], 'requestLocationMessage', 136)
assertField(['Message', 'RequestLocationMessage'], 'contextInfo', 1)
assertField(['Message', 'AudioMessage'], 'mediaKeyDomain', 23)
assertField(['Message', 'AudioMessage'], 'caption', 24)
assertField(['Message', 'StickerMessage'], 'mediaKeyDomain', 23)
assertField(['Message', 'StickerMessage'], 'premium', 24)
assertField(['Message', 'StickerMessage'], 'emojis', 25)
assertField(['Message', 'ImageMessage'], 'mediaKeyDomain', 33)
assertField(['Message', 'VideoMessage'], 'mediaKeyDomain', 32)
assertField(['Message', 'MMSThumbnailMetadata'], 'mediaKeyDomain', 8)
assertField(['Message', 'DocumentMessage'], 'mediaKeyDomain', 22)
assertField(['Message'], 'pollResultSnapshotMessageV3', 114)
assertEnumValue(['Message'], 'MediaKeyDomain', 'UNSET', 0)
assertEnumValue(['Message'], 'MediaKeyDomain', 'E2EE_CHAT', 1)
assertEnumValue(['Message'], 'MediaKeyDomain', 'STATUS', 2)
assertEnumValue(['Message'], 'MediaKeyDomain', 'CAPI', 3)
assertEnumValue(['Message'], 'MediaKeyDomain', 'BOT', 4)
assertField(['StickerMetadata'], 'audio', 15)
assertField(['SyncActionValue', 'StickerAction'], 'audio', 14)
assertEnumValue(['BotModeSelectionMetadata'], 'BotUserSelectionMode', 'REASONING_MODE', 1)

for (const scopePath of [
	['Message'],
	['Message', 'AudioMessage'],
	['Message', 'StickerMessage'],
	['Message', 'ImageMessage'],
	['Message', 'VideoMessage'],
	['Message', 'MMSThumbnailMetadata'],
	['Message', 'DocumentMessage']
]) {
	assertNoDuplicateNumbers(scopePath)
}

const stickerMessage = findScope(['Message', 'StickerMessage'])
const stickerRaw = lines.slice(stickerMessage[0], stickerMessage[1] + 1).join('\n')
if (!/Message\.AudioMessage\s+audioMessage\s*=\s*26\s*;/.test(stickerRaw)) {
	fail('guard: Message.StickerMessage.audioMessage=26 missing')
}

writeFileSync(protoPath, lines.join('\n'), 'utf8')
console.log(`✅ Fork proto fields preserved (${patches} patch${patches === 1 ? '' : 'es'} applied, guard passed)`)
