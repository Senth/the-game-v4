import { releaseAsset } from "@/lib/assets/release"
import type { StructuralEdit } from "@/lib/domain/game"
import { boardChannel, publish, seasonChannel } from "@/lib/events/bus"
import { collections } from "./collections"
import { editSeasonTeamOrders } from "./teams"

export type PendingStructure = { target: string; edit: StructuralEdit | null; assetPaths: string[] }

const cache = globalThis as typeof globalThis & { theGameStructure?: Map<string | symbol, Promise<void>> }
cache.theGameStructure ??= new Map()
const writes = cache.theGameStructure
const seasonWindows = Symbol.for("theGameSeasonWindows")

export function withSeasonStructure<T>(seasonId: string, work: () => Promise<T>): Promise<T> {
	return withSeasonWrite(seasonId, work)
}

export function withSeasonWindows<T>(work: () => Promise<T>): Promise<T> {
	return withSeasonWrite(seasonWindows, work)
}

async function withSeasonWrite<T>(key: string | symbol, work: () => Promise<T>): Promise<T> {
	const previous = writes.get(key)
	const next = Promise.withResolvers<void>()
	writes.set(key, next.promise)
	await previous
	try {
		return await work()
	} finally {
		next.resolve()
		if (writes.get(key) === next.promise) writes.delete(key)
	}
}

export async function finishSeasonStructure(seasonId: string) {
	const { seasons } = await collections()
	const pending = (await seasons.findOne({ _id: seasonId }))?.pendingStructure
	if (!pending) return null
	try {
		const affected = pending.edit ? await editSeasonTeamOrders(seasonId, pending.edit) : []
		for (const assetPath of pending.assetPaths) {
			await releaseAsset(assetPath).catch((error) => console.error("Failed to release asset", assetPath, error))
		}
		await seasons.updateOne({ _id: seasonId }, { $unset: { pendingStructure: "" } })
		return { ...pending, affected }
	} finally {
		publish(seasonChannel(seasonId))
		publish(boardChannel)
	}
}
