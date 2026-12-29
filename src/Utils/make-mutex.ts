import { Mutex as AsyncMutex } from 'async-mutex'

export const makeMutex = () => {
	const mutex = new AsyncMutex()

	return {
		mutex<T>(code: () => Promise<T> | T): Promise<T> {
			return mutex.runExclusive(code)
		}
	}
}

export type Mutex = ReturnType<typeof makeMutex>

export const makeKeyedMutex = () => {
	const tails = new Map<string, Promise<void>>()
	// Tail of the latest exclusive call; keyed calls that arrive after it wait for it.
	let exclusiveTail: Promise<void> | undefined

	const runKeyed = async <T>(key: string, task: () => Promise<T> | T): Promise<T> => {
		const previous = tails.get(key)
		const gate = exclusiveTail
		let release!: () => void
		const tail = new Promise<void>(resolve => {
			release = resolve
		})
		tails.set(key, tail)

		try {
			await previous
			await gate
			return await task()
		} finally {
			// Keep a later caller's tail so new arrivals queue behind it.
			if (tails.get(key) === tail) {
				tails.delete(key)
			}
			release()
		}
	}

	const runExclusive = async <T>(task: () => Promise<T> | T): Promise<T> => {
		// Everything that arrived before this call, keyed or not.
		const earlier = [...tails.values(), exclusiveTail]
		let release!: () => void
		const tail = new Promise<void>(resolve => {
			release = resolve
		})
		exclusiveTail = tail

		try {
			await Promise.all(earlier)
			return await task()
		} finally {
			if (exclusiveTail === tail) {
				exclusiveTail = undefined
			}
			release()
		}
	}

	return {
		mutex<T>(key: string, task: () => Promise<T> | T): Promise<T> {
			return runKeyed(key, task)
		},
		/** Run `task` after every earlier keyed task; keyed tasks that arrive later wait for it. */
		exclusive: runExclusive
	}
}

export type KeyedMutex = ReturnType<typeof makeKeyedMutex>
