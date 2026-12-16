import { createMemo, For, Show } from "solid-js";
import { TierImage, WeaponImage } from "~/components/Image";
import { Main } from "~/components/Main";
import {
	StreamCard,
	StreamCardUser,
} from "~/features/live-streams/components/StreamCard";
import { StreamsPage } from "~/features/live-streams/components/StreamsPage";
import { useLoaderData } from "~/glue/matches";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import type { MetaFunction } from "~/utils/http";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { sendouQMatchPage } from "~/utils/urls";
import type { loader } from "../loaders/q.streams.server";
import styles from "./q.streams.module.css";

export const handle: SendouRouteHandle = {
	i18n: ["q"],
};

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "SendouQ - Streams",
		description: "Streams of SendouQ matches in progress.",
		image: ogPageImage("sendouq"),
		location: args.location,
	});
};

export default function SendouQStreamsPage() {
	const { t } = useTranslation(["q"]);
	const data = useLoaderData<typeof loader>();

	return (
		<Main>
			<StreamsPage navItem="sendouq" emptyText={t("q:streams.noStreams")}>
				<For
					each={data.streams}
					keyed={(streamedMatch) => streamedMatch.user.id}
				>
					{(streamedMatch) => (
						<StreamCard
							streamer={streamedMatch()}
							title={<StreamCardUser user={streamedMatch().user} />}
							screenLegal={
								data.showsScreenLegality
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
