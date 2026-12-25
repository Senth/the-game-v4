import { sealData } from "iron-session"
import { useSelectedLayoutSegment, useSelectedLayoutSegments } from "next/navigation"
import { NextRequest } from "next/server"
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, expect, it, vi } from "vitest"
import { requireAdmin } from "@/lib/auth/guards"
import { sessionOptions } from "@/lib/auth/session"
import { getSeason, listSeasons } from "@/lib/db/seasons"
import { listSeasonTeams } from "@/lib/db/teams"
import { proxy } from "@/proxy"
import { buildFixture } from "@/scripts/fixture"
import SeasonLayout from "./layout"
import SeasonPage from "./page"
import QuestPage from "./quests/[questId]/page"
import SettingsPage from "./settings/page"
import TeamsPage from "./teams/page"

vi.mock("@/lib/auth/guards", () => ({ requireAdmin: vi.fn() }))
vi.mock("@/lib/db/seasons", () => ({ getSeason: vi.fn(), listSeasons: vi.fn() }))
vi.mock("@/lib/db/teams", () => ({
	listTeams: vi.fn(async () => []),
	listSeasonTeams: vi.fn(async () => []),
}))
vi.mock("@/app/admin/team-actions", () => ({ createTeamAction: vi.fn() }))
vi.mock("@/app/admin/actions", () => ({ createSeasonAction: vi.fn() }))
vi.mock("@/app/admin/live-actions", () => ({ startSeasonNow: vi.fn(), shiftSeasonEnd: vi.fn(), endSeason: vi.fn() }))
vi.mock("@/components/team-qr", () => ({
	registrationQr: async () => ({ url: "https://game.example/register", svg: "<svg></svg>" }),
}))
vi.mock("next/navigation", async (importOriginal) => ({
	...(await importOriginal<typeof import("next/navigation")>()),
	useSelectedLayoutSegment: vi.fn(),
	useSelectedLayoutSegments: vi.fn(() => []),
	useRouter: () => ({ refresh: vi.fn() }),
}))

const fixture = buildFixture(new Date("2026-10-11T17:00:00Z"))
const season = { ...fixture.season, start: null, end: null }
const other = { ...season, _id: "other", title: "Other hunt" }
const settingsProps = { params: Promise.resolve({ seasonId: season._id }), searchParams: Promise.resolve({}) }

beforeEach(() => {
	vi.clearAllMocks()
	vi.mocked(requireAdmin).mockReset().mockResolvedValue({ _id: "admin", name: "admin", passwordHash: "hash" })
	vi.mocked(getSeason).mockResolvedValue(season)
	vi.mocked(listSeasons).mockResolvedValue([other, season])
	vi.mocked(listSeasonTeams).mockResolvedValue(fixture.teams)
	vi.mocked(useSelectedLayoutSegment).mockReturnValue(null)
	vi.mocked(useSelectedLayoutSegments).mockReturnValue([])
})

it.each([
	["SeasonPage", SeasonPage],
	["TeamsPage", TeamsPage],
	["SettingsPage", SettingsPage],
] as const)("rejects %s when its page guard denies access", async (_name, Page) => {
	vi.mocked(requireAdmin).mockRejectedValueOnce(new Error("Unauthorized"))
	await expect(Promise.resolve().then(() => Page(settingsProps))).rejects.toThrow("Unauthorized")
	expect(requireAdmin).toHaveBeenCalledOnce()
	expect(getSeason).not.toHaveBeenCalled()
})

it("requires admin access before reading season or team data", async () => {
	vi.mocked(requireAdmin).mockRejectedValueOnce(new Error("Unauthorized"))
	await expect(
		SeasonLayout({ children: <p>Quests</p>, params: Promise.resolve({ seasonId: season._id }) }),
	).rejects.toThrow("Unauthorized")
	expect(getSeason).not.toHaveBeenCalled()
	expect(listSeasons).not.toHaveBeenCalled()
	expect(listSeasonTeams).not.toHaveBeenCalled()
})

it("returns the Next.js 404 interrupt for an unknown season", async () => {
	vi.mocked(getSeason).mockResolvedValue(null)
	await expect(
		SeasonLayout({ children: <p>Quests</p>, params: Promise.resolve({ seasonId: "unknown" }) }),
	).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" })
	expect(getSeason).toHaveBeenCalledWith("unknown")
	expect(listSeasons).not.toHaveBeenCalled()
	expect(listSeasonTeams).not.toHaveBeenCalled()
})

