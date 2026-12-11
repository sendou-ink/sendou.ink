// twin-of: ScrimMatchBanner.tsx@206e1a78b927
import { Show } from "solid-js";
import { Ban, Swords } from "~/components/icons/lucide";
import {
	IconBanner,
	MatchBanner,
	MatchBannerContainer,
} from "~/components/match-page/MatchBanner";
import { MatchBannerScheduledTime } from "~/components/match-page/MatchBannerScheduledTime";
import { MatchBannerTopRow } from "~/components/match-page/MatchBannerTopRow";
import { resolveRoomPass } from "~/components/match-page/utils";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import * as Scrim from "../core/Scrim";
import type { loader } from "../loaders/scrims.$id.server";

export function ScrimMatchBanner() {
	const { t } = useTranslation(["scrims"]);
	const data = useLoaderData<typeof loader>();

	const screenLegal = () => !data.anyUserPrefersNoScreen;
	const joinPool = () => Scrim.resolvePoolCode(data.post.id);
	const joinPass = () => resolveRoomPass(data.post.id);

	return (
		<MatchBannerContainer>
			<ScrimMatchBannerTopRow />
			<Show
				when={data.post.canceled}
				fallback={
					<Show
						when={data.mapByMap.currentMap}
						fallback={
							<IconBanner
								icon={<Swords size={32} />}
								header={t("scrims:banner.freeForm.header")}
								subtitle={t("scrims:banner.freeForm.subtitle")}
								screenLegal={screenLegal()}
								joinPool={joinPool()}
								joinPass={joinPass()}
							/>
						}
					>
						{(currentMap) => (
							<MatchBanner
								stageId={currentMap().stageId}
								mode={currentMap().mode}
								screenLegal={screenLegal()}
								joinPool={joinPool()}
								joinPass={joinPass()}
							/>
						)}
					</Show>
				}
			>
				{(canceled) => (
					<IconBanner
						icon={<Ban size={32} />}
						header={t("scrims:banner.canceled.header", {
							user: canceled().byUser.username,
						})}
						subtitle={t("scrims:banner.canceled.subtitle", {
							reason: canceled().reason,
						})}
					/>
				)}
			</Show>
		</MatchBannerContainer>
	);
}

function ScrimMatchBannerTopRow() {
	const data = useLoaderData<typeof loader>();

	return (
		<MatchBannerTopRow>
			<MatchBannerScheduledTime
				time={databaseTimestampToDate(data.post.startsAt)}
			/>
		</MatchBannerTopRow>
	);
}
