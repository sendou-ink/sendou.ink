// twin-of: BroadcastOnAirGuard.tsx@640e38fc7642
import type { JSX } from "@solidjs/web";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	OBS_TOO_OLD_ID,
	ON_AIR_GUARD_MARKER,
	onAirGuardScript,
} from "../broadcast-on-air";

// inline styles: the card shows exactly when the page's own scripts and styles can't be relied on, written for
// browsers years old
const CARD_STYLE: JSX.CSSProperties = {
	position: "fixed",
	top: "0",
	right: "0",
	bottom: "0",
	left: "0",
	"z-index": "2147483647",
	display: "grid",
	"place-items": "center",
	background: "rgba(0, 0, 0, 0.6)",
	"font-family": "Arial, sans-serif",
};

const CARD_BODY_STYLE: JSX.CSSProperties = {
	"max-width": "60vw",
	padding: "4vh 4vw",
	"border-radius": "1.5vh",
	"border-top": "1vh solid #ff3f8f",
	background: "#10121f",
	color: "#ffffff",
	"text-align": "center",
};

/**
 * Guards a page OBS shows, see `onAirGuardScript`: the card telling the producer to update OBS (shown by the script
 * when the browser is too old) and the script itself. Rendered before the page's content so the script runs first.
 */
export function BroadcastOnAirGuard() {
	const { t } = useTranslation(["broadcast"]);

	return (
		<>
			<div id={OBS_TOO_OLD_ID} hidden>
				<div style={CARD_STYLE}>
					<div style={CARD_BODY_STYLE}>
						<div style={{ "font-size": "6vh", "font-weight": "700" }}>
							{t("broadcast:overlay.obsTooOld.title")}
						</div>
						<div style={{ "font-size": "3vh", "margin-top": "2vh" }}>
							{t("broadcast:overlay.obsTooOld.description")}
						</div>
					</div>
				</div>
			</div>
			<script {...{ [ON_AIR_GUARD_MARKER]: "" }} innerHTML={onAirGuardScript} />
		</>
	);
}