it("renders both frames with this season expanded, real team count, quiet preview and the quest tree", async () => {
	const html = renderToStaticMarkup(
		await SeasonLayout({
			children: await SeasonPage(settingsProps),
			params: Promise.resolve({ seasonId: season._id }),
		}),
	)
	expect(getSeason).toHaveBeenCalledWith(season._id)
	expect(listSeasonTeams).toHaveBeenCalledWith(season._id)
	expect(html).toContain(season.title)
	expect(html).toContain("▾")
	expect(html).toContain("▸")
	expect(html).toContain("ml-3 border-l border-z1")
	expect(html).toContain("Season settings")
	expect(html).toContain("<span>10</span>")
	expect(html).toContain(`href="/admin/seasons/${other._id}"`)
	expect(html).toContain('href="/admin"')
	expect(html).toContain("‹ Seasons")
	expect(html).not.toContain("Seasons /")
	expect(html.split("Not started")).toHaveLength(5)
	expect(html).toContain("Pick a quest in the tree.")
	expect(html).toContain("Player preview")
	expect(html).toContain("Open a quest or team to preview it.")
	expect(html).toContain('action="/logout" method="post"')
	expect(html).not.toMatch(/<iframe|<input/)
	expect(html.split("Backwards log")).toHaveLength(3)
	expect(html).toContain(`href="/admin/seasons/${season._id}/quests/${season.arcs[0]?.quests[0]?.id}"`)
	expect(html).toContain("+ Quest in Lighthouse")
	expect(html).not.toContain("Saved")
	expect(html).not.toContain("border-warn")
	expect(html).toContain("border-b px-1 font-cond border-z1")
	expect(html.split("Start now")).toHaveLength(3)
	expect(html).toContain('class="mt-3"')
	expect(html).toContain("w-72")
	expect(html).toContain("w-92")
	expect(html).toContain("min-w-0 flex-1")
	expect(html).toContain("hidden h-full")
})

it("disables Start now and shows the muted helper in both frames without quests", async () => {
	vi.mocked(getSeason).mockResolvedValue({ ...season, arcs: [] })
	const html = renderToStaticMarkup(
		await SeasonLayout({ children: <p>Season content</p>, params: Promise.resolve({ seasonId: season._id }) }),
	)
	expect(html.match(/disabled=""[^>]*>Start now/g)).toHaveLength(2)
	expect(html.split("Add a quest first.")).toHaveLength(3)
	expect(html).toContain('class="mt-2 font-cond text-xs text-muted"')
})

it("passes season timing and real team count to live controls on every season page", async () => {
	vi.mocked(getSeason).mockResolvedValue({
		...season,
		start: new Date(Date.now() - 1000),
		end: new Date(Date.now() + 600_000),
	})
	const html = renderToStaticMarkup(
		await SeasonLayout({ children: <p>Season content</p>, params: Promise.resolve({ seasonId: season._id }) }),
	)
	expect(html.split("−5 min")).toHaveLength(3)
	expect(html.split("+5 min")).toHaveLength(3)
	expect(html).not.toContain("<dialog")
	expect(html.indexOf("−5 min")).toBeLessThan(html.indexOf("Log out"))
	expect(html.lastIndexOf("+5 min")).toBeLessThan(html.indexOf('aria-label="Season sections"'))
})

it("supplies the shared refresh owner with server clock timing for team routes", async () => {
	const scheduled = { ...season, start: new Date(Date.now() + 2000), end: new Date(Date.now() + 4000) }
	vi.mocked(getSeason).mockResolvedValue(scheduled)
	const page = await SeasonLayout({ children: <p>Teams</p>, params: settingsProps.params })
	expect(page.props).toMatchObject({ seasonId: season._id, start: scheduled.start, end: scheduled.end })
	expect(page.props.now).toEqual(expect.any(Number))
})

