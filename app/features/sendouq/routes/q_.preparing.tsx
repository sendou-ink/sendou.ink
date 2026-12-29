import { defineFileRoute } from "@solidjs/router/fs";
import { SendouButton } from "~/components/elements/Button";
import { Main } from "~/components/Main";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
import { useUserCards } from "~/features/user-card/user-card-hooks";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { RouteBreadcrumb } from "~/utils/breadcrumb";
import { ogPageImage } from "~/utils/meta-tags";
import { navIconUrl, SENDOUQ_PREPARING_PAGE } from "~/utils/urls";
import * as mutations from "../api/q-mutations";
import * as queries from "../api/q-queries";
import { GroupCard } from "../components/GroupCard";
import { GroupLeaver } from "../components/GroupLeaver";
import { MemberAdder } from "../components/MemberAdder";
import { FULL_GROUP_SIZE, sqGroupChannel } from "../q-constants";
import styles from "./q_.preparing.module.css";

export const route = defineFileRoute("/q/preparing", {
	preload: () => {
		void queries.sqPreparing();
	},
});

export const breadcrumb: RouteBreadcrumb = () => ({
	imgPath: navIconUrl("sendouq"),
	href: SENDOUQ_PREPARING_PAGE,
	type: "IMAGE",
});

export default function QPreparingPage() {
	const { t } = useTranslation(["q"]);
	const data = createLiveData(queries.sqPreparing);
	const startLooking = useMutation(mutations.startLooking);

	useEventsTopic(() => sqGroupChannel(data().group.id));
	useLiveQueries([queries.sqPreparing.key]);
	useUserCards(() => data().group.members.map((member) => member.id));

	useMetaTags(() => ({
		title: "SendouQ - Preparing Group",
		image: ogPageImage("sendouq"),
	}));

	return (
		<Main class="stack lg items-center">
			<div class={styles.cardContainer}>
				<GroupCard group={data().group} hideNote ownGroup={data().group} />
			</div>
			{data().group.members.length < FULL_GROUP_SIZE ? (
				<MemberAdder
					inviteCode={data().group.inviteCode}
					groupMemberIds={data().group.members.map((m) => m.id)}
				/>
			) : null}
			<SendouButton
				size="big"
				isPending={startLooking.pending()}
				onClick={() => void startLooking()}
			>
				{t("q:preparing.joinQ")}
			</SendouButton>
			<GroupLeaver
				type={data().group.members.length === 1 ? "GO_BACK" : "LEAVE_GROUP"}
			/>
		</Main>
	);
}
