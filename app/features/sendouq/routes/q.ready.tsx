import clsx from "clsx";
import { differenceInSeconds } from "date-fns";
import { Check, Hourglass } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import type { MetaFunction } from "react-router";
import { useLoaderData, useRevalidator } from "react-router";
import * as R from "remeda";
import { ActionButton } from "~/components/ActionButton";
import { Avatar } from "~/components/Avatar";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import { useTopicRevalidation } from "~/features/chat/chat-hooks";
import {
	UserCard,
	useUserCardData,
} from "~/features/user-card/components/UserCard";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { databaseTimestampToDate } from "~/utils/dates";
import { formatMinutesSeconds } from "~/utils/duration";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { inGameNameWithoutDiscriminator } from "~/utils/strings";
import { navIconUrl, SENDOUQ_READY_PAGE } from "~/utils/urls";
import { action } from "../actions/q.ready.server";
import { GroupLeaver } from "../components/GroupLeaver";
import type { SQOwnGroup } from "../core/SendouQ.server";
import { loader } from "../loaders/q.ready.server";
import { readySchema } from "../q-action-schemas";
import { SENDOUQ, sqGroupChannel } from "../q-constants";
import styles from "./q.ready.module.css";

export { action, loader };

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

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "SendouQ - Ready Check",
		image: ogPageImage("sendouq"),
		location: args.location,
	});
};

export default function QReadyPage() {
	const { t } = useTranslation(["q"]);
	const user = useUser();
	const data = useLoaderData<typeof loader>();

	useTopicRevalidation(sqGroupChannel(data.group.id));

	const ownIsReady = user ? data.readyUserIds.includes(user.id) : false;

	return (
		<Main className={styles.page}>
			<div className="stack md items-center">
				<Countdown expiresAt={data.expiresAt} />
				<h2 className={styles.header}>{t("q:ready.header")}</h2>
			</div>
			<div className="stack md items-center">
				{!ownIsReady ? (
					<ActionButton schema={readySchema} action="CONFIRM_READY" size="big">
						{t("q:ready.actions.ready")}
					</ActionButton>
				) : null}
				<GroupLeaver type="LEAVE_GROUP" />
			</div>
			<div className={styles.sides}>
				<OwnGroupRoster
					members={data.group.members}
					readyUserIds={data.readyUserIds}
				/>
				<div className={styles.versus} aria-hidden>
					VS
				</div>
				<OpponentStatus
					memberCount={data.theirGroup.memberCount}
					readyCount={data.theirGroup.readyCount}
				/>
			</div>
		</Main>
	);
}

function Countdown({ expiresAt }: { expiresAt: number }) {
	const now = useAutoRerender("second");
	const revalidator = useRevalidator();

	const secondsLeft = Math.max(
		0,
		differenceInSeconds(databaseTimestampToDate(expiresAt), now),
	);

	const isOver = secondsLeft === 0;
	const nowMs = now.getTime();
	const lastRevalidatedAtRef = React.useRef<number | null>(null);
	React.useEffect(() => {
		// the ready check is resolved when someone asks for its state, so being
		// the one who ran out of time we ask
		if (!isOver || revalidator.state !== "idle") return;

		// a device clock running ahead of the server's sees the countdown end before it actually does
		const lastRevalidatedAt = lastRevalidatedAtRef.current;
		if (
			lastRevalidatedAt !== null &&
			nowMs - lastRevalidatedAt < EXPIRED_REVALIDATION_RETRY_MS
		) {
			return;
		}

		lastRevalidatedAtRef.current = nowMs;
		revalidator.revalidate();
	}, [isOver, revalidator, nowMs]);

	const timeLeftRatio = secondsLeft / READY_CHECK_SECONDS;

	return (
		<div
			className={clsx(styles.countdown, {
				[styles.countdownUrgent]: secondsLeft <= 60,
			})}
			data-testid="ready-check-countdown"
		>
			<svg viewBox="0 0 120 120" className={styles.countdownRing} aria-hidden>
				<circle
					cx="60"
					cy="60"
					r={COUNTDOWN_RING_RADIUS}
					className={styles.countdownRingTrack}
				/>
				<circle
					cx="60"
					cy="60"
					r={COUNTDOWN_RING_RADIUS}
					className={styles.countdownRingLeft}
					strokeDasharray={COUNTDOWN_RING_CIRCUMFERENCE}
					strokeDashoffset={COUNTDOWN_RING_CIRCUMFERENCE * (1 - timeLeftRatio)}
					// the clock has moved on since the server rendered
					suppressHydrationWarning
				/>
			</svg>
			<span
				className={styles.countdownTime}
				// the clock has moved on since the server rendered
				suppressHydrationWarning
			>
				{formatMinutesSeconds(secondsLeft)}
			</span>
		</div>
	);
}

function OwnGroupRoster({
	members,
	readyUserIds,
}: {
	members: SQOwnGroup["members"];
	readyUserIds: number[];
}) {
	return (
		<section className={styles.side} data-testid="ready-check-own-group">
			<ul className={styles.roster}>
				{members.map((member) => (
					<RosterMember
						key={member.id}
						member={member}
						isReady={readyUserIds.includes(member.id)}
					/>
				))}
			</ul>
		</section>
	);
}

function RosterMember({
	member,
	isReady,
}: {
	member: SQOwnGroup["members"][number];
	isReady: boolean;
}) {
	const { t } = useTranslation(["q"]);
	const cardData = useUserCardData(member.id);

	const StateIcon = isReady ? Check : Hourglass;

	return (
		<li
			className={clsx(styles.member, { [styles.memberReady]: isReady })}
			data-testid={isReady ? "member-ready" : "member-not-ready"}
		>
			<UserCard
				userId={member.id}
				withMutualFriends
				className={styles.memberIdentity}
			>
				<span className={styles.memberAvatar}>
					<Avatar
						user={member}
						size="sm"
						sentiment={cardData?.privateNote?.sentiment}
					/>
					<span className={styles.memberStateIcon}>
						<StateIcon
							aria-label={t(
								isReady ? "q:ready.member.ready" : "q:ready.member.waiting",
							)}
						/>
					</span>
				</span>
				<span className={clsx(styles.memberName, "truncate")}>
					{member.inGameName
						? inGameNameWithoutDiscriminator(member.inGameName)
						: member.username}
				</span>
			</UserCard>
		</li>
	);
}

function OpponentStatus({
	memberCount,
	readyCount,
}: {
	memberCount: number;
	readyCount: number;
}) {
	const { t } = useTranslation(["q"]);

	return (
		<section
			className={clsx(styles.side, styles.opponent)}
			data-testid="ready-check-opponent"
		>
			<div className={styles.opponentHeading}>
				<h3 className={styles.opponentLabel}>{t("q:ready.opponent")}</h3>
				<span className={styles.opponentCount}>
					{t("q:ready.readyCount", { ready: readyCount, total: memberCount })}
				</span>
			</div>
			<div className={styles.pips} aria-hidden>
				{R.times(memberCount, (i) => (
					<span
						key={i}
						className={clsx(styles.pip, { [styles.pipReady]: i < readyCount })}
					/>
				))}
			</div>
		</section>
	);
}
