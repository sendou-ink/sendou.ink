// twin-of: ActivityButton.tsx@224fa76cd8d6

import type { JSX } from "@solidjs/web";
import { createSignal, Show } from "solid-js";
import { X } from "~/components/icons/lucide";
import { useLocationKey } from "~/glue/location-key";
import { SendouPopover } from "../elements/Popover";
import { NotificationDot } from "../NotificationDot";
import styles from "./ActivityButton.module.css";

/**
 * Square header button of one ongoing activity (SendouQ, voice, scanner)
 * opening its panel in a popover. Glanceable state goes in the icon's colour
 * (`tone`), the `corner` badge and the `dot`; navigating closes the popover.
 */
export function ActivityButton(props: {
	label: string;
	icon: JSX.Element;
	corner?: JSX.Element;
	dot?: boolean;
	tone?: "success" | "error";
	class?: string;
	children: JSX.Element;
}) {
	const locationKey = useLocationKey();
	const [openedAtKey, setOpenedAtKey] = createSignal<string | null>(null);

	return (
		<span class={[styles.item, props.class]}>
			<SendouPopover
				placement="bottom end"
				isOpen={openedAtKey() === locationKey()}
				onOpenChange={(open) => setOpenedAtKey(open ? locationKey() : null)}
				trigger={
					<button
						type="button"
						class={[
							styles.button,
							{
								[styles.success]: props.tone === "success",
								[styles.error]: props.tone === "error",
							},
						]}
						aria-label={props.label}
						title={props.label}
					>
						{props.icon}
					</button>
				}
			>
				{props.children}
			</SendouPopover>
			<Show when={props.corner}>
				{(corner) => <span class={styles.corner}>{corner()}</span>}
			</Show>
			{props.dot ? <NotificationDot class={styles.dot} /> : null}
		</span>
	);
}

/** Small round badge for an activity's corner or panel header: a count, an alert "!" or an error cross. */
export function ActivityBadge(props: {
	kind: "count" | "countAction" | "alert" | "error";
	children?: JSX.Element;
}) {
	return (
		<span
			class={[
				styles.badge,
				{
					[styles.countBadge]: props.kind === "count",
					[styles.countActionBadge]: props.kind === "countAction",
					[styles.alertBadge]: props.kind === "alert",
					[styles.errorBadge]: props.kind === "error",
				},
			]}
		>
			{props.kind === "alert" ? (
				"!"
			) : props.kind === "error" ? (
				<X />
			) : (
				props.children
			)}
		</span>
	);
}

/** Recording indicator: filled while running, a hollow ring when stopped. */
export function RecDot(props: { stopped?: boolean }) {
	return (
		<span class={[styles.recDot, { [styles.recDotStopped]: props.stopped }]} />
	);
}
