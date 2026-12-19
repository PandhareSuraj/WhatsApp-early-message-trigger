import { readFile } from 'node:fs/promises'
import { dirname, isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

const positiveInteger = z.number().int().positive()

export const popupPositionSchema = z.object({
	displayId: z.number().int(),
	x: z.number().int().nonnegative(),
	y: z.number().int().nonnegative()
})
export type PopupPosition = z.infer<typeof popupPositionSchema>

export const configSchema = z
	.object({
		whatsapp: z.object({
			targetNumber: z.string().min(7).max(15),
			authDirectory: z.string().min(1).default('auth'),
			autoReconnect: z.boolean()
		}),
		detection: z.object({
			mode: z.enum(['standard', 'experimental']),
			ignoreOutgoing: z.literal(true),
			ignoreHistory: z.literal(true),
			preventDuplicates: z.boolean(),
			duplicateTtlMs: positiveInteger.max(86_400_000),
			duplicateMaxEntries: positiveInteger.max(1_000_000),
			allowGroups: z.boolean().default(false),
			allowBroadcasts: z.boolean().default(false)
		}),
		trigger: z.object({
			type: z.enum(['text', 'windows-toast', 'image', 'click', 'sound', 'local-event', 'api', 'custom']),
			text: z.string().min(1).max(1000),
			imagePath: z.string().min(1),
			soundPath: z.string().min(1),
			maxImageBytes: positiveInteger.max(1024),
			popupDurationMs: positiveInteger.max(60_000),
			popupPosition: popupPositionSchema.optional(),
			clickPosition: popupPositionSchema.optional(),
			apiEndpoint: z.url().optional()
		}),
		performance: z.object({
			enabled: z.boolean(),
			exportCsv: z.boolean(),
			logDirectory: z.string().min(1)
		}),
		reconnect: z.object({
			initialDelayMs: positiveInteger.max(60_000),
			maxDelayMs: positiveInteger.max(300_000),
			multiplier: z.number().min(1).max(10),
			jitterRatio: z.number().min(0).max(1)
		})
	})
	.superRefine((value, context) => {
		if (value.trigger.type === 'click' && !value.trigger.clickPosition) {
			context.addIssue({ code: 'custom', path: ['trigger', 'clickPosition'], message: 'Choose a screen and click coordinates' })
		}
		if (value.reconnect.maxDelayMs < value.reconnect.initialDelayMs) {
			context.addIssue({
				code: 'custom',
				path: ['reconnect', 'maxDelayMs'],
				message: 'maxDelayMs must be greater than or equal to initialDelayMs'
			})
		}

		if (value.trigger.type === 'api' && !value.trigger.apiEndpoint) {
			context.addIssue({
				code: 'custom',
				path: ['trigger', 'apiEndpoint'],
				message: 'apiEndpoint is required for the api trigger'
			})
		}
	})

export type AppConfig = z.infer<typeof configSchema>

export interface LoadedConfig {
	config: AppConfig
	configPath: string
	baseDirectory: string
}

export const normalizePhoneNumber = (input: string): string => {
	const normalized = input.trim().replace(/^\+/, '').replace(/[\s()-]/g, '')
	if (!/^\d{7,15}$/.test(normalized)) {
		throw new Error('Phone number must contain 7 to 15 digits after normalization')
	}

	return normalized
}

export const resolveConfigPath = (baseDirectory: string, value: string): string =>
	isAbsolute(value) ? value : resolve(baseDirectory, value)

export const loadConfig = async (path = resolve(process.cwd(), 'config.json')): Promise<LoadedConfig> => {
	let contents: string
	try {
		contents = await readFile(path, 'utf8')
	} catch (error) {
		throw new Error(`Unable to read configuration at ${path}`, { cause: error })
	}

	let raw: unknown
	try {
		raw = JSON.parse(contents)
	} catch (error) {
		throw new Error(`Configuration is not valid JSON: ${path}`, { cause: error })
	}

	const config = configSchema.parse(raw)
	config.whatsapp.targetNumber = normalizePhoneNumber(config.whatsapp.targetNumber)
	return { config, configPath: path, baseDirectory: dirname(path) }
}

export const projectDirectory = resolve(dirname(fileURLToPath(import.meta.url)), import.meta.url.endsWith('.ts') ? '..' : '../..')
