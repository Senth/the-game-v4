"use client"

import Image from "next/image"
import { useEffect, useId, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { setSeasonRegistration } from "@/app/admin/live-actions"
import { useCopyLink } from "@/components/team-qr-controls"
import { seasonStatus } from "@/lib/domain/admin-seasons"
import type { Season } from "@/lib/domain/schemas"
import { ConfirmDialog, outlineClass } from "./confirm-dialog"
import { useSeasonClock } from "./use-season-clock"

type Qr = { url: string; svg: string }
type Registration = {
	seasonId: string
	title: Season["title"]
	registrationSnapshot: { registrationOpen: boolean; registrationRevision: number }
	qr: Qr
}

type RegistrationView = Registration["registrationSnapshot"] & {
	dialogOpen: boolean
	dialogVersion: number
	error: string | null
}

function applySnapshot(current: RegistrationView, snapshot: Registration["registrationSnapshot"]): RegistrationView {
	if (snapshot.registrationRevision <= current.registrationRevision) return current
	if (snapshot.registrationOpen === current.registrationOpen) return { ...current, ...snapshot }
	return { ...current, ...snapshot, dialogVersion: current.dialogVersion + 1, error: null }
}

const linkClass = outlineClass.replace("text-ink", "text-link")

function FullScreenQr({
	qr,
	title,
	onDismiss,
	onClose,
}: {
	qr: Qr
	title: string
	onDismiss: () => void
	onClose: () => void
}) {
	const dialog = useRef<HTMLDialogElement>(null)
	const headingId = useId()
	const { copied, copyFailed, copy } = useCopyLink(qr.url)
	const address = qr.url.replace(/^https?:\/\//, "")

	useEffect(() => {
		dialog.current?.showModal()
	}, [])

	return createPortal(
		<dialog
			ref={dialog}
			aria-labelledby={headingId}
			className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overscroll-contain bg-z0 text-ink"
			onCancel={(event) => {
				event.preventDefault()
				onDismiss()
			}}
			onClose={onClose}
		>
			<div className="grid min-h-full grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_1fr_auto_auto_auto_1fr_auto] items-center px-4 pb-5 text-center lg:grid-cols-[auto_minmax(0,var(--container-md))] lg:grid-rows-[1fr_auto_auto_auto_auto_1fr] lg:justify-center lg:gap-x-12 lg:px-12 lg:pb-0 lg:text-left xl:gap-x-20">
				<p className="col-start-1 row-start-1 truncate pr-2 text-left font-cond text-sm text-muted lg:col-start-2 lg:row-start-2 lg:text-2xl">
					{title}
				</p>
				<button
					type="button"
					className={`${linkClass} col-start-2 row-start-1 mt-1 min-w-11 border-transparent lg:absolute lg:right-8 lg:top-6 lg:mt-0 lg:border-z2 lg:text-ink`}
					onClick={onDismiss}
				>
					Close
				</button>
				<h2
					id={headingId}
					className="col-span-2 row-start-3 mb-6 font-head text-3xl font-medium text-head landscape:max-lg:mb-2 lg:col-span-1 lg:col-start-2 lg:row-start-3 lg:mt-3 lg:mb-0 lg:text-5xl lg:leading-tight xl:text-6xl"
				>
					Register your team
				</h2>
				<Image
					src={`data:image/svg+xml,${encodeURIComponent(qr.svg)}`}
					alt="QR code to register a team"
					width={224}
					height={224}
					className="col-span-2 row-start-4 h-auto w-[min(100%,calc(100dvh-var(--spacing)*56))] justify-self-center rounded-md lg:col-span-1 lg:col-start-1 lg:row-span-full lg:w-[min(80dvh,55dvw)]"
				/>
				<p className="col-span-2 row-start-5 mt-6 font-cond text-xl wrap-anywhere landscape:max-lg:mt-2 lg:col-span-1 lg:col-start-2 lg:row-start-4 lg:text-3xl">
					{address}
				</p>
				<div className="col-span-2 row-start-7 lg:col-span-1 lg:col-start-2 lg:row-start-5 lg:mt-6">
					<button
						type="button"
						className={`${linkClass} w-full min-w-11 border-z2 lg:w-auto lg:border-transparent lg:px-0 lg:hover:bg-transparent lg:hover:underline lg:active:bg-transparent`}
						onClick={copy}
					>
						<span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
					</button>
					{copyFailed && (
						<p role="alert" className="mt-2 font-cond text-sm text-warn">
							Could not copy. Try again.
						</p>
					)}
				</div>
			</div>
		</dialog>,
		document.body,
	)
}

function RegistrationQrControls({ seasonId, title, registrationSnapshot, qr }: Registration) {
	const [view, setView] = useState<RegistrationView>({
		...registrationSnapshot,
		dialogOpen: false,
		dialogVersion: 0,
		error: null,
	})
	const [pending, setPending] = useState(false)
	const opening = useRef(false)
	const wasDialogOpen = useRef(false)
	const trigger = useRef<HTMLButtonElement>(null)
	const { dialogOpen, dialogVersion, error, registrationOpen, registrationRevision } = view

	if (registrationSnapshot.registrationRevision > registrationRevision) {
		setView((current) => applySnapshot(current, registrationSnapshot))
	}

	useEffect(() => {
		if (wasDialogOpen.current && !dialogOpen) trigger.current?.focus()
		wasDialogOpen.current = dialogOpen
	}, [dialogOpen])

	function dismiss(expectedVersion?: number) {
		setView((current) =>
			expectedVersion === undefined || current.dialogVersion === expectedVersion
				? { ...current, dialogOpen: false, error: null }
				: current,
		)
	}

	function setPromptError(error: string | null) {
		setView((current) =>
			current.dialogOpen && current.dialogVersion === dialogVersion ? { ...current, error } : current,
		)
	}

	async function openRegistration() {
		if (opening.current) return
		opening.current = true
		setPending(true)
		setPromptError(null)
		try {
			const result = await setSeasonRegistration(seasonId, true)
			if (result.ok) {
				setView((current) =>
					applySnapshot(current, { registrationOpen: true, registrationRevision: result.registrationRevision }),
				)
			} else setPromptError(result.error)
		} catch {
			setPromptError("Not saved, retry")
		} finally {
			opening.current = false
			setPending(false)
		}
	}

	return (
		<>
			<button
				ref={trigger}
				type="button"
				className={`${outlineClass} mt-3 inline-flex w-full items-center justify-center gap-2 border-z2 lg:mt-0 lg:w-auto`}
				aria-haspopup="dialog"
				onClick={() =>
					setView((current) =>
						current.dialogOpen ? current : { ...current, dialogOpen: true, dialogVersion: current.dialogVersion + 1 },
					)
				}
			>
				<svg
					aria-hidden="true"
					viewBox="0 0 18 18"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.6"
					className="size-4.5 lg:hidden"
				>
					<rect x="2" y="2" width="5" height="5" />
					<rect x="11" y="2" width="5" height="5" />
					<rect x="2" y="11" width="5" height="5" />
					<path d="M11 11h2v2M16 11v2M11 16h2M16 16h-.5" />
				</svg>
				Show registration QR
			</button>
			<ConfirmDialog
				key={dialogVersion}
				open={dialogOpen && !registrationOpen}
				title="Registration is closed"
				body={`Open it so new teams can join ${title}.`}
				confirmLabel="Open registration"
				confirmTone="accent"
				closeOnConfirm={false}
				pending={pending}
				error={error}
				onConfirm={openRegistration}
				onDismiss={() => dismiss()}
				onClose={() => dismiss(dialogVersion)}
			/>
			{dialogOpen && registrationOpen && (
				<FullScreenQr
					key={dialogVersion}
					qr={qr}
					title={title}
					onDismiss={() => dismiss()}
					onClose={() => dismiss(dialogVersion)}
				/>
			)}
		</>
	)
}

export function RegistrationQr({
	start,
	end,
	now,
	...registration
}: Registration & Pick<Season, "start" | "end"> & { now: number }) {
	const currentNow = useSeasonClock(now, start, end)
	const endTime = end?.getTime()
	const [endedWindow, setEndedWindow] = useState<{ seasonId: string; endTime: number | undefined }>()
	if (endedWindow?.seasonId === registration.seasonId && endedWindow.endTime === endTime) return null
	if (seasonStatus({ start, end }, new Date(currentNow)) === "ended") {
		setEndedWindow({ seasonId: registration.seasonId, endTime })
		return null
	}
	return <RegistrationQrControls key={registration.seasonId} {...registration} />
}
