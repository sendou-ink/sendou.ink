import {
	createMemo,
	createSignal,
	Errored,
	For,
	Loading,
	Show,
} from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Check, Clipboard, Plus } from "~/components/icons/lucide";
import { sendouQInviteLink } from "~/features/sendouq/q-urls";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { NoArgsQueryData } from "~/utils/types";
import { SENDOU_INK_BASE_URL } from "~/utils/urls";
import * as mutations from "../api/q-mutations";
import * as queries from "../api/q-queries";

type FriendsForAdding = NoArgsQueryData<typeof queries.friendsForAdding>;

export function MemberAdder(props: {
	inviteCode: string;
	groupMemberIds: number[];
}) {
	const { t } = useTranslation(["q"]);
	const inviteLink = () =>
		`${SENDOU_INK_BASE_URL}${sendouQInviteLink(props.inviteCode)}`;
	const { copyToClipboard, copySuccess } = useCopyToClipboard();
	// here, as the row is made anew when the members change
	const friendsForAdding = createMemo(() => queries.friendsForAdding());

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
					<AddFriendRow
						groupMemberIds={props.groupMemberIds}
						friendsForAdding={friendsForAdding()}
					/>
				)}
			</Show>
		</div>
	);
}

function AddFriendRow(props: {
	groupMemberIds: number[];
	friendsForAdding: FriendsForAdding;
}) {
	const { t } = useTranslation(["q", "common"]);
	const [friend, setFriend] = createSignal<number>();
	const [isFriendTaken, setIsFriendTaken] = createSignal(false);
	const addFriend = useMutation(mutations.addFriend, {
		onResult: (result) => setIsFriendTaken(result?.error === "taken"),
	});

	return (
		<>
			<div>
				<label for="players">{t("q:looking.groups.adder.quickAdd")}</label>
				<div class="stack horizontal sm items-center">
					<Errored fallback={<DisabledFriendDropdown />}>
						<Loading fallback={<DisabledFriendDropdown />}>
							<FriendDropdown
								setFriend={setFriend}
								groupMemberIds={props.groupMemberIds}
								friends={props.friendsForAdding.friends}
								teams={props.friendsForAdding.teams}
							/>
						</Loading>
					</Errored>
					<SendouButton
						shape="square"
						variant="outlined"
						isDisabled={!friend()}
						isPending={addFriend.pending()}
						onClick={() => {
							const friendId = friend();
							if (!friendId) return;

							setIsFriendTaken(false);
							void addFriend(friendId);
						}}
						icon={<Plus />}
						aria-label={t("common:actions.add")}
						testId="add-friend-button"
					/>
				</div>
			</div>
			{isFriendTaken() ? (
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
	friends: FriendsForAdding["friends"];
	teams: FriendsForAdding["teams"];
}) {
	const { t } = useTranslation(["q"]);

	const friendsNotInGroup = () =>
		props.friends.filter((friend) => !props.groupMemberIds.includes(friend.id));

	const others = () => friendsNotInGroup().filter((player) => !player.teamId);

	const othersOptions = () => (
		<For each={others()} keyed={(player) => player.id}>
			{(player) => <option value={player().id}>{player().username}</option>}
		</For>
	);

	return (
		<Show when={props.friends.length > 0} fallback={<DisabledFriendDropdown />}>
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
				<For each={props.teams} keyed={(team) => team.id}>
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
				{props.teams.length > 0 && others().length > 0 ? (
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

function DisabledFriendDropdown() {
	return <select name="id" id="players" disabled />;
}
