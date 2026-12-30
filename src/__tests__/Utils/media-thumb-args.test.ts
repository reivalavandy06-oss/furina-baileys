import { buildVideoThumbArgs } from '../../Utils/messages-media'

const SIZE = { width: 320, height: 240 }

describe('buildVideoThumbArgs', () => {
	it('restricts local thumbnails to the file protocol and whitelisted formats', () => {
		const args = buildVideoThumbArgs('/tmp/clip.mp4', '/tmp/thumb.jpg', '00:00:01', SIZE)

		expect(args).toContain('-nostdin')
		expect(args.slice(args.indexOf('-protocol_whitelist'), args.indexOf('-protocol_whitelist') + 2)).toEqual([
			'-protocol_whitelist',
			'file'
		])
		const formatWhitelist = args[args.indexOf('-format_whitelist') + 1]
		expect(formatWhitelist).toContain('mp4')
		expect(formatWhitelist).toContain('matroska')
		expect(formatWhitelist).not.toContain('playlist')
		expect(args).toContain('file:/tmp/clip.mp4')
		expect(args.slice(-1)).toEqual(['/tmp/thumb.jpg'])
	})

	it('allows only http protocols for link thumbnails', () => {
		const link = 'https://media.example/video.mp4'
		const args = buildVideoThumbArgs(link, '/tmp/thumb.jpg', '00:00:01', SIZE)

		expect(args.slice(args.indexOf('-protocol_whitelist'), args.indexOf('-protocol_whitelist') + 2)).toEqual([
			'-protocol_whitelist',
			'http,https,tcp,tls'
		])
		expect(args).toContain(link)
		expect(args).not.toContain(`file:${link}`)
	})

	it('keeps the scaling and single-frame options', () => {
		const args = buildVideoThumbArgs('/tmp/clip.mp4', '/tmp/thumb.jpg', '00:00:01', SIZE)

		expect(args.slice(args.indexOf('-vf'), args.indexOf('-vf') + 2)).toEqual(['-vf', 'scale=320:-1'])
		expect(args.slice(args.indexOf('-vframes'), args.indexOf('-vframes') + 2)).toEqual(['-vframes', '1'])
	})

	it('keeps a file: path unchanged', () => {
		const args = buildVideoThumbArgs('file:/tmp/clip.mp4', '/tmp/thumb.jpg', '00:00:01', SIZE)

		expect(args).toContain('file:/tmp/clip.mp4')
	})
})
