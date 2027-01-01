import type { NextConfig } from "next"

const nextConfig: NextConfig = {
	output: "standalone",
	outputFileTracingExcludes: {
		"/*": ["./*.{ts,tsx}", "./{app,components,lib,scripts}/**/*.{ts,tsx}"],
	},
	experimental: {
		serverActions: { bodySizeLimit: "51mb" },
		proxyClientMaxBodySize: "51mb",
	},
	redirects: () => [{ source: "/tv", destination: "/board", permanent: false }],
}

export default nextConfig
