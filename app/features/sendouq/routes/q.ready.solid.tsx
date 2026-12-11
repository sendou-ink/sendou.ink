// twin-of: q.ready.tsx@351d4acd2bc7
import { revalidate } from "@solidjs/router";
import { differenceInSeconds } from "date-fns";
import type { MetaFunction } from "react-router";
import { createEffect } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import { useTopicRevalidation } from "~/features/chat/chat-hooks";
import { useLoaderData } from "~/glue/matches";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import { formatMinutesSeconds } from "~/utils/duration";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { navIconUrl, SENDOUQ_READY_PAGE } from "~/utils/urls";
import { GroupCard, HiddenGroupCard } from "../components/GroupCard";
import { GroupLeaver } from "../components/GroupLeaver";
import type { loader } from "../loaders/q.ready.server";
import { readySchema } from "../q-action-schemas";
import { sqGroupChannel } from "../q-constants";
import styles from "./q.ready.module.css";

const EXPIRED_REVALIDATION_RETRY_MS = 5000;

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

	useTopicRevalidation(() => sqGroupChannel(data.group.id));

	const ownIsReady = () => {
		const userId = user()?.id;
		return typeof userId === "number"
			? data.readyUserIds.includes(userId)
			: false;
	};

	return (
		<Main class="stack lg items-center">
			<div class="stack sm items-center">
				<h2 class={styles.header}>{t("q:ready.header")}</h2>
				<Countdown expiresAt={data.expiresAt} />
				<div class="text-xs text-lighter text-center">
					{t("q:ready.explanation")}
				</div>
			</div>
			<div class="stack md items-center">
				{ownIsReady() ? (
					<div class="text-sm" data-testid="ready-confirmed">
						{t("q:ready.waitingForOthers")}
					</div>
				) : (
					<ActionButton schema={readySchema} action="CONFIRM_READY" size="big">
						{t("q:ready.actions.ready")}
					</ActionButton>
				)}
				<GroupLeaver type="LEAVE_GROUP" />
			</div>
			<div class={styles.groupsContainer}>
				<GroupCard
					group={data.group}
					ownGroup={data.group}
					hideNote
					readyUserIds={data.readyUserIds}
				/>
				<HiddenGroupCard
					memberCount={data.theirGroup.memberCount}
					readyCount={data.theirGroup.readyCount}
				/>
			</div>
		</Main>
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
			void Promise.resolve(revalidate()).finally(() => {
				isRevalidating = false;
			});
		},
	);

	return (
		<div
			class={[
				styles.countdown,
				{ [styles.countdownUrgent]: secondsLeft() <= 60 },
			]}
			data-testid="ready-check-countdown"
		>
			{formatMinutesSeconds(secondsLeft())}
		</div>
	);
}
