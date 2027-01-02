import { Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { VenueLocaleTime } from "~/components/VenueLocaleTime";
import { useUser } from "~/features/auth/core/user";
import { useTournament } from "~/features/tournament/tournament-context";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useBracketsPage } from "../brackets-page-context";
import styles from "./BracketCheckIn.module.css";

/** Prompts the viewer's team to check in to a follow-up bracket; other progress states live in the header status indicator. */
export function BracketCheckIn(props: { bracketIdx: number }) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const user = useUser();
	const { checkInToBracket } = useBracketsPage();

	const bracketMeta = () => tournament().bracketMetaByIdx(props.bracketIdx);

	return (
		<Show when={bracketMeta()}>
			{(bracket) => (
				<div class={styles.checkIn} data-testid="bracket-check-in">
					{t("tournament:bracket.checkIn.title", { bracket: bracket().name })}
					{tournament().canCheckInToBracket(bracket().idx, user()) ? (
						<SendouButton
							size="small"
							variant="minimal"
							testId="check-in-bracket-button"
							isPending={checkInToBracket.pending()}
							onClick={() =>
								checkInToBracket({
									tournamentId: tournament().ctx.id,
									bracketIdx: bracket().idx,
								})
							}
						>
							{t("tournament:pre.checkIn.button")}
						</SendouButton>
					) : bracket().startTime &&
						Temporal.Instant.compare(
							bracket().startTime!,
							Temporal.Now.instant(),
						) >= 0 ? (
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
					) : bracket().startTime &&
						Temporal.Instant.compare(
							bracket().startTime!,
							Temporal.Now.instant(),
						) < 0 ? (
						<span class="text-warning">
							{t("tournament:bracket.checkIn.over")}
						</span>
					) : null}
				</div>
			)}
		</Show>
	);
}
