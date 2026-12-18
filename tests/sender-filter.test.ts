import type { WAMessageKey } from 'baileys'
import { describe, expect, it } from 'vitest'
import { SenderFilter } from '../src/detectors/sender-filter.js'

const target = '12025550123'
const mapping = new Map([['123456789@lid', `${target}@s.whatsapp.net`]])
const filter = new SenderFilter({ targetNumber: target }, { getPNForLID: async lid => mapping.get(lid) ?? null })
const key = (remoteJid: string, overrides: Partial<WAMessageKey> = {}): WAMessageKey => ({
	id: 'message-1',
	fromMe: false,
	remoteJid,
	...overrides
})

describe('sender filter', () => {
	it('accepts the configured PN JID', async () => {
		expect((await filter.verify(key(`${target}@s.whatsapp.net`)))?.pnJid).toBe(`${target}@s.whatsapp.net`)
	})

	it('accepts a LID only through a confirmed mapping', async () => {
		expect((await filter.verify(key('123456789@lid')))?.normalizedNumber).toBe(target)
		expect(await filter.verify(key('unresolved@lid'))).toBeUndefined()
	})

	it.each([
		key('12025550124@s.whatsapp.net'),
		key(`${target}@s.whatsapp.net`, { fromMe: true }),
		key('status@broadcast', { participant: `${target}@s.whatsapp.net` }),
		key('123@g.us', { participant: `${target}@s.whatsapp.net` }),
		key('newsletter@newsletter')
	])('rejects outgoing or unrelated identity %#', async candidate => {
		expect(await filter.verify(candidate)).toBeUndefined()
	})
})
