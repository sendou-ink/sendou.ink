// twin-of: ScannerActivity.tsx@df36ff6604de
import type { JSX } from "@solidjs/web";
import { Loading, lazy, Show } from "solid-js";
import { Spinner } from "~/components/elements/Spinner";
import { Image } from "~/components/Image";
import {
	ActivityBadge,
	ActivityButton,
	RecDot,
} from "~/components/layout/ActivityButton";
import { useMatches } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { navIconUrl } from "~/utils/urls";
import {
	SCANNER_OVERRIDE_ACTIONS,
	type ScannerCaptureStatus,
	useCapturedBefore,
	useCaptureStatus,
	useScannerActivityOverride,
} from "../scanner-activity";
import styles from "./ScannerActivity.module.css";
import { ScannerActivityPanel } from "./ScannerActivityPanel";

const ScannerActivityLive = lazy(() =>
	import("./ScannerActivityLive").then((module) => ({
		default: module.ScannerActivityLive,
	})),
);

/**
 * The scanner's capture in the header: shown while one runs or failed, and
 * idle (to start one from any page) once this browser has captured before,
 * and always on routes asking for it (`showScanner`).
 * The idle button is left out on mobile.
 */
export function ScannerActivity() {
	const overridden = useScannerActivityOverride();
	const captureStatus = useCaptureStatus();
	const capturedBefore = useCapturedBefore();
	const matches = useMatches();
	const isScannerRoute = () =>
		matches().some((match) => match.handle?.showScanner);

	const status = () =>
		overridden() === undefined
			? captureStatus()
			: (overridden()?.status ?? null);
	const shownStatus = () => {
		const current = status();
		if (current === null) return null;
		if (
			current === "idle" &&
			overridden() === undefined &&
			!capturedBefore() &&
			!isScannerRoute()
		) {
			return null;
		}

		return current;
	};

	return (
		<Show when={shownStatus()}>
			{(shown) => (
				<ScannerButton status={shown()}>
					<Show
						when={overridden()}
						fallback={
							<Loading fallback={<Spinner class={styles.spinner} />}>
								<ScannerActivityLive />
							</Loading>
						}
					>
						{(activity) => (
							<ScannerActivityPanel
								activity={activity()}
								actions={SCANNER_OVERRIDE_ACTIONS}
							/>
						)}
					</Show>
				</ScannerButton>
			)}
		</Show>
	);
}

function ScannerButton(props: {
	status: ScannerCaptureStatus;
	children: JSX.Element;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<ActivityButton
			label={t("common:pages.scanner")}
			icon={<Image path={navIconUrl("scanner")} size={20} alt="" />}
			corner={
				props.status === "running" ? (
					<RecDot />
				) : props.status === "error" ? (
					<ActivityBadge kind="error" />
				) : null
			}
			class={props.status === "idle" ? styles.idle : undefined}
		>
			{props.children}
		</ActivityButton>
	);
}
