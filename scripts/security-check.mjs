import fs from 'node:fs'
import path from 'node:path'

const ROOT_DIR = process.cwd()
const LIB_DIR = path.join(ROOT_DIR, 'lib')
const SRC_DIR = path.join(ROOT_DIR, 'src')

const findings = []

function walkFiles(dir, exts, results = []) {
	if (!fs.existsSync(dir)) return results
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const fullPath = path.join(dir, entry.name)
		if (entry.isDirectory()) {
			if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '__tests__') continue
			walkFiles(fullPath, exts, results)
		} else if (exts.some(ext => entry.name.endsWith(ext))) {
			results.push(fullPath)
		}
	}
	return results
}

function scanCompiledLib() {
	if (!fs.existsSync(LIB_DIR)) {
		findings.push('Direktori lib/ belum ada. Jalankan yarn build terlebih dahulu sebelum security:check.')
		return
	}

	const files = walkFiles(LIB_DIR, ['.js', '.cjs', '.mjs'])
	for (const file of files) {
		const relPath = path.relative(ROOT_DIR, file)
		const content = fs.readFileSync(file, 'utf8')
		const lines = content.split('\n')

		const importsChildProcess = /['"](?:node:)?child_process['"]/.test(content)

		lines.forEach((line, idx) => {
			const lineNo = idx + 1

			if (importsChildProcess && /\b(?:exec|execSync)\s*\(/.test(line) && !/\bexecFile\s*\(/.test(line)) {
				findings.push(`[HIGH] ${relPath}:${lineNo} menggunakan child_process exec/execSync (gunakan execFile/spawn tanpa shell).`)
			}

			if (importsChildProcess && /shell\s*:\s*true/.test(line)) {
				findings.push(`[HIGH] ${relPath}:${lineNo} mengaktifkan shell: true pada child_process.`)
			}

			if (/(?<![.\w$])eval\s*\(/.test(line)) {
				findings.push(`[HIGH] ${relPath}:${lineNo} menggunakan eval() dinamis.`)
			}

			if (/\bnew\s+Function\s*\(/.test(line)) {
				findings.push(`[HIGH] ${relPath}:${lineNo} menggunakan konstruktor new Function().`)
			}

			if (/\bvm\.runIn(?:NewContext|ThisContext|Context)\s*\(/.test(line)) {
				findings.push(`[HIGH] ${relPath}:${lineNo} menjalankan kode dinamis melalui modul vm.`)
			}
		})
	}
}

function scanSourceSecrets() {
	const files = walkFiles(SRC_DIR, ['.ts', '.js'])
	const secretPatterns = [
		{ label: 'Private Key PEM', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
		{ label: 'Token GitHub/npm/Socket', regex: /\b(?:ghp_[A-Za-z0-9]{36}|npm_[A-Za-z0-9]{36}|skt_[A-Za-z0-9_-]{20,})\b/ }
	]

	for (const file of files) {
		const relPath = path.relative(ROOT_DIR, file)
		const content = fs.readFileSync(file, 'utf8')
		for (const { label, regex } of secretPatterns) {
			if (regex.test(content)) {
				findings.push(`[CRITICAL] ${relPath} terdeteksi mengandung pola kredensial (${label}).`)
			}
		}
	}
}

function scanPackageScripts() {
	const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'))
	const scripts = pkg.scripts || {}
	const allowedLifecycle = new Set(['preinstall', 'prepublishOnly'])

	for (const key of ['preinstall', 'install', 'postinstall', 'preuninstall', 'postuninstall']) {
		if (scripts[key] && !allowedLifecycle.has(key)) {
			findings.push(`[MEDIUM] package.json memiliki lifecycle script non-standar "${key}": ${scripts[key]}`)
		}
	}
}

scanCompiledLib()
scanSourceSecrets()
scanPackageScripts()

if (findings.length > 0) {
	console.error('[SECURITY CHECK FAILED] Ditemukan potensi risiko keamanan:')
	for (const item of findings) {
		console.error(` - ${item}`)
	}
	process.exit(1)
}

console.log('[SECURITY CHECK PASSED] Tidak ditemukan pola exec/eval/backdoor atau kredensial bocor.')
