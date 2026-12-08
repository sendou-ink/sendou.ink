// twin-of: tournament-stations-hooks.ts@2e1cd28623b0
import type { Accessor } from "solid-js";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { EtaRange } from "./core/EtaSimulation";
import * as StartsIn from "./core/StartsIn";

/** Minute ticks on the clock's full minutes. */
const MINUTE_TICKS = { alignTo: new Date(0) };

/**
 * Estimated time until the match starts as text e.g. "~15–25 min", counted down every minute. `null` when it's due
 * now, too far out to show or before hydration (the server's clock is not the viewer's).
 */
export function useStartsInText(
	eta: Accessor<EtaRange | null | undefined>,
): Accessor<string | null> {
	const formatStartsIn = useFormatStartsIn();
	const now = useAutoRerender("minute", MINUTE_TICKS);
	const isHydrated = useHydrated();

	return () => {
		const range = eta();
		if (!range || !isHydrated()) return null;

		const minutes = StartsIn.minutesFromNow(range, now().getTime());
		if (!minutes || minutes.max === 0) return null;

		return formatStartsIn(minutes);
	};
}

/** Formats minutes until a match starts ({@link StartsIn.minutesFromNow}) e.g. "~15–25 min". */
export function useFormatStartsIn() {
	const { t } = useTranslation(["common"]);

	return (minutes: { min: number; max: number }) =>
		minutes.min === minutes.max
			? t("common:startsIn.exact", { minutes: minutes.max })
			: t("common:startsIn.range", minutes);
}
