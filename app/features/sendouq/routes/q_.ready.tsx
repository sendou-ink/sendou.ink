import { revalidate } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { differenceInSeconds } from "date-fns";
import { createEffect, For, Repeat } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { Check, Hourglass } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
import {
	UserCard,
	UserCardsContext,
	useUserCardData,
} from "~/features/user-card/components/UserCard";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import { formatMinutesSeconds } from "~/utils/duration";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { inGameNameWithoutDiscriminator } from "~/utils/strings";
import { navIconUrl, SENDOUQ_READY_PAGE } from "~/utils/urls";
import * as mutations from "../api/q-mutations";
import * as queries from "../api/q-queries";
import { GroupLeaver } from "../components/GroupLeaver";
import type { SQOwnGroup } from "../core/SendouQ.server";
import { SENDOUQ, sqGroupChannel } from "../q-constants";
import styles from "./q_.ready.module.css";

export const route = defineFileRoute("/q/ready", {
	preload: () => {
		void queries.sqReadyCheck();
	},
});

const EXPIRED_REVALIDATION_RETRY_MS = 5000;
const READY_CHECK_SECONDS = SENDOUQ.READY_CHECK_MINUTES * 60;
const COUNTDOWN_RING_RADIUS = 54;
const COUNTDOWN_RING_CIRCUMFERENCE = 2 * Math.PI * COUNTDOWN_RING_RADIUS;

export const handle: SendouRouteHandle = {
	i18n: ["q", "user"],
	breadcrumb: () => ({
		imgPath: navIconUrl("sendouq"),
		href: SENDOUQ_READY_PAGE,
		type: "IMAGE",
	}),
};

export default function QReadyPage() {
	const { t } = useTranslation(["q"]);
	const user = useUser();
	const data = createLiveData(queries.sqReadyCheck);
	const confirmReady = useMutation(mutations.confirmReady);

	useEventsTopic(() => sqGroupChannel(data().group.id));
	useLiveQueries([queries.sqReadyCheck.key]);

	useMetaTags(() => ({
		title: "SendouQ - Ready Check",
		image: ogPageImage("sendouq"),
	}));

	const ownIsReady = () => {
		const userId = user()?.id;
		return typeof userId === "number"
			? data().readyUserIds.includes(userId)
			: false;
	};

	return (
		<UserCardsContext value={() => data().userCards}>
			<Main class={styles.page}>
				<div class="stack md items-center">
					<Countdown expiresAt={data().expiresAt} />
					<h2 class={styles.header}>{t("q:ready.header")}</h2>
				</div>
				<div class="stack md items-center">
					{!ownIsReady() ? (
						<SendouButton
							size="big"
							isPending={confirmReady.pending()}
							onClick={() => void confirmReady()}
						>
							{t("q:ready.actions.ready")}
						</SendouButton>
					) : null}
					<GroupLeaver type="LEAVE_GROUP" />
				</div>
				<div class={styles.sides}>
					<OwnGroupRoster
						members={data().group.members}
						readyUserIds={data().readyUserIds}
					/>
					<div class={styles.versus} aria-hidden="true">
						VS
					</div>
					<OpponentStatus
						memberCount={data().theirGroup.memberCount}
						readyCount={data().theirGroup.readyCount}
					/>
				</div>
			</Main>
		</UserCardsContext>
	);
}

