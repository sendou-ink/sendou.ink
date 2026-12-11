// twin-of: TakeButton.tsx@f95447c1a458
import { ActionButton } from "~/components/ActionButton";
import { ChevronsLeft } from "~/components/icons/lucide";
import { BROADCAST_TAKE_AFTER_AUTO_TAKE_MS } from "~/features/broadcast/broadcast-constants";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { broadcastActionSchema } from "../broadcast-cast-schemas";
import type { CastBroadcastState } from "../broadcast-cast-types";

/**
 * Puts Next on air. A held key takes only once, and a press `onPress` refuses (see {@link useTakePress}) is ignored.
 */
export function TakeButton(props: {
	state: CastBroadcastState;
	canTake: boolean;
	/** From {@link useTakePress}, `false` when the press is ignored. */
	onPress: () => boolean;
	class?: string;
	formClassName?: string;
}) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<ActionButton
			schema={broadcastActionSchema}
			action="TAKE"
			fields={takeFields(props.state)}
			size="big"
			icon={<ChevronsLeft />}
			isDisabled={!props.canTake}
			class={props.class}
			formClassName={props.formClassName}
			testId="broadcast-take-button"
			onKeyDown={(event) => {
				if (event.repeat) event.preventDefault();
			}}
			onClick={(event) => {
				if (!props.onPress()) event.preventDefault();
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
 * `state` and `clockOffsetMs` are accessors.
 */
export function useTakePress(options: {
	state: () => CastBroadcastState;
	/** Server clock minus this browser's. */
	clockOffsetMs: () => number;
}) {
	// the takeId this dashboard's last press would make, so a Take from elsewhere is told apart
	let ownTakeId: number | null = null;

	return () => {
		const state = options.state();
		// an automatic Take is never this dashboard's, even one landing as its own press was refused
		const isTakenElsewhere =
			state.takenBy !== "producer" || state.takeId !== ownTakeId;
		const serverNow = Date.now() + options.clockOffsetMs();
		if (
			isTakenElsewhere &&
			state.takenAt !== null &&
			serverNow - state.takenAt < BROADCAST_TAKE_AFTER_AUTO_TAKE_MS
		) {
			return false;
		}

		ownTakeId = state.takeId + 1;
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
