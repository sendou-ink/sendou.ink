// twin-of: BracketCheckIn.tsx@73a2a40b77c8
import { Show } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { VenueLocaleTime } from "~/components/VenueLocaleTime";
import { useUser } from "~/features/auth/core/user";
import { useTournament } from "~/features/tournament/tournament-context";
import { bracketSchema } from "~/features/tournament-bracket/tournament-bracket-schemas";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./BracketCheckIn.module.css";

/** Prompts the viewer's team to check in to a follow-up bracket; other progress states live in the header status indicator. */
export function BracketCheckIn(props: { bracketIdx: number }) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const user = useUser();

	const bracketMeta = () => tournament().bracketMetaByIdx(props.bracketIdx);

	return (
		<Show when={bracketMeta()}>
			{(bracket) => (
				<div class={styles.checkIn} data-testid="bracket-check-in">
					{t("tournament:bracket.checkIn.title", { bracket: bracket().name })}
					{tournament().canCheckInToBracket(bracket().idx, user()) ? (
						<ActionButton
							schema={bracketSchema}
							action="BRACKET_CHECK_IN"
							fields={{ bracketIdx: bracket().idx }}
							size="small"
							variant="minimal"
							testId="check-in-bracket-button"
						>
							{t("tournament:pre.checkIn.button")}
						</ActionButton>
					) : bracket().startTime && bracket().startTime! > new Date() ? (
						<span class="text-lighter text-xxs">
							{t("tournament:bracket.checkIn.opens")}{" "}
							<VenueLocaleTime
								date={tournament().bracketCheckInStartsAt(bracket().idx)!}
								to={bracket().startTime!}
								options={{
									hour: "numeric",
									minute: "numeric",
									weekday: "short",
								}}
								venueTimezone={tournament().venue?.timezone}
								inline
							/>
						</span>
					) : bracket().startTime && bracket().startTime! < new Date() ? (
						<span class="text-warning">
							{t("tournament:bracket.checkIn.over")}
						</span>
					) : null}
				</div>
			)}
		</Show>
	);
}
