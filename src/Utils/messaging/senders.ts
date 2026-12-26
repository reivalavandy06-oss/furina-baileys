// buttons.ts — senders + re-export API publik
import { proto } from '../../../WAProto/index.js'
import type { WAMessage, MessageRelayOptions } from '../../Types'
import type { BinaryNode } from '../../WABinary'
import { assert, assertUniqueIds, J, FURINA_BUTTON_RULES } from './types'
import type { FurinaSocket, FurinaButton, FurinaButtonOptions, FurinaTemplateOptions, FurinaListOptions, FurinaProductListOptions } from './types'
import { toNativeButton, buildButtonNodes, buildHeader } from './button-builders'

export async function sendButton(
	sock: FurinaSocket,
	jid: string,
	opts: FurinaButtonOptions,
	extra: MessageRelayOptions = {}
): Promise<WAMessage> {
	assert(opts.buttons.length >= 1, 'minimal 1 button')

	const [onlyButton] = opts.buttons
	if (opts.buttons.length === 1 && onlyButton?.type === 'list') {
		assert(
			!opts.viewOnce && !opts.header?.image && !opts.header?.video,
			'list tidak mendukung header media atau viewOnce; pakai header teks saja'
		)
		return sendList(
			sock,
			jid,
			{
				title: opts.header?.title,
				description: opts.text,
				buttonText: onlyButton.title,
				footer: opts.footer,
				sections: onlyButton.sections
			},
			extra
		)
	}

	assert(
		!opts.buttons.some(b => b.type === 'list'),
		'button list tidak bisa dicampur dengan button lain; gunakan sendList'
	)
	assert(opts.buttons.length <= FURINA_BUTTON_RULES.buttonsMax, `maksimal ${FURINA_BUTTON_RULES.buttonsMax} button per pesan`)
	assertUniqueIds(
		opts.buttons
			.filter((b): b is Extract<FurinaButton, { type: 'reply' }> => b.type === 'reply')
			.map((b) => b.id),
		'reply'
	)

	const multi = new Set(opts.buttons.map((b) => b.type)).size > 1
        const buttons = opts.buttons.map((b) => {
                const nb = toNativeButton(b)
                if (!multi) return nb
                const p = JSON.parse(nb.buttonParamsJson) as Record<string, unknown>
                return { ...nb, buttonParamsJson: J({ ...p, has_multiple_buttons: true }) }
        })

        // message-level: limited_time_offer + bottom_sheet (unit ms; flip ke seconds kalau countdown ngaco)
        const params: Record<string, unknown> = {}
        if (opts.limitedTimeOffer) {
                params.limited_time_offer = {
                        text: opts.limitedTimeOffer.text,
                        ...(opts.limitedTimeOffer.url ? { url: opts.limitedTimeOffer.url } : {}),
                        ...(opts.limitedTimeOffer.copyCode ? { copy_code: opts.limitedTimeOffer.copyCode } : {}),
                        expiration_time: opts.limitedTimeOffer.expiresAtMs,
                }
        }
        if (opts.bottomSheet) {
                params.bottom_sheet = {
                        in_thread_buttons_limit: opts.bottomSheet.buttonsLimit,
                        list_title: opts.bottomSheet.listTitle,
                        button_title: opts.bottomSheet.buttonTitle,
                        ...(opts.bottomSheet.dividers ? { dividers: opts.bottomSheet.dividers } : {}),
                }
        }
	const interactive: proto.Message.IInteractiveMessage = {
		body: { text: opts.text },
		nativeFlowMessage: {
                        buttons,
			messageVersion: 1,
                        ...(Object.keys(params).length ? { messageParamsJson: J(params) } : {}),
                },
	}

	const header = await buildHeader(sock, opts.header)
	if (header) interactive.header = header
	if (opts.footer) interactive.footer = { text: opts.footer }

	const content: proto.IMessage = opts.viewOnce
		? { viewOnceMessage: { message: { interactiveMessage: interactive } } }
		: { interactiveMessage: interactive }

	return sock.relayMessage(jid, content, { additionalNodes: buildButtonNodes(buttons, jid), ...extra })
}

