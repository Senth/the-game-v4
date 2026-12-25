import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { RegistrationQr } from "@/components/admin/registration-qr"
import { TeamsList } from "@/components/admin/teams-list"
import { registrationQr } from "@/components/team-qr"
import { requireAdmin } from "@/lib/auth/guards"
import { getSeason } from "@/lib/db/seasons"
import { listSeasonTeams } from "@/lib/db/teams"
import { adminTeamRows } from "@/lib/domain/admin-teams"
import { buildFixture } from "@/scripts/fixture"
import TeamsPage from "./page"

vi.mock("@/lib/auth/guards", () => ({ requireAdmin: vi.fn() }))
vi.mock("@/lib/db/seasons", () => ({ getSeason: vi.fn() }))
vi.mock("@/lib/db/teams", () => ({ listSeasonTeams: vi.fn() }))
vi.mock("@/app/admin/team-actions", () => ({ createTeamAction: vi.fn() }))
vi.mock("@/components/team-qr", () => ({ registrationQr: vi.fn() }))

const now = new Date("2026-10-11T17:00:00Z")
const { season, teams } = buildFixture(now)
const storedTeams = teams.map((team) => ({ ...team, passwordHash: "secret-password-hash" }))
const props = { params: Promise.resolve({ seasonId: season._id }), searchParams: Promise.resolve({}) }
const qr = { url: "https://game.example/register", svg: "<svg></svg>" }

beforeEach(() => {
	vi.clearAllMocks()
	vi.useFakeTimers()
	vi.setSystemTime(now)
	vi.mocked(getSeason).mockResolvedValue(season)
	vi.mocked(listSeasonTeams).mockResolvedValue(storedTeams)
	vi.mocked(registrationQr).mockResolvedValue(qr)
})
afterEach(() => vi.useRealTimers())

it("guards before loading any season or team data", async () => {
	vi.mocked(requireAdmin).mockRejectedValueOnce(new Error("Unauthorized"))
	await expect(TeamsPage(props)).rejects.toThrow("Unauthorized")
	expect(getSeason).not.toHaveBeenCalled()
	expect(listSeasonTeams).not.toHaveBeenCalled()
	expect(registrationQr).not.toHaveBeenCalled()
})

it("returns 404 for a missing season without loading teams", async () => {
	vi.mocked(getSeason).mockResolvedValueOnce(null)
	await expect(TeamsPage(props)).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" })
	expect(listSeasonTeams).not.toHaveBeenCalled()
	expect(registrationQr).not.toHaveBeenCalled()
})

it("loads season-scoped teams and passes only derived rows at the current time to the client", async () => {
	const page = await TeamsPage(props)
	const element = page.props.children[1]
	expect(getSeason).toHaveBeenCalledWith(season._id)
	expect(listSeasonTeams).toHaveBeenCalledWith(season._id)
	expect(element.type).toBe(TeamsList)
	expect(element.props).toEqual({ seasonId: season._id, rows: adminTeamRows(season, teams, now) })
	expect(element.props.rows).toHaveLength(10)
	expect(JSON.stringify(element.props)).not.toContain("passwordHash")
	expect(JSON.stringify(element.props)).not.toContain("secret-password-hash")
})

it.each([undefined, 3])("shows the desktop Teams heading and passes registration revision %s", async (revision) => {
	vi.mocked(getSeason).mockResolvedValueOnce({ ...season, registrationRevision: revision })
	const page = await TeamsPage(props)
	const [heading, registration] = page.props.children[0].props.children
	expect(heading.type).toBe("h2")
	expect(heading.props.children).toBe("Teams")
	expect(heading.props.className.split(" ")).toEqual(
		expect.arrayContaining(["hidden", "lg:block", "font-head", "text-2xl", "text-head"]),
	)
	expect(registrationQr).toHaveBeenCalledOnce()
	expect(registration.type).toBe(RegistrationQr)
	expect(registration.props).toEqual({
		seasonId: season._id,
		title: season.title,
		start: season.start,
		end: season.end,
		registrationSnapshot: { registrationOpen: season.registrationOpen, registrationRevision: revision ?? 0 },
		now: now.getTime(),
		qr,
	})
})
