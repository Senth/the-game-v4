"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { resetSeasonAction } from "@/app/admin/live-actions"
import { labelClass } from "@/components/auth-form"
import { seasonStatus } from "@/lib/domain/admin-seasons"
import { defaultPlaceRadius } from "@/lib/domain/location"
import type { Season } from "@/lib/domain/schemas"
import { AutosaveDatetimeField } from "./autosave-datetime-field"
import { AutosaveNumberField } from "./autosave-number-field"
import { useAutosaveField } from "./autosave-provider"
import { AutosaveSwitch } from "./autosave-switch"
import { AutosaveInput, AutosaveTextField } from "./autosave-text-field"
import { ConfirmDialog, outlineClass } from "./confirm-dialog"
import { FinisherBonusRows } from "./finisher-bonus-rows"
import { MapAreaField } from "./map-area-field"
import { NewQuestPointsField } from "./new-quest-points-field"
import { RegistrationSwitch } from "./registration-switch"
import { useSeasonClock } from "./use-season-clock"

type Settings = Pick<
	Season,
	| "_id"
	| "title"
	| "start"
	| "end"
	| "lengthMinutes"
	| "defaultQuestPoints"
	| "placeRadius"
	| "mapArea"
	| "shuffleArcs"
	| "registrationOpen"
	| "finisherBonuses"
	| "finishers"
>

export function NewPlaceRadiusField({ serverValue }: { serverValue: number }) {
	const field = useAutosaveField<number>({ field: "placeRadius" }, serverValue)
	const helperValue = Number.isFinite(field.value) ? field.value : serverValue
	return (
		<AutosaveInput
			label="New place radius"
			type="number"
			inputMode="numeric"
			min={5}
			max={500}
			step={1}
			value={Number.isNaN(field.value) ? "" : field.value}
			suffix="m"
			helper={`New places start with ${helperValue} m. Existing places never change.`}
			onChange={(event) => field.onChange(event.target.value === "" ? Number.NaN : event.target.valueAsNumber)}
			onFocus={field.onFocus}
			onBlur={field.onBlur}
			failed={field.failed}
			error={field.error}
		/>
	)
}

function ResetGame({
	seasonId,
	status,
	teamCount,
}: {
	seasonId: string
	status: ReturnType<typeof seasonStatus>
	teamCount: number
}) {
	const router = useRouter()
	const [confirming, setConfirming] = useState(false)
	const [pending, setPending] = useState(false)
	const [error, setError] = useState<string | null>(null)

	async function reset() {
		if (pending) return
		setPending(true)
		setError(null)
		try {
			const result = await resetSeasonAction(seasonId)
			if (result.ok) {
				setConfirming(false)
				router.refresh()
			} else setError(result.error)
		} catch {
			setError("Not saved, retry")
		} finally {
			setPending(false)
		}
	}

	if (!confirming && status !== "live" && status !== "ended") return null
	return (
		<section className="border-t border-z1 pt-5">
			<h3 className={labelClass}>Reset game</h3>
			<button
				type="button"
				className={`${outlineClass} border-pace-3`}
				disabled={status !== "ended" || pending}
				onClick={() => {
					setError(null)
					setConfirming(true)
				}}
			>
				Reset game
			</button>
			<p className="mt-1.5 font-cond text-xs text-muted">
				{status === "live"
					? "End the game first."
					: "Every team goes back to 0 points and the game to not started. Teams and quests stay."}
			</p>
			<ConfirmDialog
				open={confirming}
				title="Reset the game?"
				body={
					teamCount > 1
						? `All ${teamCount} teams lose their points and quest history, and the start time is cleared. This can't be undone.`
						: teamCount === 1
							? "1 team loses its points and quest history, and the start time is cleared. This can't be undone."
							: "The start time is cleared. This can't be undone."
				}
				confirmLabel="Reset game"
				confirmTone="danger"
				pending={pending}
				closeOnConfirm={false}
				error={error}
				onConfirm={reset}
				onClose={() => setConfirming(false)}
			/>
		</section>
	)
}

export function SeasonSettings({
	season,
	teams,
	now,
}: {
	season: Settings
	teams: { _id: string; name: string }[]
	now: number
}) {
	const currentNow = useSeasonClock(now, season.start, season.end)
	const status = seasonStatus(season, new Date(currentNow))
	const started = status === "live" || status === "ended"
	return (
		<div className="space-y-5 px-4 py-5 lg:px-8 lg:py-6">
			<h2 className="font-head text-2xl text-head">Season settings</h2>
			<AutosaveTextField label="Title" target={{ field: "title" }} serverValue={season.title} />
			<AutosaveDatetimeField serverValue={season.start} end={season.end} status={status} />
			<AutosaveNumberField serverValue={season.lengthMinutes} readOnly={started} />
			<NewQuestPointsField serverValue={season.defaultQuestPoints} />
			<NewPlaceRadiusField serverValue={season.placeRadius ?? defaultPlaceRadius} />
			<MapAreaField serverValue={season.mapArea ?? null} />
			<AutosaveSwitch serverValue={season.shuffleArcs} started={started} />
			<RegistrationSwitch seasonId={season._id} serverValue={season.registrationOpen} />
			<FinisherBonusRows season={season} teams={teams} />
			<ResetGame seasonId={season._id} status={status} teamCount={teams.length} />
		</div>
	)
}
