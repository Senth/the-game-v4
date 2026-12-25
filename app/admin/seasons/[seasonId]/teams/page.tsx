import { notFound } from "next/navigation"
import { RegistrationQr } from "@/components/admin/registration-qr"
import { TeamsList } from "@/components/admin/teams-list"
import { registrationQr } from "@/components/team-qr"
import { requireAdmin } from "@/lib/auth/guards"
import { getSeason } from "@/lib/db/seasons"
import { listSeasonTeams } from "@/lib/db/teams"
import { adminTeamRows } from "@/lib/domain/admin-teams"

export default async function TeamsPage({ params }: PageProps<"/admin/seasons/[seasonId]/teams">) {
	await requireAdmin()
	const { seasonId } = await params
	const season = await getSeason(seasonId)
	if (!season) notFound()
	const [teams, qr] = await Promise.all([listSeasonTeams(seasonId), registrationQr()])
	const now = Date.now()
	return (
		<>
			<div className="flex items-center justify-between gap-2 px-4 lg:pt-6">
				<h2 className="hidden truncate font-head text-2xl text-head lg:block">Teams</h2>
				<RegistrationQr
					seasonId={seasonId}
					title={season.title}
					start={season.start}
					end={season.end}
					registrationSnapshot={{
						registrationOpen: season.registrationOpen ?? false,
						registrationRevision: season.registrationRevision ?? 0,
					}}
					now={now}
					qr={qr}
				/>
			</div>
			<TeamsList seasonId={seasonId} rows={adminTeamRows(season, teams, new Date(now))} />
		</>
	)
}
