// twin-of: SetLength.tsx@b4375eaab585
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { BroadcastMatch } from "../broadcast-types";

/** "Bo5" or "Play all 3". */
export function SetLength(props: {
	match: Pick<BroadcastMatch, "countType" | "count">;
}) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<>
			{props.match.countType === "BEST_OF"
				? t("broadcast:overlay.bestOf", { count: props.match.count })
				: t("broadcast:overlay.playAll", { count: props.match.count })}
		</>
	);
}
