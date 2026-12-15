import { revalidate } from "@solidjs/router";
import { differenceInSeconds } from "date-fns";
import { createEffect, createMemo } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import { useLiveQueries } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import { formatMinutesSeconds } from "~/utils/duration";
import { ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { navIconUrl, SENDOUQ_READY_PAGE } from "~/utils/urls";
import * as mutations from "../api/q-mutations";
import * as queries from "../api/q-queries";
import { GroupCard, HiddenGroupCard } from "../components/GroupCard";
import { GroupLeaver } from "../components/GroupLeaver";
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

export default function QReadyPage() {
	const { t } = useTranslation(["q"]);
	const user = useUser();
	const data = createMemo(() => queries.sqReadyCheck());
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
		<Main class="stack lg items-center">
			<div class="stack sm items-center">
				<h2 class={styles.header}>{t("q:ready.header")}</h2>
				<Countdown expiresAt={data().expiresAt} />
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
					<SendouButton
						size="big"
						isPending={confirmReady.pending()}
						onClick={() => void confirmReady()}
					>
						{t("q:ready.actions.ready")}
					</SendouButton>
				)}
				<GroupLeaver type="LEAVE_GROUP" />
			</div>
			<div class={styles.groupsContainer}>
				<GroupCard
					group={data().group}
					ownGroup={data().group}
					hideNote
					readyUserIds={data().readyUserIds}
				/>
				<HiddenGroupCard
					memberCount={data().theirGroup.memberCount}
					readyCount={data().theirGroup.readyCount}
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
			void Promise.resolve(revalidate(queries.sqReadyCheck.key)).finally(() => {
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
