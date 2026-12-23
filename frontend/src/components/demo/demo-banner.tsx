"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";

import { paths } from "@/paths";
import { DEMO_ROLE_KEY } from "@/lib/demo";
import { useUser } from "@/hooks/use-user";

// How long the demo can sit untouched before its sample data starts again.
const IDLE_RESET_MS = 15 * 60 * 1000;
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "touchstart", "wheel", "scroll"] as const;
const BAR_HEIGHT = 56;

function currentRole(): "admin" | "member" {
	try {
		return globalThis.sessionStorage?.getItem(DEMO_ROLE_KEY) === "admin" ? "admin" : "member";
	} catch {
		return "member";
	}
}

// Shown on every page of the browser demo (and only there): says the data is fictional, lets the visitor
// switch between a member and an admin, and starts the sample data again on request or after sitting idle.
export function DemoBanner(): React.JSX.Element {
	const router = useRouter();
	const { checkSession } = useUser();
	const [role, setRole] = React.useState<"admin" | "member">("member");
	const version = process.env.NEXT_PUBLIC_DEMO_VERSION;

	React.useEffect(() => {
		// Read after mount so the server render and the first client render match.
		setRole(currentRole());
	}, []);

	React.useEffect(() => {
		let timer = setTimeout(() => {
			globalThis.location.reload();
		}, IDLE_RESET_MS);
		const restart = (): void => {
			clearTimeout(timer);
			timer = setTimeout(() => {
				globalThis.location.reload();
			}, IDLE_RESET_MS);
		};
		for (const name of ACTIVITY_EVENTS) {
			globalThis.addEventListener(name, restart);
		}
		return () => {
			clearTimeout(timer);
			for (const name of ACTIVITY_EVENTS) {
				globalThis.removeEventListener(name, restart);
			}
		};
	}, []);

	const switchRole = (_event: React.MouseEvent, next: "admin" | "member" | null): void => {
		if (!next || next === role) {
			return;
		}
		try {
			globalThis.sessionStorage?.setItem(DEMO_ROLE_KEY, next);
		} catch {
			// Without storage the switch cannot be remembered, so the visitor stays a member.
			return;
		}
		setRole(next);
		// Keep the sample data: only who the visitor is changes. The admin pages are not for a member.
		checkSession?.()
			.catch(() => {
				// The mock never fails; nothing to recover.
			})
			.finally(() => {
				router.push(paths.dashboard.overview);
			});
	};

	return (
		<>
			<Box aria-hidden sx={{ height: BAR_HEIGHT }} />
			<Box
				component="aside"
				aria-label="Demo notice"
				sx={{
					alignItems: "center",
					bgcolor: "warning.light",
					bottom: 0,
					color: "warning.contrastText",
					display: "flex",
					left: 0,
					minHeight: BAR_HEIGHT,
					position: "fixed",
					px: 2,
					py: 0.5,
					right: 0,
					// Above the side navigation (1100) and its drawer.
					zIndex: 1400,
				}}
			>
				<Stack
					direction="row"
					spacing={2}
					sx={{ alignItems: "center", flexWrap: "wrap", gap: 1, justifyContent: "space-between", width: "100%" }}
				>
					<Typography sx={{ color: "inherit" }} variant="body2">
						<strong>Demo: data is fictional.</strong> Changes stay in this tab and reset when you reload.
						{version ? ` (${version})` : null}
					</Typography>
					<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
						<ToggleButtonGroup
							aria-label="View the demo as"
							exclusive
							onChange={switchRole}
							size="small"
							// The bar stays light in dark mode, where the default button text is light too.
							sx={(theme) =>
								theme.applyStyles("dark", {
									"& .MuiToggleButton-root": { borderColor: "rgba(0, 0, 0, 0.23)", color: "inherit" },
									"& .MuiToggleButton-root.Mui-selected": { bgcolor: "rgba(0, 0, 0, 0.16)", color: "inherit" },
								})
							}
							value={role}
						>
							<ToggleButton value="member">Member</ToggleButton>
							<ToggleButton value="admin">Admin</ToggleButton>
						</ToggleButtonGroup>
						<Button
							color="inherit"
							onClick={() => {
								globalThis.location.reload();
							}}
							size="small"
							variant="outlined"
						>
							Reset demo
						</Button>
					</Stack>
				</Stack>
			</Box>
		</>
	);
}
