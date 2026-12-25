import { headers } from "next/headers"
import QRCode from "qrcode"
import { joinToken } from "@/lib/auth/join"
import type { Team } from "@/lib/domain/schemas"
import { TeamQrControls } from "./team-qr-controls"

async function qrForPath(path: string): Promise<{ url: string; svg: string }> {
	const requestHeaders = await headers()
	const host = requestHeaders.get("host")
	if (!host) throw new Error("Host header is required for team join links")
	const protocol = requestHeaders.get("x-forwarded-proto") ?? "http"
	const url = new URL(path, `${protocol}://${host}`).href
	const svg = await QRCode.toString(url, {
		type: "svg",
		width: 224,
		color: { dark: "#05080d", light: "#c5c7d8" },
	})
	return { url, svg }
}

export async function teamJoinQr(team: Team): Promise<{ url: string; svg: string }> {
	return qrForPath(`/join/${encodeURIComponent(joinToken(team))}`)
}

export async function registrationQr(): Promise<{ url: string; svg: string }> {
	return qrForPath("/register")
}

export async function TeamQr({ team }: { team: Team }) {
	const { url, svg } = await teamJoinQr(team)
	return <TeamQrControls url={url} svg={svg} />
}