it("loads safe teams into the client preview and shows the selected team in the desktop pane", async () => {
	vi.mocked(getSeason).mockResolvedValue(fixture.season)
	vi.mocked(useSelectedLayoutSegments).mockReturnValue(["teams", "team-ninjas"])
	const page = await SeasonLayout({ children: <p>Team history</p>, params: settingsProps.params })
	const preview = page.props.children.props.preview
	expect(preview.props.teams).toEqual(fixture.teams)
	expect(JSON.stringify(preview.props)).not.toContain("passwordHash")
	const html = renderToStaticMarkup(page)
	expect(html).toContain("What Ninjas see now")
	expect(html).toContain("hidden w-92")
	expect(html).toContain("Team history")
})

it.each([
	["teams", TeamsPage, "Teams"],
	["settings", SettingsPage, "Season settings"],
] as const)("renders %s inside the shared shell", async (segment, Page, heading) => {
	vi.mocked(useSelectedLayoutSegment).mockReturnValue(segment)
	if (segment === "teams") vi.mocked(listSeasonTeams).mockResolvedValue([])
	const html = renderToStaticMarkup(
		await SeasonLayout({ children: await Page(settingsProps), params: Promise.resolve({ seasonId: season._id }) }),
	)
	if (segment === "settings") {
		expect(html).toMatch(new RegExp(`<h2[^>]*>${heading}</h2>`))
		expect(html).toContain('class="space-y-5 px-4 py-5 lg:px-8 lg:py-6"')
		expect(html).toContain(">Title</label>")
		expect(html).toContain(`value="${season.title}"`)
	} else {
		expect(html).toContain("No teams yet.")
		expect(html).toContain('placeholder="Team name"')
		expect(html).toMatch(/<h2 class="[^"]*hidden[^"]*lg:block">Teams<\/h2>/)
		expect(html.split("Show registration QR")).toHaveLength(2)
		expect(html.indexOf("Show registration QR")).toBeLessThan(html.indexOf('placeholder="Team name"'))
	}
	const activeLinks = html.match(/<a\b[^>]*aria-current="page"[^>]*>/g) ?? []
	expect(activeLinks.some((link) => link.includes(`href="/admin/seasons/${season._id}/${segment}"`))).toBe(true)
	expect(html).toContain("Player preview")
	expect(html).not.toContain("Pick a quest in the tree.")
})

it("returns the Next.js 404 interrupt when Settings loads an unknown season", async () => {
	vi.mocked(getSeason).mockResolvedValue(null)
	await expect(SettingsPage(settingsProps)).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" })
})

it("returns the Next.js 404 interrupt when Quests loads an unknown season", async () => {
	vi.mocked(getSeason).mockResolvedValue(null)
	await expect(SeasonPage(settingsProps)).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" })
})

it("replaces season phone chrome on a quest while retaining the desktop tree and top-bar controls", async () => {
	vi.mocked(useSelectedLayoutSegment).mockReturnValue("quests")
	const quest = season.arcs[0]?.quests[0]
	if (!quest) throw new Error("Fixture needs a quest")
	vi.mocked(useSelectedLayoutSegments).mockReturnValue(["quests", quest.id])
	const html = renderToStaticMarkup(
		await SeasonLayout({
			children: await QuestPage({
				params: Promise.resolve({ seasonId: season._id, questId: quest.id }),
				searchParams: Promise.resolve({}),
			}),
			params: settingsProps.params,
		}),
	)
	expect(html).not.toContain("‹ Seasons")
	expect(html).not.toContain('aria-label="Season sections"')
	expect(html).toContain("‹ Lighthouse")
	expect(html.split("Start now")).toHaveLength(2)
	expect(html).toContain("Display title")
	expect(html).toContain("Internal title")
	expect(html).toContain("Season settings")
	expect(html).toContain("Player preview")
	expect(html).not.toContain("Open a quest or team to preview it.")
	expect(html).toContain("h-[700px] w-[327px]")
	expect(html).toContain("scale-[0.82]")
	expect(html).toContain('aria-label="Your answer" disabled=""')
})

it.each(["", "/teams", "/settings"])(
	"redirects a real sealed team session away from the season%s URL",
	async (suffix) => {
		const options = sessionOptions()
		const seal = await sealData({ kind: "team", id: "t1" }, { password: options.password, ttl: options.ttl })
		const request = new NextRequest(`http://localhost/admin/seasons/${season._id}${suffix}`, {
			headers: { cookie: `${options.cookieName}=${seal}` },
		})
		const response = await proxy(request)
		expect(response.status).toBe(307)
		expect(response.headers.get("location")).toBe("http://localhost/")
	},
)
