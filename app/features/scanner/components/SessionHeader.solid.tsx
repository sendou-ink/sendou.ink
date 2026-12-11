// twin-of: SessionHeader.tsx@46fa85981a86
/** The chrome above a session view: the way back (to the landing unless `back` says otherwise), the view's actions, then whatever the header shows. */
import type { JSX } from "@solidjs/web";
import { ArrowLeft } from "~/components/icons/lucide";
import { SCANNER_PAGE } from "~/utils/urls";
import { scannerSearchParams } from "../scanner-search-params";
import styles from "./SessionHeader.module.css";

export function SessionHeader(props: {
	back?: { to: string; label: string };
	actions?: JSX.Element;
	children: JSX.Element;
}) {
	const back = () =>
		props.back ?? {
			to: scannerSearchParams.href(SCANNER_PAGE, {}),
			label: "Back to the scanner",
		};

	return (
		<div class={styles.header}>
			<div class={styles.topRow}>
				<a href={back().to} class={styles.back} aria-label={back().label}>
					<ArrowLeft class={styles.backIcon} />
				</a>
				<div class={styles.actions}>{props.actions}</div>
			</div>
			{props.children}
		</div>
	);
}

/** `Scanning` — the state word at the head of a status line; `success` for a finished one. */
export function StatusPill(props: {
	tone?: "info" | "success";
	children: JSX.Element;
}) {
	return (
		<span
			class={[
				styles.pill,
				{ [styles.pillSuccess]: (props.tone ?? "info") === "success" },
			]}
		>
			{props.children}
		</span>
	);
}
