import type { JSX } from "@solidjs/web";
import { For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { ModeImage } from "~/components/Image";
import { LocaleTime } from "~/components/LocaleTime";
import { MapPoolStages } from "~/components/MapPoolStages";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { ModeWithStage } from "~/modules/in-game-lists/types";
import { tournamentRulesPage } from "~/utils/urls";
import { useLobbyView } from "../lobbies-hooks";
import styles from "./LobbyDetails.module.css";

/** The lobby's settings and the host's description of it. */
export function LobbyDetails() {
	const { t } = useTranslation(["lobbies"]);
	const { data } = useLobbyView();

	const mapsTournament = () => {
		const { mapsTournamentId: id, mapsTournamentName: name } = data().lobby;

		return id && name ? { id, name } : null;
	};
	const weaponRandomizer = () => {
		const randomizer = data().lobby.weaponRandomizer;

		return randomizer === "OFF" ? null : randomizer;
	};

	return (
		<div class={styles.root} data-testid="lobby-details">
			<div class={styles.infoRow}>
				<DetailsItem label={t("lobbies:card.start")}>
					<LocaleTime
						inline
						date={data().lobby.startsAt}
						options={{
							weekday: "short",
							month: "short",
							day: "numeric",
							hour: "numeric",
							minute: "numeric",
						}}
					/>
				</DetailsItem>
				<DetailsItem label={t("lobbies:details.bestOf")}>
					Bo{data().lobby.bestOf}
				</DetailsItem>
				<DetailsItem label={t("lobbies:details.modes")}>
					<For each={data().lobby.modes}>
						{(mode) => <ModeImage mode={mode} size={20} />}
					</For>
				</DetailsItem>
				<Show when={data().lobby.mapPool}>
					{(mapPool) => (
						<DetailsItem label={t("lobbies:details.mapPool")}>
							<LobbyMapPool mapPool={mapPool()} tournament={mapsTournament()} />
						</DetailsItem>
					)}
				</Show>
				<DetailsItem label={t("lobbies:details.roomSize")}>
					{data().lobby.roomSize}
				</DetailsItem>
				<Show when={weaponRandomizer()}>
					{(randomizer) => (
						<DetailsItem label={t("lobbies:details.weaponRandomizer")}>
							<span data-testid="lobby-weapon-randomizer">
								{t(`lobbies:weaponRandomizer.${randomizer()}`)}
							</span>
						</DetailsItem>
					)}
				</Show>
				{data().lobby.isApplicationRequired ? (
					<DetailsItem label={t("lobbies:details.joining")}>
						<span data-testid="lobby-application-required">
							{t("lobbies:details.joining.application")}
						</span>
					</DetailsItem>
				) : null}
			</div>
			{data().lobby.description ? (
				<p class={styles.description} data-testid="lobby-description">
					{data().lobby.description}
				</p>
			) : null}
		</div>
	);
}

/** A link to the tournament's rules page, where its map pool shows, or a popover with the custom pool. */
function LobbyMapPool(props: {
	mapPool: ModeWithStage[];
	tournament: { id: number; name: string } | null;
}) {
	const { t } = useTranslation(["lobbies"]);

	return (
		<Show
			when={props.tournament}
			fallback={
				<SendouPopover
					popoverClassName={styles.mapPoolPopover}
					trigger={
						<SendouButton
							variant="minimal"
							size="small"
							class="h-max"
							data-testid="lobby-map-pool-button"
						>
							{t("lobbies:details.mapPoolCount", {
								count: props.mapPool.length,
							})}
						</SendouButton>
					}
				>
					<MapPoolStages mapPool={new MapPool(props.mapPool)} />
				</SendouPopover>
			}
		>
			{(tournament) => (
				<a
					href={tournamentRulesPage(tournament().id)}
					data-testid="lobby-map-pool-link"
				>
					{tournament().name}
				</a>
			)}
		</Show>
	);
}

function DetailsItem(props: { label: string; children: JSX.Element }) {
	return (
		<div class={styles.infoItem}>
			<div class={styles.infoLabel}>{props.label}</div>
			<div class={styles.infoValue}>{props.children}</div>
		</div>
	);
}
