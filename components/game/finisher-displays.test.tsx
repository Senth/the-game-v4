import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"
import { TeamHistory } from "@/components/admin/team-history"
import { TeamPreview } from "@/components/admin/team-preview"
import { BoardList } from "@/components/board/board-list"
import { StandingsList } from "@/components/standings/standings-list"
import { playerGame, playerStandings } from "@/lib/domain/player-game"
import { buildFixture } from "@/scripts/fixture"
import { LifecycleScreen } from "./lifecycle-screen"
import { StandingsStrip } from "./standings-strip"

const now = new Date("2026-10-20T18:00:00Z")
const fixture = buildFixture(now)
const team = fixture.teams[0]
const end = fixture.season.end
if (!team || !end) throw new Error("Missing finisher fixture")

it.each([0, 50])("flags %i-point finishers in ranking rows, but keeps strip bonus-free", (points) => {
	const season = { ...fixture.season, finishers: [{ teamId: team._id, place: 1, points, at: now }] }
	const game = playerGame(season, team, fixture.teams, now)
	const standings = playerStandings(season, team, fixture.teams, now)
	if (game.lifecycleState !== "running" || !("rows" in standings)) throw new Error("Missing ranking fixture")
	for (const html of [
		renderToStaticMarkup(<StandingsList rows={standings.rows} finishers={standings.finishers} />),
		renderToStaticMarkup(<BoardList rows={standings.rows} finishers={standings.finishers} />),
	]) {
		expect(html).toContain(`aria-label="${points ? "Finished, +50p bonus" : "Finished"}"`)
		expect(html.includes(">+50p</span>")).toBe(points > 0)
		expect(html).not.toContain("+0p")
		expect(html).not.toContain("1st")
	}
	const strip = renderToStaticMarkup(<StandingsStrip strip={game.strip} finishers={game.finishers} />)
	expect(strip).toContain('aria-label="Finished"')
	expect(strip).not.toMatch(/\+\d+p/)
	const preview = renderToStaticMarkup(
		<TeamPreview season={season} team={team} teams={fixture.teams} now={now.getTime()} />,
	)
	expect(preview).toContain('aria-label="Finished"')
	expect(preview).not.toMatch(/\+\d+p/)
})

it.each([
	[1, 50, "First to finish · +50p"],
	[2, 100, "2nd to finish · +100p"],
	[4, 0, "4th to finish"],
] as const)("shows finish %i with %ip bonus above the completed sentence", (place, points, line) => {
	const season = { ...fixture.season, finishers: [{ teamId: team._id, place, points, at: now }] }
	const completed = { ...team, completed: true }
	const game = playerGame(season, completed, fixture.teams, now)
	if (game.lifecycleState !== "completed") throw new Error(game.lifecycleState)
	for (const html of [
		renderToStaticMarkup(<LifecycleScreen game={game} now={now} />),
		renderToStaticMarkup(<TeamPreview season={season} team={completed} teams={fixture.teams} now={now.getTime()} />),
	]) {
		expect(html).toContain(`${line}</p>`)
		expect(html).toContain("text-xl font-bold text-pace-ok")
		expect(html).not.toContain("+0p")
		const order = [line, "You solved every quest.", `${team.score}p</p>`, "of 10 so far", "Standings ›"].map((text) =>
			html.indexOf(text),
		)
		expect(order).not.toContain(-1)
		expect(order).toEqual(order.toSorted((a, b) => a - b))
	}
})

it("shows no finish line or so far when time ran out", () => {
	const season = { ...fixture.season, finishers: [{ teamId: team._id, place: 1, points: 50, at: now }] }
	const game = playerGame(season, team, fixture.teams, end)
	if (game.lifecycleState !== "ended") throw new Error(game.lifecycleState)
	const html = renderToStaticMarkup(<LifecycleScreen game={game} now={end} />)
	expect(html).toContain("Time&#x27;s up.")
	expect(html).toContain("of 10</span>")
	expect(html).not.toContain("to finish")
	expect(html).not.toContain("so far")
})

it.each([0, 50])("inserts only positive %i-point M4 bonus between arcs and removed quests", (points) => {
	const season = { ...fixture.season, finishers: [{ teamId: team._id, place: 1, points, at: now }] }
	const completed = {
		...team,
		completed: true,
		progress: [...team.progress, { questId: "removed", pointsEarned: 0, hintsRevealed: [] }],
	}
	const html = renderToStaticMarkup(<TeamHistory season={season} team={completed} now={now.getTime()} />)
	expect(html.includes("Finisher bonus")).toBe(points > 0)
	if (points > 0) {
		expect(html.indexOf("Finale")).toBeLessThan(html.indexOf("Finisher bonus"))
		expect(html.indexOf("Finisher bonus")).toBeLessThan(html.indexOf("Removed during play"))
		expect(html).toContain("Finished 1st")
		expect(html).toContain("text-pace-ok")
		expect(html).toContain("+50p")
	}
})