function Countdown(props: { expiresAt: number }) {
	const now = useAutoRerender("second");

	const secondsLeft = () =>
		Math.max(
			0,
			differenceInSeconds(databaseTimestampToDate(props.expiresAt), now()),
		);

	let lastRevalidatedAt: number | null = null;
	let isRevalidating = false;
	createEffect(
		() => ({ isOver: secondsLeft() === 0, nowMs: now().getTime() }),
		({ isOver, nowMs }) => {
			// the ready check is resolved when someone asks for its state, so being
			// the one who ran out of time we ask
			if (!isOver || isRevalidating) return;

			// a device clock running ahead of the server's sees the countdown end before it actually does
			if (
				lastRevalidatedAt !== null &&
				nowMs - lastRevalidatedAt < EXPIRED_REVALIDATION_RETRY_MS
			) {
				return;
			}

			lastRevalidatedAt = nowMs;
			isRevalidating = true;
			void Promise.resolve(revalidate(queries.sqReadyCheck.key)).finally(() => {
				isRevalidating = false;
			});
		},
	);

	const timeLeftRatio = () => secondsLeft() / READY_CHECK_SECONDS;

	return (
		<div
			class={[
				styles.countdown,
				{ [styles.countdownUrgent]: secondsLeft() <= 60 },
			]}
			data-testid="ready-check-countdown"
		>
			<svg
				viewBox="0 0 120 120"
				class={styles.countdownRing}
				aria-hidden="true"
			>
				<circle
					cx="60"
					cy="60"
					r={COUNTDOWN_RING_RADIUS}
					class={styles.countdownRingTrack}
				/>
				<circle
					cx="60"
					cy="60"
					r={COUNTDOWN_RING_RADIUS}
					class={styles.countdownRingLeft}
					stroke-dasharray={String(COUNTDOWN_RING_CIRCUMFERENCE)}
					stroke-dashoffset={
						COUNTDOWN_RING_CIRCUMFERENCE * (1 - timeLeftRatio())
					}
				/>
			</svg>
			<span class={styles.countdownTime}>
				{formatMinutesSeconds(secondsLeft())}
			</span>
		</div>
	);
}

function OwnGroupRoster(props: {
	members: SQOwnGroup["members"];
	readyUserIds: number[];
}) {
	return (
		<section class={styles.side} data-testid="ready-check-own-group">
			<ul class={styles.roster}>
				<For each={props.members} keyed={(member) => member.id}>
					{(member) => (
						<RosterMember
							member={member()}
							isReady={props.readyUserIds.includes(member().id)}
						/>
					)}
				</For>
			</ul>
		</section>
	);
}

function RosterMember(props: {
	member: SQOwnGroup["members"][number];
	isReady: boolean;
}) {
	const { t } = useTranslation(["q"]);
	const cardData = useUserCardData(() => props.member.id);

	return (
		<li
			class={[styles.member, { [styles.memberReady]: props.isReady }]}
			data-testid={props.isReady ? "member-ready" : "member-not-ready"}
		>
			<UserCard
				userId={props.member.id}
				withMutualFriends
				class={styles.memberIdentity}
			>
				<span class={styles.memberAvatar}>
					<Avatar
						user={props.member}
						size="sm"
						sentiment={cardData()?.privateNote?.sentiment}
					/>
					<span class={styles.memberStateIcon}>
						{props.isReady ? (
							<Check aria-label={t("q:ready.member.ready")} />
						) : (
							<Hourglass aria-label={t("q:ready.member.waiting")} />
						)}
					</span>
				</span>
				<span class={[styles.memberName, "truncate"]}>
					{props.member.inGameName
						? inGameNameWithoutDiscriminator(props.member.inGameName)
						: props.member.username}
				</span>
			</UserCard>
		</li>
	);
}

function OpponentStatus(props: { memberCount: number; readyCount: number }) {
	const { t } = useTranslation(["q"]);

	return (
		<section
			class={[styles.side, styles.opponent]}
			data-testid="ready-check-opponent"
		>
			<div class={styles.opponentHeading}>
				<h3 class={styles.opponentLabel}>{t("q:ready.opponent")}</h3>
				<span class={styles.opponentCount}>
					{t("q:ready.readyCount", {
						ready: props.readyCount,
						total: props.memberCount,
					})}
				</span>
			</div>
			<div class={styles.pips} aria-hidden="true">
				<Repeat count={props.memberCount}>
					{(i) => (
						<span
							class={[styles.pip, { [styles.pipReady]: i < props.readyCount }]}
						/>
					)}
				</Repeat>
			</div>
		</section>
	);
}
