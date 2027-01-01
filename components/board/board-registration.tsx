import Image from "next/image"

const slots = 20

export function BoardRegistration({
	title,
	teams,
	qr,
}: {
	title: string
	teams: string[]
	qr: { url: string; svg: string }
}) {
	const { host, pathname } = new URL(qr.url)
	const names = teams.length > slots ? teams.slice(0, slots - 1) : teams
	const more = teams.length - names.length
	return (
		<main className="flex h-full items-center gap-24 px-20 font-cond">
			<Image
				src={`data:image/svg+xml,${encodeURIComponent(qr.svg)}`}
				alt="QR code to register a team"
				width={800}
				height={800}
				className="size-200 shrink-0 rounded-md"
			/>
			<div className="min-w-0 flex-1">
				<p className="line-clamp-2 break-words text-4xl text-muted uppercase tracking-wider">{title}</p>
				<h1 className="mt-4 font-head text-8xl font-medium text-head">Register your team</h1>
				<p className="mt-6 break-words text-5xl text-ink">
					{host}
					{pathname}
				</p>
				{teams.length > 0 && (
					<>
						<p className="mt-12 text-4xl text-muted">
							<span className="font-bold text-head">{teams.length}</span>{" "}
							{teams.length === 1 ? "team registered" : "teams registered"}
						</p>
						<ul
							className="mt-5 grid grid-flow-col grid-cols-2 gap-x-12 text-4xl"
							style={{ gridTemplateRows: `repeat(${Math.ceil(Math.min(teams.length, slots) / 2)}, 60px)` }}
						>
							{names.map((name) => (
								<li key={name} className="truncate border-b border-z1 leading-15 text-ink">
									{name}
								</li>
							))}
							{more > 0 && <li className="border-b border-z1 leading-15 text-muted">+{more} more</li>}
						</ul>
					</>
				)}
			</div>
		</main>
	)
}
