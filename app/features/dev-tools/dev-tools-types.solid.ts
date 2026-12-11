// twin-of: dev-tools-types.ts@891a4146bf47
import type { JSX } from "@solidjs/web";
import type { Component } from "solid-js";

/** An app of the dev toolbar, listed in `APP_GROUPS` of `DevToolbar.tsx`. */
export interface DevApp {
	id: string;
	title: string;
	description: string;
	/** Shown on the bar and in the window header, can be a component reading live state. A render function: Solid elements can't be shown in two places at once. */
	icon: () => JSX.Element;
	/** Overlaid on the bar icon, `DevBadge` or `DevStatusDot`. */
	badge?: () => JSX.Element;
	size: "md" | "lg";
	Component: Component;
	/** Runs once when the toolbar mounts, for recording that has to start before the app is first opened. */
	install?: () => void;
}
