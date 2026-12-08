// twin-of: Fuse.tsx@7b82259c5c95
import { useLocation } from "@solidjs/router";
import { type Accessor, createEffect, Show } from "solid-js";
import { Config } from "~/config";
import { simulateAdsPersisted } from "~/features/dev-tools/dev-tools-persisted";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import type { RootLoaderData } from "~/root-loader.server";
import styles from "./Fuse.module.css";

declare global {
	interface Window {
		fusetag: {
			que: Array<() => void>;
			pageInit?: () => void;
			registerZone?: (id: string) => void;
		};
	}
}

/** Fuse appends the sticky footer ad as a direct child of `<body>`, its height depends on the served creative. */
export const FUSE_STICKY_FOOTER_SELECTOR =
	".publift-widget-sticky_footer-container";

/** Whether the page lays out ad slots: Fuse is enabled or the dev tools simulate ads, and the viewer isn't a supporter. */
export function useAdsShown(
	user: Accessor<RootLoaderData["user"] | undefined>,
): Accessor<boolean> {
	const isSimulating = useIsSimulatingAds();

	return () => {
		if (user()?.roles.includes("MINOR_SUPPORT")) return false;

		return Config.fuseEnabled || isSimulating();
	};
}

function callPageInit() {
	window.fusetag = window.fusetag || { que: [] };
	window.fusetag.que.push(() => {
		window.fusetag.pageInit?.();
	});
}

export function FusePageInit() {
	const location = useLocation();

	createEffect(
		() => location.pathname,
		() => {
			callPageInit();
		},
	);

	return null;
}

export function FuseZone(props: {
	id: string;
	fuseSlot: string;
	class?: string;
}) {
	const isSimulating = useIsSimulatingAds();

	createEffect(
		() => props.id,
		(id) => {
			window.fusetag = window.fusetag || { que: [] };
			window.fusetag.que.push(() => {
				window.fusetag.registerZone?.(id);
			});
		},
	);

	return (
		<div id={props.id} data-fuse={props.fuseSlot} class={props.class}>
			{isSimulating() ? (
				<SimulatedAd
					class={styles.simulatedLeaderboard}
					label={props.fuseSlot}
				/>
			) : null}
		</div>
	);
}

/** Dev tools stand-in for the sticky footer ad Fuse appends to `<body>`, matched by the same selector. */
export function SimulatedStickyFooterAd() {
	const isSimulating = useIsSimulatingAds();

	return (
		<Show when={isSimulating()}>
			<div
				class={[
					FUSE_STICKY_FOOTER_SELECTOR.slice(1),
					styles.simulatedStickyFooter,
				]}
			>
				<SimulatedAd
					class={styles.simulatedStickyFooterAd}
					label="sticky_footer"
				/>
			</div>
		</Show>
	);
}

const useIsSimulatingAds: () => Accessor<boolean> =
	import.meta.env.DEV && !Config.fuseEnabled
		? () => usePersistedState(simulateAdsPersisted)[0]
		: () => () => false;

function SimulatedAd(props: { class: string; label: string }) {
	return (
		<div class={[styles.simulatedAd, props.class]} aria-hidden="true">
			Ad · {props.label}
		</div>
	);
}
