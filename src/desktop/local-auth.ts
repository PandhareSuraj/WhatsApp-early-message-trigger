import { createHash } from 'node:crypto'
import { readdir } from 'node:fs/promises'
import { BufferJSON, initAuthCreds, proto, type SignalDataTypeMap, type SignalKeyStore } from 'baileys'
import type { PersistentAuthState } from '../whatsapp/authentication.js'
import type { PrivateFiles } from './private-files.js'

const encode = (value: unknown) => Buffer.from(JSON.stringify(value, BufferJSON.replacer))
const decode = (bytes: Buffer) => JSON.parse(bytes.toString('utf8'), BufferJSON.reviver)
type Category = keyof SignalDataTypeMap
const record = (type: Category, id: string) =>
	'key-' + createHash('sha256').update(JSON.stringify([type, id])).digest('hex')

function restore<T extends Category>(type: T, value: SignalDataTypeMap[T]): SignalDataTypeMap[T] {
	return type === 'app-state-sync-key'
		? proto.Message.AppStateSyncKeyData.fromObject(value as object) as unknown as SignalDataTypeMap[T]
		: value
}

// Use Baileys' supported AuthenticationState interface. Never write plaintext
// creds, Signal state, JIDs or phone numbers to the portable session directory.
export async function loadLocalAuth(files: PrivateFiles): Promise<PersistentAuthState> {
	const stored = await files.read('creds')
	const creds = stored ? decode(stored) : initAuthCreds()
	let queue = Promise.resolve()
	function serialize(work: () => Promise<void>) {
		const task = queue.then(work)
		queue = task.catch(() => undefined)
		return task
	}
	const keyNames = async () => (await readdir(files.directory)).filter(f => /^key-[a-f0-9]{64}\.bin$/.test(f))
	const keys: SignalKeyStore = {
		async get<T extends Category>(type: T, ids: string[]) {
			await queue
			const result: Record<string, SignalDataTypeMap[T]> = Object.create(null)
			await Promise.all(ids.map(async id => {
				const bytes = await files.read(record(type, id))
				if (bytes) result[id] = restore(type, decode(bytes).value)
			}))
			return result
		},
		set(data) {
			const writes: Array<[string, Buffer | undefined]> = []
			for (const type of Object.keys(data) as Category[]) {
				for (const [id, value] of Object.entries(data[type] ?? {})) {
					writes.push([record(type, id), value == null ? undefined : encode({ type, id, value })])
				}
			}
			return serialize(async () => {
				for (const [name, value] of writes) if (value) await files.write(name, value)
				for (const [name, value] of writes) if (!value) await files.remove(name)
			})
		},
		clear: () => serialize(async () => {
			for (const name of await keyNames()) await files.remove(name.slice(0, -4))
		}),
		async *list<T extends Category>(type: T) {
			await queue
			for (const name of await keyNames()) {
				const bytes = await files.read(name.slice(0, -4))
				if (!bytes) continue
				const item = decode(bytes)
				if (item.type === type) yield [item.id as string, restore(type, item.value)] as const
			}
		},
		async *listIds(type) {
			for await (const [id] of keys.list!(type)) yield id
		}
	}
	return { state: { creds, keys }, saveCreds: () => files.write('creds', encode(creds)) }
}
