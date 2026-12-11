// twin-of: OrgTrophyGrid.tsx@db4372943375
import { createSignal, For, onSettled, Show } from "solid-js";
import { Divider } from "~/components/Divider";
import {
	Trophy,
	TrophyContextProvider,
	TrophyGrid,
} from "~/features/trophies/components/Trophy";
import { TrophyShowcaseModal } from "~/features/trophies/components/TrophyShowcase";
import { TrophyTournamentHistory } from "~/features/trophies/components/TrophyTournamentHistory";
import type { TrophyTournamentsLoaderData } from "~/features/trophies/routes/trophies.$id.tournaments";
import { useProgressiveRender } from "~/features/trophies/trophies-utils";
import { useFetcher } from "~/glue/fetcher";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SerializeFrom } from "~/utils/remix";
import { trophyTournamentsPage } from "~/utils/urls";
import type { loader } from "../loaders/org.$slug.server";
import styles from "./OrgTrophyGrid.module.css";

type OrgTrophy = SerializeFrom<typeof loader>["trophies"][number];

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
	const fetcher = useFetcher<TrophyTournamentsLoaderData>();

	onSettled(() => {
		void fetcher.load(trophyTournamentsPage(props.trophyId));
	});

	return (
		<Show
			when={
				fetcher.data()?.tournaments.length ? fetcher.data()!.tournaments : null
			}
		>
			{(tournaments) => (
				<div class={styles.modalTournaments}>
					<Divider smallText>{t("trophies:details.tournamentHistory")}</Divider>
					<TrophyTournamentHistory tournaments={tournaments()} />
				</div>
			)}
		</Show>
	);
}
