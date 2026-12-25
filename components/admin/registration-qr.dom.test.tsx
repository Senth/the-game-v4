// @vitest-environment happy-dom

import { act } from "react"
import { createRoot } from "react-dom/client"
import { expect, it, vi } from "vitest"
import { RegistrationQr } from "./registration-qr"

vi.mock("@/app/admin/live-actions", () => ({ setSeasonRegistration: vi.fn() }))

it("opens the registration QR without a duplicate-key error", async () => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
	const consoleError = vi.spyOn(console, "error").mockImplementation(() => {})
	const container = document.body.appendChild(document.createElement("div"))
	const root = createRoot(container)

	try {
		await act(() => {
			root.render(
				<RegistrationQr
					seasonId="season"
					title="Spring Hunt"
					start={null}
					end={null}
					now={0}
					registrationSnapshot={{ registrationOpen: true, registrationRevision: 0 }}
					qr={{ url: "https://game.example/register", svg: "<svg></svg>" }}
				/>,
			)
		})
		await act(() => container.querySelector("button")?.click())

		expect(document.querySelector("dialog[open] h2")?.textContent).toBe("Register your team")
		expect(consoleError.mock.calls.map(([message]) => message)).not.toContainEqual(
			expect.stringContaining("Encountered two children with the same key"),
		)
	} finally {
		await act(() => root.unmount())
		container.remove()
		consoleError.mockRestore()
		vi.unstubAllGlobals()
	}
})