// Shortcut gaya template: header judul + body + max 3 reply
export function sendTemplate(
	sock: FurinaSocket,
	jid: string,
	opts: FurinaTemplateOptions,
	extra: MessageRelayOptions = {}
): Promise<WAMessage> {
	assert(
		opts.buttons.length >= 1 && opts.buttons.length <= FURINA_BUTTON_RULES.templateButtonsMax,
		`template maksimal ${FURINA_BUTTON_RULES.templateButtonsMax} button`
	)
	assertUniqueIds(opts.buttons.map((b) => b.id), 'template')

	return sendButton(
		sock,
		jid,
		{
			text: opts.body,
			footer: opts.footer,
			header: opts.header ? { title: opts.header } : undefined,
			buttons: opts.buttons.map((b) => ({ type: 'reply', id: b.id, text: b.text })),
		},
		extra
	)
}

export async function sendList(
	sock: FurinaSocket,
	jid: string,
	opts: FurinaListOptions,
	extra: MessageRelayOptions = {}
): Promise<WAMessage> {
	const rows = opts.sections.flatMap(section => section.rows)
	assert(opts.sections.length > 0 && rows.length > 0, 'list butuh minimal 1 section & 1 row')
	assert(rows.length <= FURINA_BUTTON_RULES.listRowsMax, `list maksimal ${FURINA_BUTTON_RULES.listRowsMax} row total`)
	assertUniqueIds(rows.map(row => row.id), 'list')

	return sock.relayMessage(
		jid,
		{
			listMessage: {
				listType: proto.Message.ListMessage.ListType.SINGLE_SELECT,
				title: opts.title,
				description: opts.description ?? '',
				buttonText: opts.buttonText,
				footerText: opts.footer ?? '',
				sections: opts.sections.map(section => ({
					title: section.title,
					rows: section.rows.map(row => ({
						rowId: row.id,
						title: row.title,
						description: row.description ?? ''
					}))
				}))
			}
		},
		{
			...extra,
			additionalNodes: [buildListBizNode(), ...(extra.additionalNodes ?? [])]
		}
	)
}

// ── Parser respons (dipanggil di messages.upsert) ──


// Receivers drop a listMessage without the biz wrapper; upstream 7.3.0 sends this
// node for every list type, including PRODUCT_LIST.
const buildListBizNode = (): BinaryNode => ({
	tag: 'biz',
	attrs: {},
	content: [{ tag: 'list', attrs: { type: 'product_list', v: '2' } }]
})

export async function sendProductList(
        sock: FurinaSocket,
        jid: string,
        opts: FurinaProductListOptions,
        extra: MessageRelayOptions = {}
): Promise<WAMessage> {
        assert(opts.sections.length > 0, 'product-list butuh minimal 1 section')
        // Receiver hanya menampilkan thumbnail produk di bubble kalau ProductListInfo.headerImage
        // diisi (productId + jpegThumbnail); tanpa itu cuma muncul jumlah item.
        const headerImage = opts.headerImage
                ? {
                        productId: opts.headerImage.productId ?? opts.sections[0]?.productIds?.[0],
                        jpegThumbnail: opts.headerImage.jpegThumbnail ? new Uint8Array(opts.headerImage.jpegThumbnail) : undefined,
                }
                : undefined
        return sock.relayMessage(
                jid,
                {
                        listMessage: {
                                listType: 2, // PRODUCT_LIST
                                title: opts.title,
                                description: opts.text ?? '',
                                buttonText: opts.buttonText ?? 'Lihat Produk',
                                footerText: opts.footer ?? '',
                                productListInfo: {
                                        businessOwnerJid: opts.businessOwnerJid ?? undefined,
                                        ...(headerImage ? { headerImage } : {}),
                                        productSections: opts.sections.map((sec) => ({ title: sec.title, products: sec.productIds.map((productId) => ({ productId })) })),
                                },
                        },
                },
                {
                        ...extra,
                        additionalNodes: [buildListBizNode(), ...(extra.additionalNodes ?? [])],
                }
        )
}

export * from './types'
export * from './button-builders'
