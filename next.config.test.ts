import { expect, it } from "vitest"
import nextConfig from "./next.config"

it("forwards /tv to the board with a temporary redirect", async () => {
	expect(await nextConfig.redirects?.()).toEqual([{ source: "/tv", destination: "/board", permanent: false }])
})
