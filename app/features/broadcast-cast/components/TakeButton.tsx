import { ChevronsLeft } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { ActionButton } from "~/components/ActionButton";
import { BROADCAST_TAKE_AFTER_AUTO_TAKE_MS } from "~/features/broadcast/broadcast-constants";
import { broadcastActionSchema } from "../broadcast-cast-schemas";
import type { CastBroadcastState } from "../broadcast-cast-types";

/**
 * Puts Next on air. A held key takes only once, and a press `onPress` refuses (see {@link useTakePress}) is ignored.
 */
export function TakeButton({
	state,
	canTake,
	onPress,
	className,
	formClassName,
}: {
	state: CastBroadcastState;
	canTake: boolean;
	/** From {@link useTakePress}, `false` when the press is ignored. */
	onPress: () => boolean;
	className?: string;
	formClassName?: string;
}) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<ActionButton
			schema={broadcastActionSchema}
			action="TAKE"
			fields={takeFields(state)}
			size="big"
			icon={<ChevronsLeft />}
			isDisabled={!canTake}
			className={className}
			formClassName={formClassName}
			testId="broadcast-take-button"
			onKeyDown={(event) => {
				if (event.repeat) event.preventDefault();
			}}
			onClick={(event) => {
				if (!onPress()) event.preventDefault();
			}}
		>
			{t("broadcast:dashboard.take")}
		</ActionButton>
	);
}

/**
 * Decides whether a Take press of this dashboard goes through: a press right after Next went on air by itself or by
 * another producer is refused, as it was meant for what is on air now and would take what came after it. One per
 * dashboard, shared by everything there that takes (the button, the Stream Deck), so their presses count as its own.
 */
export function useTakePress({
	state,
	clockOffsetMs,
}: {
	state: CastBroadcastState;
	/** Server clock minus this browser's. */
	clockOffsetMs: number;
}) {
	// the takeId this dashboard's last press would make, so a Take from elsewhere is told apart
	const [ownTakeId, setOwnTakeId] = React.useState<number | null>(null);

	// an automatic Take is never this dashboard's, even one landing as its own press was refused
	const isTakenElsewhere =
		state.takenBy !== "producer" || state.takeId !== ownTakeId;

	return () => {
		const serverNow = Date.now() + clockOffsetMs;
		if (
			isTakenElsewhere &&
			state.takenAt !== null &&
			serverNow - state.takenAt < BROADCAST_TAKE_AFTER_AUTO_TAKE_MS
		) {
			return false;
		}

		setOwnTakeId(state.takeId + 1);
		return true;
	};
}

/** What a Take posts besides its `_action`. */
export function takeFields(state: CastBroadcastState) {
	return {
		takeId: state.takeId,
		matchId: state.match?.id,
		resultCount: state.match?.progress.next.resultCount,
	};
}
