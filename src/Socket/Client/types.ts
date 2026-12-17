import { captureRejectionSymbol, EventEmitter } from 'events'
import { URL } from 'url'
import type { SocketConfig } from '../../Types'

export abstract class AbstractSocketClient extends EventEmitter {
	onListenerError?: (err: unknown, event: string | symbol) => void

	abstract get isOpen(): boolean
	abstract get isClosed(): boolean
	abstract get isClosing(): boolean
	abstract get isConnecting(): boolean

	constructor(
		public url: URL,
		public config: SocketConfig
	) {
		super({ captureRejections: true })
		this.setMaxListeners(0)
	}

	[captureRejectionSymbol](err: unknown, event: string | symbol) {
		if (this.onListenerError) {
			this.onListenerError(err, event)
		} else {
			this.emit('error', err)
		}
	}

	abstract connect(): void
	abstract close(): void
	abstract send(str: Uint8Array | string, cb?: (err?: Error) => void): boolean
}
