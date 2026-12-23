"use client";

import * as React from "react";
import IconButton from "@mui/material/IconButton";
import { useColorScheme } from "@mui/material/styles";
import Tooltip from "@mui/material/Tooltip";
import { MoonIcon } from "@phosphor-icons/react/dist/ssr/Moon";
import { SunIcon } from "@phosphor-icons/react/dist/ssr/Sun";

// Until a member picks one, the mode follows the OS. MUI stores the pick in localStorage.
export function ThemeToggle(): React.JSX.Element {
	const { colorScheme, setMode } = useColorScheme();
	const isDark = colorScheme === "dark";
	const label = isDark ? "Switch to light mode" : "Switch to dark mode";

	// The scheme is unknown on the server, so hold the space until it is read in the browser.
	if (!colorScheme) {
		return <IconButton aria-hidden disabled sx={{ visibility: "hidden", width: 40, height: 40 }} />;
	}

	return (
		<Tooltip title={label}>
			<IconButton
				aria-label={label}
				onClick={(): void => {
					setMode(isDark ? "light" : "dark");
				}}
				sx={{ width: 40, height: 40 }}
			>
				{isDark ? <SunIcon /> : <MoonIcon />}
			</IconButton>
		</Tooltip>
	);
}
