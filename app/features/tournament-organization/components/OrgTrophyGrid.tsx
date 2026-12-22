import { createMemo, createSignal, For, Loading, Show } from "solid-js";
import { Divider } from "~/components/Divider";
import * as trophyQueries from "~/features/trophies/api/trophy-queries";
import {
	Trophy,
	TrophyContextProvider,
	TrophyGrid,
} from "~/features/trophies/components/Trophy";
import { TrophyShowcaseModal } from "~/features/trophies/components/TrophyShowcase";
import { TrophyTournamentHistory } from "~/features/trophies/components/TrophyTournamentHistory";
import { useProgressiveRender } from "~/features/trophies/trophies-utils";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { ActiveOrganizationData } from "../api/organization-queries";
import styles from "./OrgTrophyGrid.module.css";

type OrgTrophy = ActiveOrganizationData["trophies"][number];

/** Grid of the trophies an organization hands out, each opening a showcase with its tournament history. */
export function OrgTrophyGrid(props: { trophies: OrgTrophy[] }) {
	const visibleCount = useProgressiveRender(
		() => props.trophies.length,
		() => "",
	);
	const [openTrophy, setOpenTrophy] = createSignal<OrgTrophy | null>(null);

	return (
		<TrophyContextProvider>
			<TrophyGrid>
				<For each={props.trophies} keyed={(trophy) => trophy.id}>
					{(trophy, i) => (
						<button
							type="button"
							onClick={() => setOpenTrophy(trophy())}
							aria-label={trophy().name}
						>
							<Trophy
								model={trophy().model}
								tier={trophy().tier}
								tentativeTier={trophy().tentativeTier}
								preview
								deferred={i() >= visibleCount()}
							/>
						</button>
					)}
				</For>
			</TrophyGrid>
			<Show when={openTrophy()} keyed>
				{(trophy) => (
					<TrophyShowcaseModal
						trophy={trophy}
						onClose={() => setOpenTrophy(null)}
					>
						<TrophyModalTournaments trophyId={trophy.id} />
					</TrophyShowcaseModal>
				)}
			</Show>
		</TrophyContextProvider>
	);
}

function TrophyModalTournaments(props: { trophyId: number }) {
	const { t } = useTranslation(["trophies"]);
	const tournaments = createMemo(() =>
		trophyQueries.trophyTournaments(props.trophyId),
	);

	return (
		<Loading fallback={null}>
			<Show when={tournaments().length > 0}>
				<div class={styles.modalTournaments}>
					<Divider smallText>{t("trophies:details.tournamentHistory")}</Divider>
					<TrophyTournamentHistory tournaments={tournaments()} />
				</div>
			</Show>
		</Loading>
	);
}
