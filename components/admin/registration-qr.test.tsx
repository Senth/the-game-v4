import type { EffectCallback, ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { setSeasonRegistration } from "@/app/admin/live-actions"
import { useCopyLink } from "@/components/team-qr-controls"
import { ConfirmDialog } from "./confirm-dialog"
import { RegistrationQr } from "./registration-qr"

const hooks = vi.hoisted(() => ({
	states: [] as unknown[],
	refs: [] as { current: unknown }[],
	dependencies: [] as (readonly unknown[])[],
	effects: [] as EffectCallback[],
	stateIndex: 0,
	refIndex: 0,
	effectIndex: 0,
}))

vi.mock("react", async (importOriginal) => ({
	...(await importOriginal<typeof import("react")>()),
	useState: (initial: unknown) => {
		const index = hooks.stateIndex++
		if (!(index in hooks.states)) hooks.states[index] = initial
		return [
			hooks.states[index],
			(value: unknown) => {
				hooks.states[index] = typeof value === "function" ? value(hooks.states[index]) : value
			},
		]
	},
	useRef: (initial: unknown) => (hooks.refs[hooks.refIndex++] ??= { current: initial }),
	useEffect: (effect: EffectCallback, dependencies: readonly unknown[]) => {
		const index = hooks.effectIndex++
		const previous = hooks.dependencies[index]
		if (previous && dependencies.every((value, i) => Object.is(value, previous[i]))) return
		hooks.dependencies[index] = dependencies
		hooks.effects.push(effect)
	},
	useId: () => "registration",
}))
vi.mock("react-dom", () => ({ createPortal: (node: ReactNode) => node }))
vi.mock("@/app/admin/live-actions", () => ({ setSeasonRegistration: vi.fn() }))
vi.mock("@/components/team-qr-controls", () => ({ useCopyLink: vi.fn() }))
vi.mock("./use-season-clock", () => ({ useSeasonClock: (now: number) => now }))

const props = {
	seasonId: "season",
	title: "Spring Hunt",
	start: null,
	end: null,
	now: Date.parse("2026-03-01T10:00:00Z"),
	qr: { url: "https://game.example:3000/register", svg: "<svg></svg>" },
}
const openSnapshot = { registrationOpen: true, registrationRevision: 0 }
const closedSnapshot = { registrationOpen: false, registrationRevision: 0 }
const opened: { ok: true; registrationRevision: number } = { ok: true, registrationRevision: 2 }

type SeasonWindow = Pick<Parameters<typeof RegistrationQr>[0], "start" | "end" | "now">

function renderPage(registrationSnapshot = openSnapshot, seasonWindow: SeasonWindow = props) {
	hooks.stateIndex = 0
	hooks.refIndex = 0
	hooks.effectIndex = 0
	return RegistrationQr({ ...props, ...seasonWindow, registrationSnapshot })
}

function render(registrationSnapshot = openSnapshot, seasonWindow?: SeasonWindow) {
	const controls = renderPage(registrationSnapshot, seasonWindow)
	if (!controls) throw new Error("Missing QR controls")
	const [trigger, confirm, qr] = controls.type(controls.props).props.children
	for (const effect of hooks.effects.splice(0)) effect()
	return { trigger, confirm, qr }
}

beforeEach(() => {
	hooks.states.length = 0
	hooks.refs.length = 0
	hooks.dependencies.length = 0
	hooks.effects.length = 0
	vi.resetAllMocks()
	vi.mocked(setSeasonRegistration).mockResolvedValue(opened)
	vi.mocked(useCopyLink).mockReturnValue({ copied: false, copyFailed: false, copy: vi.fn() })
	vi.stubGlobal("document", { body: {} })
})
afterEach(() => vi.unstubAllGlobals())

it("shows a fullscreen registration QR with the address and copy control when registration is open", () => {
	const { trigger } = render()
	expect(renderToStaticMarkup(trigger)).toContain("Show registration QR")
	trigger.props.onClick()
	const { confirm, qr } = render()
	expect(confirm.props.open).toBe(false)
	const dialog = qr.type(qr.props)
	const showModal = vi.fn()
	dialog.props.ref.current = { showModal }
	for (const effect of hooks.effects.splice(0)) effect()
	expect(showModal).toHaveBeenCalledOnce()

	const html = renderToStaticMarkup(dialog)
	expect(html).toContain('<dialog aria-labelledby="registration"')
	expect(html).toContain('alt="QR code to register a team"')
	expect(html).toContain(encodeURIComponent(props.qr.svg))
	expect(html).toContain("Spring Hunt")
	expect(html).toContain("Register your team")
	expect(html).toContain(">game.example:3000/register</p>")
	expect(html).toContain("Copy link")
	expect(useCopyLink).toHaveBeenCalledWith(props.qr.url)
	expect(setSeasonRegistration).not.toHaveBeenCalled()
})

it("gives the registration prompt and fullscreen QR distinct keys when both are rendered", () => {
	render().trigger.props.onClick()
	const { confirm, qr } = render()
	expect(confirm.key).not.toBe(qr.key)
})

it("prompts before opening registration and keeps the QR up after the prompt's close event", async () => {
	render(closedSnapshot).trigger.props.onClick()
	const { confirm, qr } = render(closedSnapshot)
	expect(qr).toBe(false)
	expect(confirm.type).toBe(ConfirmDialog)
	expect(confirm.props).toMatchObject({
		open: true,
		title: "Registration is closed",
		body: "Open it so new teams can join Spring Hunt.",
		confirmLabel: "Open registration",
		confirmTone: "accent",
		closeOnConfirm: false,
	})
	expect(setSeasonRegistration).not.toHaveBeenCalled()

	await confirm.props.onConfirm()
	expect(setSeasonRegistration).toHaveBeenCalledExactlyOnceWith("season", true)
	expect(render(closedSnapshot).confirm.props.open).toBe(false)
	expect(render(closedSnapshot).qr.props.qr).toBe(props.qr)
	confirm.props.onClose()
	expect(render(closedSnapshot).qr.props.qr).toBe(props.qr)
})

it("keeps a locally opened QR when a pre-open closed snapshot arrives late", async () => {
	render(closedSnapshot).trigger.props.onClick()
	await render(closedSnapshot).confirm.props.onConfirm()

	const delayedSnapshot = { registrationOpen: false, registrationRevision: 1 }
	render(delayedSnapshot)
	const { confirm, qr } = render(delayedSnapshot)
	expect(confirm.props.open).toBe(false)
	expect(qr).toBeTruthy()
})

it("replaces a locally opened QR with a newer closed snapshot and restores it on reopen", async () => {
	render(closedSnapshot).trigger.props.onClick()
	await render(closedSnapshot).confirm.props.onConfirm()
	expect(render(closedSnapshot).qr).toBeTruthy()

	const nextSnapshot = { registrationOpen: false, registrationRevision: 3 }
	render(nextSnapshot)
	const { confirm, qr } = render(nextSnapshot)
	expect(qr).toBe(false)
	expect(confirm.props.open).toBe(true)

	const reopened = { registrationOpen: true, registrationRevision: 4 }
	render(reopened)
	expect(render(reopened).qr).toBeTruthy()
	confirm.props.onClose()
	expect(render(reopened).qr).toBeTruthy()
})

it("keeps a post-open closed snapshot that arrives before the open action reply", async () => {
	const request = Promise.withResolvers<typeof opened>()
	vi.mocked(setSeasonRegistration).mockReturnValueOnce(request.promise)
	render(closedSnapshot).trigger.props.onClick()
	const opening = render(closedSnapshot).confirm.props.onConfirm()

	const newerSnapshot = { registrationOpen: false, registrationRevision: 3 }
	render(newerSnapshot)
	request.resolve(opened)
	await opening

	const { confirm, qr } = render(newerSnapshot)
	expect(qr).toBe(false)
	expect(confirm.props.open).toBe(true)
})

it("keeps the QR dismissed while applying a late successful reply", async () => {
	const request = Promise.withResolvers<typeof opened>()
	vi.mocked(setSeasonRegistration).mockReturnValueOnce(request.promise)
	render(closedSnapshot).trigger.props.onClick()
	const opening = render(closedSnapshot).confirm.props.onConfirm()

	const openWhilePending = { registrationOpen: true, registrationRevision: 1 }
	render(openWhilePending)
	render(openWhilePending).qr.props.onClose()
	request.resolve({ ok: true, registrationRevision: 3 })
	await opening

	const delayedClose = { registrationOpen: false, registrationRevision: 2 }
	const { trigger, confirm, qr } = render(delayedClose)
	expect(qr).toBe(false)
	expect(confirm.props.open).toBe(false)
	trigger.props.onClick()
	expect(render(delayedClose).qr).toBeTruthy()
})

it.each([false, true])(
	"clears the old prompt error on a newer closed snapshot (skipped open: %s)",
	async (skipOpen) => {
		vi.mocked(setSeasonRegistration).mockResolvedValueOnce({ ok: false, error: "Another season is open." })
		render(closedSnapshot).trigger.props.onClick()
		await render(closedSnapshot).confirm.props.onConfirm()
		expect(render(closedSnapshot).confirm.props.error).toBe("Another season is open.")

		if (!skipOpen) {
			const openedElsewhere = { registrationOpen: true, registrationRevision: 1 }
			render(openedElsewhere)
			expect(render(openedElsewhere).qr).toBeTruthy()
		}
		const closedElsewhere = { registrationOpen: false, registrationRevision: 2 }
		render(closedElsewhere)
		expect(render(closedElsewhere).confirm.props).toMatchObject({ open: true, error: null })
	},
)

it.each([
	{ failure: "refused", retap: false, skipOpen: false },
	{ failure: "thrown", retap: true, skipOpen: false },
	{ failure: "refused", retap: false, skipOpen: true },
	{ failure: "thrown", retap: false, skipOpen: true },
])(
	"drops a late $failure reply in a replacement prompt (re-tap: $retap, skipped open: $skipOpen)",
	async ({ failure, retap, skipOpen }) => {
		const request = Promise.withResolvers<Awaited<ReturnType<typeof setSeasonRegistration>>>()
		vi.mocked(setSeasonRegistration).mockReturnValueOnce(request.promise)
		render(closedSnapshot).trigger.props.onClick()
		const opening = render(closedSnapshot).confirm.props.onConfirm()

		if (!skipOpen) {
			const openedElsewhere = { registrationOpen: true, registrationRevision: 1 }
			render(openedElsewhere)
			if (retap) render(openedElsewhere).qr.props.onClose()
		}
		const closedElsewhere = { registrationOpen: false, registrationRevision: 2 }
		render(closedElsewhere)
		if (retap) render(closedElsewhere).trigger.props.onClick()
		if (failure === "refused") request.resolve({ ok: false, error: "Another season is open." })
		else request.reject(new Error("offline"))
		await opening

		const { confirm } = render(closedElsewhere)
		expect(confirm.props).toMatchObject({ open: true, pending: false, error: null })
		vi.mocked(setSeasonRegistration).mockResolvedValueOnce({ ok: true, registrationRevision: 3 })
		await confirm.props.onConfirm()
		expect(render(closedElsewhere).qr).toBeTruthy()
	},
)

it("ignores an old prompt's close event after a QR handoff creates a replacement prompt", () => {
	render(closedSnapshot).trigger.props.onClick()
	const firstPrompt = render(closedSnapshot).confirm
	render({ registrationOpen: true, registrationRevision: 1 })
	const closedElsewhere = { registrationOpen: false, registrationRevision: 2 }
	render(closedElsewhere)
	expect(render(closedElsewhere).confirm.props.open).toBe(true)
	firstPrompt.props.onClose()
	expect(render(closedElsewhere).confirm.props.open).toBe(true)
})

it.each(["Cancel", "Escape"])("honors prompt %s before an open snapshot without a native close event", (action) => {
	render(closedSnapshot).trigger.props.onClick()
	const { confirm } = render(closedSnapshot)
	const dialog = confirm.type(confirm.props)
	dialog.props.ref.current = { close: vi.fn() }
	if (action === "Cancel") dialog.props.children[3].props.children[0].props.onClick()
	else dialog.props.onCancel?.({ preventDefault: vi.fn() })
	hooks.effects.length = 0

	const openedElsewhere = { registrationOpen: true, registrationRevision: 1 }
	render(openedElsewhere)
	expect(render(openedElsewhere).qr).toBe(false)
})

it.each([
	{ refused: 'Registration is already open for "Another Hunt".', thrown: false },
	{ refused: "Not saved, retry", thrown: true },
])("keeps the prompt open and shows $refused", async ({ refused, thrown }) => {
	if (thrown) vi.mocked(setSeasonRegistration).mockRejectedValueOnce(new Error("offline"))
	else vi.mocked(setSeasonRegistration).mockResolvedValueOnce({ ok: false, error: refused })
	render(closedSnapshot).trigger.props.onClick()
	await render(closedSnapshot).confirm.props.onConfirm()
	const { confirm, qr } = render(closedSnapshot)
	expect(confirm.props).toMatchObject({ open: true, error: refused, pending: false })
	expect(qr).toBe(false)
})

it("sends one request even if confirm is tapped twice before the pending render", async () => {
	const request = Promise.withResolvers<typeof opened>()
	vi.mocked(setSeasonRegistration).mockReturnValueOnce(request.promise)
	render(closedSnapshot).trigger.props.onClick()
	const confirm = render(closedSnapshot).confirm
	const first = confirm.props.onConfirm()
	await confirm.props.onConfirm()
	expect(setSeasonRegistration).toHaveBeenCalledOnce()
	expect(render(closedSnapshot).confirm.props.pending).toBe(true)
	request.resolve(opened)
	await first
	expect(render(closedSnapshot).qr.props.qr).toBe(props.qr)
})

it("replaces a displayed QR with the prompt when registration closes elsewhere", () => {
	render().trigger.props.onClick()
	const { qr } = render()
	const newerSnapshot = { registrationOpen: false, registrationRevision: 1 }
	render(newerSnapshot)
	const closed = render(newerSnapshot)
	expect(closed.qr).toBe(false)
	expect(closed.confirm.props.open).toBe(true)
	qr.props.onClose()
	expect(render(newerSnapshot).confirm.props.open).toBe(true)
})

it.each(["Escape", "Close"])("dismisses the fullscreen dialog with %s and restores trigger focus", (action) => {
	const { trigger } = render()
	const focus = vi.fn()
	trigger.props.ref.current = { focus }
	trigger.props.onClick()
	const { qr } = render()
	const dialog = qr.type(qr.props)
	dialog.props.ref.current = { close: vi.fn(), showModal: vi.fn() }
	for (const effect of hooks.effects.splice(0)) effect()
	if (action === "Close") dialog.props.children.props.children[1].props.onClick()
	else dialog.props.onCancel?.({ preventDefault: vi.fn() })
	expect(render().qr).toBe(false)
	expect(focus).toHaveBeenCalledOnce()
})

it("renders nothing for a season that has ended", () => {
	expect(
		RegistrationQr({
			...props,
			registrationSnapshot: openSnapshot,
			start: new Date(props.now - 60_000),
			end: new Date(props.now),
		}),
	).toBeNull()
})

it("stays hidden after season end despite a late reply and a pre-end open snapshot", async () => {
	const request = Promise.withResolvers<typeof opened>()
	vi.mocked(setSeasonRegistration).mockReturnValueOnce(request.promise)
	const start = new Date(props.now - 60_000)
	const end = new Date(props.now)
	const beforeEnd = { start, end, now: props.now - 1 }
	render(closedSnapshot, beforeEnd).trigger.props.onClick()
	const opening = render(closedSnapshot, beforeEnd).confirm.props.onConfirm()

	expect(renderPage(closedSnapshot, { start, end, now: props.now })).toBeNull()
	request.resolve(opened)
	await opening

	const delayedOpen = { registrationOpen: true, registrationRevision: opened.registrationRevision }
	expect(renderPage(delayedOpen, beforeEnd)).toBeNull()
	expect(renderPage(delayedOpen, { start, end: new Date(props.now + 60_000), now: props.now })).not.toBeNull()
})
