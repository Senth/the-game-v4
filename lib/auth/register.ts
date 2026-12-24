import { MongoServerError } from "mongodb"
import { NotFoundError } from "@/lib/db/collections"
import { getSeason, listSeasons } from "@/lib/db/seasons"
import { withSeasonStructure } from "@/lib/db/structural-writes"
import { createTeam } from "@/lib/db/teams"
import { buildQuestOrder, registrationSeason } from "@/lib/domain/game"
import type { Season, Team } from "@/lib/domain/schemas"
import { boardChannel, publish, seasonChannel } from "@/lib/events/bus"
import { hashPassword } from "./password"

type CreateTeamResult = { ok: true; team: Team } | { ok: false; error: "invalid-name" | "invalid-password" | "taken" }

export type RegisterResult = CreateTeamResult | { ok: false; error: "closed" }

export function passwordError(password: string) {
	return password.length < 4 ? "invalid-password" : null
}

function credentialsError(name: string, password: string) {
	if (name.trim().length < 1 || name.trim().length > 30) return "invalid-name"
	return passwordError(password)
}

export async function registerTeam(name: string, password: string, now = new Date()): Promise<RegisterResult> {
	const error = credentialsError(name, password)
	if (error) return { ok: false, error }
	const season = registrationSeason(await listSeasons(), now)
	if (!season) return { ok: false, error: "closed" }
	return createSeasonTeam(season, name, password, now)
}

export async function createSeasonTeam(
	season: Season,
	name: string,
	password: string,
	now: Date,
): Promise<CreateTeamResult> {
	const error = credentialsError(name, password)
	if (error) return { ok: false, error }
	try {
		const passwordHash = await hashPassword(password)
		const team = await withSeasonStructure(season._id, async () => {
			const current = await getSeason(season._id)
			if (!current) throw new NotFoundError(`Season ${season._id} not found`)
			const started = current.start && current.start <= now
			return createTeam({
				name: name.trim(),
				passwordHash,
				seasonId: season._id,
				questOrder: started ? buildQuestOrder(current) : [],
				...(started ? { reachedAt: now } : {}),
				questIndex: 0,
				score: 0,
				completed: false,
				progress: [],
			})
		})
		publish(seasonChannel(season._id))
		publish(boardChannel)
		return { ok: true, team }
	} catch (error) {
		if (error instanceof MongoServerError && error.code === 11000) return { ok: false, error: "taken" }
		throw error
	}
}
