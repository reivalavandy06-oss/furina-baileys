// Writes creds in a tight loop until the parent SIGKILLs it.
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeCredsFile } from '../../../Utils/auth/file-io'
import { initAuthCreds } from '../../../Utils/auth-utils'
import { BufferJSON } from '../../../Utils/generics'

const [folder = '', mode = 'atomic'] = process.argv.slice(2)
const file = join(folder, 'creds.json')

const main = async () => {
	const creds = initAuthCreds()
	;(creds as Record<string, unknown>).padding = 'x'.repeat(1_500_000)

	for (let i = 1; ; i++) {
		Object.assign(creds, { registrationId: i })
		const json = JSON.stringify(creds, BufferJSON.replacer)
		if (mode === 'legacy') await writeFile(file, json)
		else await writeCredsFile(file, json)
		if (i === 1) process.send?.('ready')
	}
}

void main()
