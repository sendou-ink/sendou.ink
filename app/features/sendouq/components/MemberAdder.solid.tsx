// twin-of: MemberAdder.tsx@d30d64e1054b
import { createSignal, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Check, Clipboard, Plus } from "~/components/icons/lucide";
import { SubmitButton } from "~/components/SubmitButton";
import { sendouQInviteLink } from "~/features/sendouq/q-urls";
import { useFetcher } from "~/glue/fetcher";
import { useFriendsForAdding } from "~/hooks/swr";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { SENDOU_INK_BASE_URL, SENDOUQ_PREPARING_PAGE } from "~/utils/urls";
import type { SendouQPreparingAction } from "../actions/q.preparing.server";
import { preparingSchema } from "../q-action-schemas";

export function MemberAdder(props: {
	inviteCode: string;
	groupMemberIds: number[];
}) {
	const { t } = useTranslation(["q"]);
	const inviteLink = () =>
		`${SENDOU_INK_BASE_URL}${sendouQInviteLink(props.inviteCode)}`;
	const { copyToClipboard, copySuccess } = useCopyToClipboard();

	return (
		<div class="stack md flex-wrap justify-center">
			<div>
				<label for="invite">{t("q:looking.groups.adder.inviteLink")}</label>
				<div class="stack horizontal sm items-center">
					<input type="text" value={inviteLink()} readonly id="invite" />
					<SendouButton
						shape="square"
						variant={copySuccess() ? "outlined-success" : "outlined"}
						onClick={() => copyToClipboard(inviteLink())}
						icon={copySuccess() ? <Check /> : <Clipboard />}
						aria-label="Copy to clipboard"
					/>
				</div>
			</div>
			<Show when={props.groupMemberIds.join(",")} keyed>
				{(_memberIdsKey) => (
					<AddFriendRow groupMemberIds={props.groupMemberIds} />
				)}
			</Show>
		</div>
	);
}

function AddFriendRow(props: { groupMemberIds: number[] }) {
	const { t } = useTranslation(["q"]);
	const [friend, setFriend] = createSignal<number>();
	const fetcher = useFetcher<SendouQPreparingAction>();

	const showMemberAddError = () => {
		const data = fetcher.data();
		return Boolean(data && "error" in data && data.error === "taken");
	};

	return (
		<>
			<form
				method="post"
				action={SENDOUQ_PREPARING_PAGE}
				onSubmit={(event) => {
					event.preventDefault();
					void fetcher.submit(
						new FormData(event.currentTarget, event.submitter),
						{ method: "post", action: SENDOUQ_PREPARING_PAGE },
					);
				}}
			>
				<label for="players">{t("q:looking.groups.adder.quickAdd")}</label>
				<div class="stack horizontal sm items-center">
					<FriendDropdown
						setFriend={setFriend}
						groupMemberIds={props.groupMemberIds}
					/>
					<SubmitButton
						shape="square"
						variant="outlined"
						schema={preparingSchema}
						_action="ADD_FRIEND"
						isDisabled={!friend()}
						icon={<Plus />}
					/>
				</div>
			</form>
			{showMemberAddError() ? (
				<div class="text-xxs text-center font-bold text-error">
					{t("q:looking.groups.adder.error")}
				</div>
			) : null}
		</>
	);
}

function FriendDropdown(props: {
	setFriend: (id: number | undefined) => void;
	groupMemberIds: number[];
}) {
	const { t } = useTranslation(["q"]);
	const { friends, teams } = useFriendsForAdding();

	const friendsNotInGroup = () =>
		(friends() ?? []).filter(
			(friend) => !props.groupMemberIds.includes(friend.id),
		);

	const others = () => friendsNotInGroup().filter((player) => !player.teamId);

	const othersOptions = () => (
		<For each={others()} keyed={(player) => player.id}>
			{(player) => <option value={player().id}>{player().username}</option>}
		</For>
	);

	return (
		<Show
			when={(friends() ?? []).length > 0}
			fallback={<select name="id" id="players" disabled />}
		>
			<select
				name="id"
				id="players"
				onChange={(e) =>
					props.setFriend(
						e.currentTarget.value ? Number(e.currentTarget.value) : undefined,
					)
				}
			>
				<option value="">{t("q:looking.groups.adder.select")}</option>
				<For each={teams() ?? []} keyed={(team) => team.id}>
					{(team) => (
						<optgroup label={team().name}>
							<For
								each={friendsNotInGroup().filter(
									(player) => player.teamId === team().id,
								)}
								keyed={(player) => player.id}
							>
								{(player) => (
									<option value={player().id}>{player().username}</option>
								)}
							</For>
						</optgroup>
					)}
				</For>
				{(teams() ?? []).length > 0 && others().length > 0 ? (
					<optgroup label={t("q:looking.groups.adder.others")}>
						{othersOptions()}
					</optgroup>
				) : (
					othersOptions()
				)}
			</select>
		</Show>
	);
}
