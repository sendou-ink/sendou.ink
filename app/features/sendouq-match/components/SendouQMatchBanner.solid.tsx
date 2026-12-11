// twin-of: SendouQMatchBanner.tsx@c99de14b2f40
import { differenceInMinutes } from "date-fns";
import { Show } from "solid-js";
import { Ban } from "~/components/icons/lucide";
import {
	IconBanner,
	MatchBanner,
	MatchBannerContainer,
	MatchBannerVotersBadge,
	MultiMatchBanner,
	preloadStageBanners,
} from "~/components/match-page/MatchBanner";
import { MatchBannerBottomRow } from "~/components/match-page/MatchBannerBottomRow";
import { MatchBannerStartedAt } from "~/components/match-page/MatchBannerStartedAt";
import { MatchBannerTimer } from "~/components/match-page/MatchBannerTimer";
import { MatchBannerTopRow } from "~/components/match-page/MatchBannerTopRow";
import { resolveRoomPass } from "~/components/match-page/utils";
import { useUser } from "~/features/auth/core/user";
import { SENDOUQ_BEST_OF } from "~/features/sendouq/q-constants";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import { resolveGroupNames } from "../core/match-timeline";
import * as SendouQMatch from "../core/SendouQMatch";
import type { SendouQMatchLoaderData } from "../loaders/q.match.$id.server";

export function SendouQMatchBanner(props: { data: SendouQMatchLoaderData }) {
	const { t } = useTranslation(["q"]);
	const user = useUser();

	const match = () => props.data.match;

	const cancelRequesterName = () => {
		if (!match().cancelRequestedByUserId) return undefined;

		const cancelRequesterSide = SendouQMatch.resolveGroupMemberOf({
			groupAlpha: match().groupAlpha,
			groupBravo: match().groupBravo,
			userId: match().cancelRequestedByUserId,
		});
		const groupNames = resolveGroupNames(match(), t);

		return cancelRequesterSide === "ALPHA"
			? groupNames.alpha
			: groupNames.bravo;
	};

	const awaitingConfirmation = () =>
		!match().isLocked && SendouQMatch.score(match()).isDecisive;

	const isFinished = () => Boolean(match().isLocked) || awaitingConfirmation();

	preloadStageBanners(() =>
		isFinished()
			? []
			: match()
					.mapList.filter((map) => map.winnerGroupId === null)
					.map((map) => map.stageId),
	);

	const isParticipant = () =>
		Boolean(
			SendouQMatch.resolveGroupMemberOf({
				groupAlpha: match().groupAlpha,
				groupBravo: match().groupBravo,
				userId: user()?.id,
			}),
		);

	const joinPool = () =>
		isParticipant() ? `SQ${String(match().id).at(-1)}` : null;
	const joinPass = () => (isParticipant() ? resolveRoomPass(match().id) : null);

	return (
		<MatchBannerContainer>
			<SendouQMatchBannerTopRow
				data={props.data}
				awaitingConfirmation={awaitingConfirmation()}
			/>
			<Show
				when={!isFinished()}
				fallback={
					match().isCanceled ? (
						<IconBanner
							icon={<Ban size={32} />}
							header={t("q:match.canceled")}
						/>
					) : (
						<MultiMatchBanner
							stageIds={match()
								.mapList.filter((m) => m.winnerGroupId !== null)
								.map((m) => m.stageId)}
						/>
					)
				}
			>
				{cancelRequesterName() ? (
					<IconBanner
						icon={<Ban size={32} />}
						header={t("q:match.cancelRequested")}
						subtitle={t("q:match.cancelRequested.subtitle", {
							teamName: cancelRequesterName(),
						})}
						joinPool={joinPool()}
						joinPass={joinPass()}
					/>
				) : (
					<Show when={match().currentMap}>
						{(currentMap) => (
							<MatchBanner
								stageId={currentMap().stageId}
								mode={currentMap().mode}
								screenLegal={!match().noScreen}
								joinPool={joinPool()}
								joinPass={joinPass()}
							>
								<MatchBannerVotersBadge voters={currentMap().voters} />
							</MatchBanner>
						)}
					</Show>
				)}
			</Show>
			{!match().isLocked ? (
				<MatchBannerBottomRow
					games={match().mapList.map((map) => ({
						mode: map.mode,
					}))}
					activeRosters={{
						alpha: match().groupAlpha.members,
						bravo: match().groupBravo.members,
					}}
				/>
			) : null}
		</MatchBannerContainer>
	);
}

function SendouQMatchBannerTopRow(props: {
	data: SendouQMatchLoaderData;
	awaitingConfirmation: boolean;
}) {
	const now = useAutoRerender("ten seconds");

	const match = () => props.data.match;
	const score = () => SendouQMatch.score(match());

	const startedAt = () => databaseTimestampToDate(match().createdAt);

	const lastMapReportedAt = () =>
		match().mapList.reduce<number | null>(
			(acc, m) =>
				m.reportedAt && (!acc || m.reportedAt > acc) ? m.reportedAt : acc,
			null,
		);
	const lastReportAt = () => {
		const reportedAt = lastMapReportedAt();
		return reportedAt ? databaseTimestampToDate(reportedAt) : startedAt();
	};

	return (
		<MatchBannerTopRow
			score={{
				alpha: score().alphaWins,
				bravo: score().bravoWins,
				isFinal: Boolean(match().isLocked),
				count: SENDOUQ_BEST_OF,
				bestOf: true,
			}}
		>
			{match().isLocked || props.awaitingConfirmation ? (
				<MatchBannerStartedAt
					time={startedAt()}
					endTime={
						lastMapReportedAt()
							? databaseTimestampToDate(lastMapReportedAt()!)
							: null
					}
				/>
			) : (
				<MatchBannerTimer
					time={{
						currentMinutes: Math.max(
							0,
							differenceInMinutes(now(), lastReportAt()),
						),
						totalMinutes: Math.max(0, differenceInMinutes(now(), startedAt())),
					}}
				/>
			)}
		</MatchBannerTopRow>
	);
}
