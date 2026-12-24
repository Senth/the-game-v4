import { Children, isValidElement, type ReactElement, type ReactNode } from "react"
import { beforeEach, expect, it, vi } from "vitest"
import { resetSeasonAction } from "@/app/admin/live-actions"
import type { ConfirmDialog } from "./confirm-dialog"
import { SeasonSettings } from "./season-settings"
import { useSeasonClock } from "./use-season-clock"

const hooks = vi.hoisted(() => ({
	states: [] as unknown[],
	cursor: 0,
	refresh: vi.fn(),
}))
vi.mock("react", async (importOriginal) => ({
	...(await importOriginal<typeof import("react")>()),
	useState: (initial: unknown) => {
		const index = hooks.cursor++
		if (!(index in hooks.states)) hooks.states[index] = initial
		return [
			hooks.states[index],
			(value: unknown) => {
				hooks.states[index] = value
			},
		]
	},
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: hooks.refresh }) }))
vi.mock("@/app/admin/live-actions", () => ({ resetSeasonAction: vi.fn() }))
vi.mock("./use-season-clock", () => ({ useSeasonClock: vi.fn() }))

const now = new Date("2026-10-24T16:00:00Z").getTime()
type Status = "unscheduled" | "upcoming" | "live" | "ended"
type ResetProps = { seasonId: string; status: Status; teamCount: number }
type ButtonProps = { children: ReactNode; className: string; disabled?: boolean; onClick: () => void }
type DialogProps = Parameters<typeof ConfirmDialog>[0]

function resetSection(status: Status, teamCount = 10): ReactNode {
	hooks.cursor = 0
	const start = status === "unscheduled" ? null : new Date(now + (status === "upcoming" ? 60_000 : -60_000))
	const end = status === "live" ? new Date(now + 3_600_000) : status === "ended" ? new Date(now - 1) : null
	const settings = SeasonSettings({
		season: {
			_id: "season-1",
			title: "Cipher Night",
			start,
			end,
			lengthMinutes: 60,
			defaultQuestPoints: null,
			placeRadius: 40,
			mapArea: null,
			shuffleArcs: false,
			registrationOpen: false,
			finisherBonuses: [],
			finishers: [],
		},
		teams: Array.from({ length: teamCount }, (_, index) => ({ _id: `team-${index + 1}`, name: `Team ${index + 1}` })),
		now,
	})
	const reset = Children.toArray(settings.props.children).at(-1)
	if (!isValidElement(reset) || typeof reset.type !== "function") throw new Error("Missing reset section")
	return (reset.type as (props: ResetProps) => ReactNode)(reset.props as ResetProps)
}

function view(status: Status, teamCount = 10) {
	const section = resetSection(status, teamCount)
	if (!isValidElement<{ children: ReactNode }>(section)) return null
	const children = Children.toArray(section.props.children)
	return {
		button: children[1] as ReactElement<ButtonProps>,
		helper: children[2] as ReactElement<{ children: ReactNode }>,
		dialog: children[3] as ReactElement<DialogProps>,
	}
}

beforeEach(() => {
	hooks.states.length = 0
	hooks.cursor = 0
	vi.clearAllMocks()
	vi.mocked(useSeasonClock).mockReturnValue(now)
	vi.mocked(resetSeasonAction).mockResolvedValue({ ok: true })
})

it.each(["unscheduled", "upcoming"] as const)("hides reset while %s", (status) => {
	expect(resetSection(status)).toBeNull()
})

it("shows disabled live and enabled ended reset with exact helper copy", () => {
	const live = view("live")
	expect(live?.button.props.disabled).toBe(true)
	expect(live?.button.props.className).toContain("border-pace-3")
	expect(live?.button.props.className).not.toContain("w-full")
	expect(live?.helper.props.children).toBe("End the game first.")
	const ended = view("ended")
	expect(ended?.button.props.disabled).toBe(false)
	expect(ended?.helper.props.children).toBe(
		"Every team goes back to 0 points and the game to not started. Teams and quests stay.",
	)
})

it.each([
	[10, "All 10 teams lose their points and quest history, and the start time is cleared. This can't be undone."],
	[1, "1 team loses its points and quest history, and the start time is cleared. This can't be undone."],
	[0, "The start time is cleared. This can't be undone."],
])("builds reset confirmation for %i teams", (teamCount, body) => {
	const dialog = view("ended", teamCount)?.dialog.props
	expect(dialog).toMatchObject({
		open: false,
		title: "Reset the game?",
		body,
		confirmLabel: "Reset game",
		confirmTone: "danger",
		closeOnConfirm: false,
	})
})

it("opens and cancels without resetting", () => {
	view("ended")?.button.props.onClick()
	expect(view("ended")?.dialog.props.open).toBe(true)
	view("ended")?.dialog.props.onClose()
	expect(view("ended")?.dialog.props.open).toBe(false)
	expect(resetSeasonAction).not.toHaveBeenCalled()
})

it("keeps refusal and network errors in open dialog", async () => {
	vi.mocked(resetSeasonAction).mockResolvedValueOnce({
		ok: false,
		error: "Registration is already open for another season",
	})
	view("ended")?.button.props.onClick()
	await view("ended")?.dialog.props.onConfirm()
	expect(view("ended")?.dialog.props).toMatchObject({
		open: true,
		error: "Registration is already open for another season",
	})

	vi.mocked(resetSeasonAction).mockRejectedValueOnce(new Error("offline"))
	await view("ended")?.dialog.props.onConfirm()
	expect(view("ended")?.dialog.props).toMatchObject({ open: true, error: "Not saved, retry" })
})

it("disables confirmation while reset runs, refreshes after success, and removes reset after cleared schedule", async () => {
	let resolve!: (result: { ok: true }) => void
	vi.mocked(resetSeasonAction).mockReturnValueOnce(
		new Promise((done) => {
			resolve = done
		}),
	)
	view("ended")?.button.props.onClick()
	const confirmation = view("ended")?.dialog.props.onConfirm()
	expect(view("ended")?.dialog.props.pending).toBe(true)
	expect(view("unscheduled")?.dialog.props).toMatchObject({ open: true, pending: true })
	resolve({ ok: true })
	await confirmation
	expect(hooks.refresh).toHaveBeenCalledOnce()
	expect(view("ended")?.dialog.props.open).toBe(false)
	expect(resetSection("unscheduled")).toBeNull()
})
