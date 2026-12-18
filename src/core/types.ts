export type DetectionMode = 'standard' | 'experimental'

export interface DetectionTimestamps {
	t0Receive?: bigint
	t1Classified?: bigint
	t2SenderVerified: bigint
	t3TriggerDispatch?: bigint
	t4ActionStart?: bigint
	t5StandardEvent?: bigint
	t6RendererReceived?: bigint
	t7PresentationEstimated?: bigint
}

export interface DetectionEvent {
	messageId: string
	verifiedSender: string
	detectionMode: DetectionMode
	receivedAt: bigint
	detectedAt: bigint
	timestamps: DetectionTimestamps
}

export interface TriggerResult {
	action: string
	startedAt: bigint
	completedAt?: bigint
	error?: Error
}
