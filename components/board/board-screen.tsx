"use client"

import { useCallback } from "react"
import { getBoard } from "@/app/board/actions"
import { FinishRibbon } from "@/components/game/finish-ribbon"
import { useGameClock } from "@/components/game/use-game-clock"
import type { PublicBoard } from "@/lib/domain/player-game"
import { useFinisherNotices } from "@/lib/events/use-finisher-notices"
import { useLiveState } from "@/lib/events/use-live-state"
import { BoardList } from "./board-list"
import { BoardRegistration } from "./board-registration"
import { BoardStage } from "./board-stage"
import { BoardTime } from "./board-time"

function boardClock(board: PublicBoard) {
	const end = board.view === "running" ? board.end : board.view === "final" ? board.until : null
	return {
		board,
		...(board.nextStart && (!end || board.nextStart < end)
			? { lifecycleState: "countdown" as const, start: board.nextStart }
			: board.view === "idle" || board.view === "registration"
				? { lifecycleState: "waiting" as const }
				: { lifecycleState: "running" as const, end }),
	}
}

const fetchClock = async () => boardClock(await getBoard())

export function BoardScreen({
	initial,
	channels,
	initialNow,
	qr,
}: {
	initial: PublicBoard
	channels: string[]
	initialNow: number
	qr: { url: string; svg: string }
}) {
	const [board, setBoard] = useLiveState(getBoard, channels, initial)
	const setClock = useCallback((next: ReturnType<typeof boardClock>) => setBoard(next.board), [setBoard])
	const now = useGameClock(boardClock(board), initialNow, fetchClock, setClock)
	const notices = useFinisherNotices(
		board.view === "running" ? board.finishers : undefined,
		board.view === "running" ? board.start.toISOString() : "",
	)
	return (
		<BoardStage>
			{board.view === "idle" ? (
				<main className="flex h-full items-center justify-center">
					<p className="font-cond text-4xl text-muted">No game running</p>
				</main>
			) : board.view === "registration" ? (
				<BoardRegistration title={board.title} teams={board.teams} qr={qr} />
			) : (
				<main className="flex h-full flex-col px-20 pt-10 pb-10">
					<div className="flex min-h-0 flex-1 flex-col">
						<h1 className="mb-4 shrink-0 font-cond text-[28px] text-muted uppercase tracking-wider">{board.title}</h1>
						<div className="shrink-0" aria-live="polite" aria-atomic="true">
							{board.view === "running" && notices.notice && (
								<FinishRibbon
									key={notices.notice.teamId}
									notice={notices.notice}
									nextBonus={board.nextBonus}
									closing={notices.closing}
									onDismiss={notices.dismiss}
									board
								/>
							)}
						</div>
						<BoardList rows={board.rows} finishers={board.finishers} />
					</div>
					<div className="shrink-0">
						{board.view === "running" ? (
							<BoardTime start={board.start} end={board.end} now={now} />
						) : (
							<p className="font-cond text-5xl font-bold text-head">Final</p>
						)}
					</div>
				</main>
			)}
		</BoardStage>
	)
}
