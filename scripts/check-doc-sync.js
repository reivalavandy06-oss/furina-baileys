#!/usr/bin/env node
const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '..')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const version = pkg.version

const files = {
	'CHANGELOG.md': path.join(root, 'CHANGELOG.md'),
	'README.md': path.join(root, 'README.md'),
	'.github/README.md': path.join(root, '.github', 'README.md')
}

let ok = true

// 1. Version must appear in each file.
for (const [name, filePath] of Object.entries(files)) {
	let content = ''
	try {
		content = fs.readFileSync(filePath, 'utf8')
	} catch (e) {
		console.error(`[ERROR] ${name}: file not found`)
		ok = false
		continue
	}
	if (content.indexOf(version) !== -1) {
		console.log(`[OK] ${name}: contains version ${version}`)
	} else {
		console.error(`[ERROR] ${name}: missing version ${version}`)
		ok = false
	}
}

// 2. Older version badge/header check for README files.
// The current version badge line looks like: <p align="center"><code>vX.Y.Z...</code> ...
const versionEscaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
for (const name of ['README.md', '.github/README.md']) {
	const filePath = files[name]
	let content = ''
	try {
		content = fs.readFileSync(filePath, 'utf8')
	} catch (e) {
		continue
	}
	// Find badge version token on the "Upstream Base" line.
	const badgeMatch = content.match(/<p align="center"><code>(v[^<]+)<\/code>\s*·\s*Upstream Base/)
	if (badgeMatch) {
		const badgeVersion = badgeMatch[1]
		if (badgeVersion !== `v${version}`) {
			console.error(`[ERROR] ${name}: badge shows stale version ${badgeVersion} (expected v${version})`)
			ok = false
		}
	}
	// Versi Paket Fork line.
	const forkMatch = content.match(/@vanzzz\/furina-baileys@([\w.\-]+)/)
	if (forkMatch) {
		const forkVersion = forkMatch[1]
		if (forkVersion !== version) {
			console.error(`[ERROR] ${name}: package version shows ${forkVersion} (expected ${version})`)
			ok = false
		}
	}
}

if (ok) {
	console.log('[OK] Dokumentasi sinkron!')
} else {
	console.error(`[ERROR] Versi ${version} belum sinkron di semua dokumen rilis`)
	process.exit(1)
}
