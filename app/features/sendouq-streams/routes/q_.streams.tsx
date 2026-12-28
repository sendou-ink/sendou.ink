import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, For, Show } from "solid-js";
import { TierImage, WeaponImage } from "~/components/Image";
import { Main } from "~/components/Main";
import {
	StreamCard,
	StreamCardUser,
} from "~/features/live-streams/components/StreamCard";
import { StreamsPage } from "~/features/live-streams/components/StreamsPage";
import * as queries from "~/features/sendouq/api/q-queries";
import { UserCardsContext } from "~/features/user-card/components/UserCard";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useHydrated } from "~/hooks/useHydrated";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { sendouQMatchPage } from "~/utils/urls";
import styles from "./q_.streams.module.css";

export const route = defineFileRoute("/q/streams", {
	preload: () => void queries.sqStreams(),
});

export const handle: SendouRouteHandle = {
	i18n: ["q"],
};

export default function SendouQStreamsPage() {
	const { t } = useTranslation(["q"]);
	const data = createMemo(() => queries.sqStreams());

	useMetaTags(() => ({
		title: "SendouQ - Streams",
		description: "Streams of SendouQ matches in progress.",
		image: ogPageImage("sendouq"),
	}));

	return (
		<Main>
			<UserCardsContext value={() => data().userCards}>
				<StreamsPage navItem="sendouq" emptyText={t("q:streams.noStreams")}>
					<For
						each={data().streams}
						keyed={(streamedMatch) => streamedMatch.user.id}
					>
						{(streamedMatch) => (
							<StreamCard
								streamer={streamedMatch()}
								title={<StreamCardUser user={streamedMatch().user} />}
								screenLegal={
									data().showsScreenLegality
										? !streamedMatch().match.noScreen
										: undefined
								}
								aside={
									<div class="stack horizontal sm">
										{typeof streamedMatch().weaponSplId === "number" ? (
											<div class={styles.infoCircle}>
												<WeaponImage
													weaponSplId={streamedMatch().weaponSplId!}
													size={24}
													variant="build"
												/>
											</div>
										) : null}
										{streamedMatch().tier ? (
											<div class={styles.infoCircle}>
												<TierImage tier={streamedMatch().tier!} width={24} />
											</div>
										) : null}
									</div>
								}
								footer={
									<div class="text-sm stack horizontal sm">
										<a href={sendouQMatchPage(streamedMatch().match.id)}>
											#{streamedMatch().match.id}
										</a>
										<RelativeStartTime
											startedAt={databaseTimestampToDate(
												streamedMatch().match.createdAt,
											)}
										/>
									</div>
								}
							/>
						)}
					</For>
				</StreamsPage>
			</UserCardsContext>
		</Main>
	);
}

function RelativeStartTime(props: { startedAt: Date }) {
	const { i18n } = useTranslation();
	const isHydrated = useHydrated();
	const now = useAutoRerender();

	const minutesAgo = createMemo(() =>
		Math.floor((props.startedAt.getTime() - now().getTime()) / 1000 / 60),
	);
	const formatted = () => {
		// biome-ignore lint/plugin: relative time in the site language, only rendered in the browser
		const formatter = new Intl.RelativeTimeFormat(i18n.language, {
			style: "short",
		});

		return formatter.format(minutesAgo(), "minute");
	};

	return (
		<Show when={isHydrated()}>
			<span class="text-lighter">{formatted()}</span>
		</Show>
	);
}
