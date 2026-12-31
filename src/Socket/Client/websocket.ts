import WebSocket from 'ws'
import { DEFAULT_ORIGIN } from '../../Defaults'
import { toHeaderRecord } from '../../Utils/headers'
import { AbstractSocketClient } from './types'

const CLOSE_GRACE_MS = 2_000

export class WebSocketClient extends AbstractSocketClient {
	protected socket: WebSocket | null = null

	get isOpen(): boolean {
		return this.socket?.readyState === WebSocket.OPEN
	}
	get isClosed(): boolean {
		return this.socket === null || this.socket?.readyState === WebSocket.CLOSED
	}
	get isClosing(): boolean {
		return this.socket === null || this.socket?.readyState === WebSocket.CLOSING
	}
	get isConnecting(): boolean {
		return this.socket?.readyState === WebSocket.CONNECTING
	}

	connect() {
		if (this.socket) {
			return
		}

		this.socket = new WebSocket(this.url, {
			origin: DEFAULT_ORIGIN,
			headers: toHeaderRecord(this.config.options?.headers),
			handshakeTimeout: this.config.connectTimeoutMs,
			timeout: this.config.connectTimeoutMs,
			agent: this.config.agent
		})

		this.socket.setMaxListeners(0)

		const events = ['close', 'error', 'upgrade', 'message', 'open', 'ping', 'pong', 'unexpected-response']

		for (const event of events) {
			this.socket?.on(event, (...args: any[]) => this.emit(event, ...args))
		}
	}

	async close() {
		const socket = this.socket
		if (!socket) {
			return
		}

		if (socket.readyState === WebSocket.CLOSED) {
			if (this.socket === socket) {
				this.socket = null
			}

			return
		}

		await new Promise<void>((resolve, reject) => {
			const cleanup = () => {
				clearTimeout(graceTimer)
				socket.off('close', finish)
			}

			const finish = () => {
				cleanup()
				resolve()
			}

			const tryClose = (method: 'close' | 'terminate') => {
				try {
					socket[method]()
				} catch (err) {
					cleanup()
					reject(err)
					// without this the connection stays open, and the next one can't start
					if (method === 'close') {
						try {
							socket.terminate()
						} catch {
							// the caller already gets the first error
						}
					}
					return
				}

				if (socket.readyState === WebSocket.CLOSED) {
					finish()
				}
			}

			// ws waits 30s for a peer's close frame before force-closing; on a half-open
			// TCP connection that stalls end()/reconnect for 30s. Terminate after a short grace window.
			const graceTimer = setTimeout(() => tryClose('terminate'), CLOSE_GRACE_MS)
			graceTimer.unref?.()

			socket.once('close', finish)
			tryClose('close')
		})

		if (this.socket === socket) {
			this.socket = null
		}
	}
	send(str: string | Uint8Array, cb?: (err?: Error) => void): boolean {
		if (!this.socket) {
			cb?.(new Error('WebSocket is not open'))
			return false
		}

		this.socket.send(str, cb)

		return true
	}
}
