import { jest } from '@jest/globals'
import { EventEmitter } from 'node:events'
import logger from '../../Utils/logger'
import { makeEventBuffer } from '../../Utils/event-buffer'
import type { BinaryNode } from '../../WABinary'

const query = jest.fn<(node: BinaryNode) => Promise<BinaryNode>>()

jest.unstable_mockModule('../../Socket/business', () => ({
	makeBusinessSocket: () => ({
		authState: { creds: { me: { id: '15550000001:1@s.whatsapp.net', name: 'Test User' } }, keys: {} },
		ev: makeEventBuffer(logger),
		ws: new EventEmitter(),
		query,
		upsertMessage: jest.fn(),
		groupMetadata: jest.fn()
	})
}))

const { DEFAULT_CONNECTION_CONFIG } = await import('../../Defaults')
const { makeCommunitiesSocket, extractCommunityMetadata } = await import('../../Socket/communities')

const COMMUNITY = '120363000000000001@g.us'
const LID = '200000000000002@lid'
const PN = '15550000002@s.whatsapp.net'

const iqResult = (request: BinaryNode, content: BinaryNode[]): BinaryNode => ({
	tag: 'iq',
	attrs: { ...(request.attrs.id ? { id: request.attrs.id } : {}), type: 'result' },
	content
})

const lastQuery = () => query.mock.calls[query.mock.calls.length - 1]![0]

describe('community queries', () => {
	beforeEach(() => {
		query.mockReset()
		query.mockImplementation(async request => iqResult(request, []))
	})

	it('communityLeave sends <linked_groups parent_group_jid> inside <leave>', async () => {
		const sock = makeCommunitiesSocket(DEFAULT_CONNECTION_CONFIG)
		await sock.communityLeave(COMMUNITY)

		const req = lastQuery()
		expect(req.attrs).toMatchObject({ to: '@g.us', type: 'set', xmlns: 'w:g2' })
		expect(req.content).toEqual([
			{ tag: 'leave', attrs: {}, content: [{ tag: 'linked_groups', attrs: { parent_group_jid: COMMUNITY } }] }
		])
	})

	it('communityJoinApprovalMode sends <group_join> inside <membership_approval_mode>', async () => {
		const sock = makeCommunitiesSocket(DEFAULT_CONNECTION_CONFIG)
		await sock.communityJoinApprovalMode(COMMUNITY, 'on')

		expect(lastQuery().attrs).toMatchObject({ to: COMMUNITY, type: 'set', xmlns: 'w:g2' })
		expect(lastQuery().content).toEqual([
			{ tag: 'membership_approval_mode', attrs: {}, content: [{ tag: 'group_join', attrs: { state: 'on' } }] }
		])
	})

	it.each(['group', 'membership_approval_request'] as const)(
		'communityAcceptInvite reads jid from <%s> response',
		async responseTag => {
			query.mockImplementation(async request =>
				iqResult(request, [{ tag: responseTag, attrs: { jid: COMMUNITY } }])
			)
			const sock = makeCommunitiesSocket(DEFAULT_CONNECTION_CONFIG)

			await expect(sock.communityAcceptInvite('INVITE_CODE')).resolves.toBe(COMMUNITY)
		}
	)

	it.each(['promote', 'demote'] as const)(
		'communityParticipantsUpdate wraps %s in <admin> and parses phoneNumber',
		async action => {
			query.mockImplementation(async request =>
				iqResult(request, [
					{
						tag: 'admin',
						attrs: {},
						content: [{ tag: 'participant', attrs: { jid: LID, phone_number: PN, type: 'admin' } }]
					}
				])
			)
			const sock = makeCommunitiesSocket(DEFAULT_CONNECTION_CONFIG)

			const res = await sock.communityParticipantsUpdate(COMMUNITY, [LID], action)

			expect(lastQuery().content).toEqual([
				{ tag: 'admin', attrs: {}, content: [{ tag: action, attrs: {}, content: [{ tag: 'participant', attrs: { jid: LID } }] }] }
			])
			expect(res).toEqual([expect.objectContaining({ status: '200', jid: LID, phoneNumber: PN })])
		}
	)

	it('communityParticipantsUpdate keeps the plain node for add/remove', async () => {
		query.mockImplementation(async request =>
			iqResult(request, [{ tag: 'add', attrs: {}, content: [{ tag: 'participant', attrs: { jid: LID, error: '403' } }] }])
		)
		const sock = makeCommunitiesSocket(DEFAULT_CONNECTION_CONFIG)

		const res = await sock.communityParticipantsUpdate(COMMUNITY, [LID], 'add')

		expect(lastQuery().content).toEqual([
			{ tag: 'add', attrs: {}, content: [{ tag: 'participant', attrs: { jid: LID } }] }
		])
		expect(res).toEqual([expect.objectContaining({ status: '403', jid: LID })])
	})
})

describe('extractCommunityMetadata (GraphQL-era fields)', () => {
	const node = (content: BinaryNode[], attrs: BinaryNode['attrs'] = {}): BinaryNode => ({
		tag: 'community',
		attrs: { id: '120363000000000001', subject: 'Test', creation: '1700000000', ...attrs },
		content
	})
	const result = (content: BinaryNode[], attrs: BinaryNode['attrs'] = {}) => ({
		tag: 'iq',
		attrs: { type: 'result' },
		content: [node(content, attrs)]
	})

	it('reads addressing_mode from the community attributes', () => {
		expect(extractCommunityMetadata(result([], { addressing_mode: 'lid' })).addressingMode).toBe('lid')
		expect(extractCommunityMetadata(result([], { addressing_mode: 'pn' })).addressingMode).toBe('pn')
	})

	it('treats default_sub_group as the community announcement group', () => {
		expect(extractCommunityMetadata(result([{ tag: 'default_sub_group', attrs: {} }])).isCommunityAnnounce).toBe(true)
	})

	it('fills lid/phoneNumber/username on participants', () => {
		const meta = extractCommunityMetadata(
			result([
				{
					tag: 'participant',
					attrs: { jid: LID, phone_number: PN, participant_username: 'vanzz', type: 'admin' }
				},
				{ tag: 'participant', attrs: { jid: PN, lid: LID, username: 'other' } }
			])
		)

		expect(meta.participants[0]).toMatchObject({
			id: LID,
			phoneNumber: PN,
			username: 'vanzz',
			admin: 'admin'
		})
		expect(meta.participants[1]).toMatchObject({ id: PN, lid: LID, phoneNumber: undefined })
	})
})
