import { dynamic } from "@solidjs/web";
import type { SqlBool } from "kysely";
import * as R from "remeda";
import { createSignal, For, Match, Show, Switch } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import {
	Image,
	ModeImage,
	SpecialWeaponImage,
	TierImage,
	WeaponImage,
} from "~/components/Image";
import {
	Check,
	Hourglass,
	Mic,
	Volume2,
	VolumeX,
	X,
} from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import { MATCHES_COUNT_NEEDED_FOR_LEADERBOARD } from "~/features/leaderboards/leaderboards-constants";
import { ordinalToRoundedSp } from "~/features/mmr/mmr-utils";
import type { TieredSkill } from "~/features/mmr/tiered.server";
import {
	UserCard,
	useUserCardData,
} from "~/features/user-card/components/UserCard";
import { SendouForm } from "~/form/SendouForm";
import { useMutation } from "~/hooks/useMutation";
import { languagesUnified } from "~/modules/i18n/config";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import { SPLATTERCOLOR_SCREEN_ID } from "~/modules/in-game-lists/weapon-ids";
import { inGameNameWithoutDiscriminator } from "~/utils/strings";
import { TIERS_PAGE, tierImageUrl } from "~/utils/urls";
import * as mutations from "../api/q-mutations";
import type {
	SQGroup,
	SQGroupMember,
	SQOwnGroup,
} from "../core/SendouQ.server";
import { FULL_GROUP_SIZE } from "../q-constants";
import { updateGroupNoteSchema } from "../q-schemas";
import { resolveFutureMatchModes } from "../q-utils";
import styles from "./GroupCard.module.css";

/** Who in the viewer's own group acted on the shown group, and how. */
export type GroupCardTrail = {
	type: "INVITED" | "SUGGESTED";
	username: string;
};

export type GroupCardAction =
	| "LIKE"
	| "UNLIKE"
	| "GROUP_UP"
	| "MATCH_UP"
	| "MATCH_UP_RECHALLENGE";

const ACTION_MUTATIONS = {
	LIKE: mutations.like,
	UNLIKE: mutations.unlike,
	GROUP_UP: mutations.groupUp,
	MATCH_UP: mutations.matchUp,
	MATCH_UP_RECHALLENGE: mutations.matchUp,
} satisfies Record<
	GroupCardAction,
	(targetGroupId: number) => Promise<unknown>
>;

export function GroupCard(props: {
	group: SQGroup | SQOwnGroup;
	action?: GroupCardAction;
	/** Can the viewer point their own teammates at this group? */
	suggestable?: boolean;
	trail?: GroupCardTrail;
	/** Has someone in the viewer's own group pointed this group out? */
	isSuggested?: boolean;
	displayOnly?: boolean;
	hideVc?: SqlBool;
	hideWeapons?: SqlBool;
	hideNote?: boolean;
	ownGroup?: SQOwnGroup;
	/** Members who have confirmed they are ready to play, shown during a ready check. */
	readyUserIds?: number[];
	/** Members the viewer can kick out of the group. */
	kickableUserIds?: number[];
}) {
	const { t } = useTranslation(["q"]);
	const act = useMutation((action: GroupCardAction, targetGroupId: number) =>
		ACTION_MUTATIONS[action](targetGroupId),
	);
	const suggest = useMutation(mutations.suggest);

	const hideNote = () =>
		Boolean(props.displayOnly) ||
		!props.group.members ||
		props.group.members.length === FULL_GROUP_SIZE ||
		Boolean(props.hideNote);

	const isOwnGroup = () => props.group.id === props.ownGroup?.id;

	const futureMatchModes = () =>
		props.ownGroup
			? resolveFutureMatchModes(props.ownGroup, props.group)
			: null;

	// while previewing the queue the viewer has no group of their own to act with
	const actionToShow = () => (props.ownGroup ? props.action : undefined);

	const futureMatchModesToShow = () =>
		props.group.members ? null : futureMatchModes();

	const actionButtonText = (action: GroupCardAction) =>
		action === "MATCH_UP" || action === "MATCH_UP_RECHALLENGE"
			? t("q:looking.groups.actions.startMatch")
			: action === "LIKE" && !props.group.members
				? t("q:looking.groups.actions.challenge")
				: action === "LIKE"
					? t("q:looking.groups.actions.invite")
					: action === "GROUP_UP"
						? t("q:looking.groups.actions.groupUp")
						: t("q:looking.groups.actions.undo");

	return (
		<section
			class={[styles.group, { [styles.suggested]: Boolean(props.isSuggested) }]}
			data-testid="sendouq-group-card"
			data-flip-id={isOwnGroup() ? undefined : props.group.id}
		>
			<Show when={props.group.members}>
				{(members) => (
					<div class="stack md">
						<For each={members()} keyed={(member) => member.id}>
							{(member) => (
								<GroupMember
									member={member()}
									hideVc={props.hideVc}
									hideWeapons={props.hideWeapons}
									hideNote={hideNote()}
									isReady={props.readyUserIds?.includes(member().id)}
									isKickable={props.kickableUserIds?.includes(member().id)}
								/>
							)}
						</For>
					</div>
				)}
			</Show>
			{futureMatchModesToShow() && props.group.noScreen ? (
				<div class={styles.noScreen}>
					<SpecialWeaponImage
						specialWeaponId={SPLATTERCOLOR_SCREEN_ID}
						size={14}
					/>
					<X size={12} class={styles.noScreenCross} />
					{t("q:looking.noScreen")}
				</div>
			) : null}
			<Show when={futureMatchModesToShow()}>
				{(modes) => (
					<div class={styles.futureMatchModes}>
						<For each={modes()}>
							{(mode) => (
								<div
									class={styles.futureMatchMode}
									data-testid={`group-card-mode-${mode}`}
								>
									<ModeImage mode={mode} />
								</div>
							)}
						</For>
					</div>
				)}
			</Show>
			<Show
				when={
					props.group.tier &&
					(!props.group.members ||
						props.group.members.length === FULL_GROUP_SIZE)
						? props.group.tier
						: null
				}
			>
				{(tier) => (
					<div class="stack xs text-lighter font-bold items-center justify-center text-xs">
						<TierImage tier={tier()} width={100} />
						<div>
							{tier().name}
							{tier().isPlus ? "+" : ""}{" "}
							{props.group.isReplay ? (
								<>
									/{" "}
									<span class="text-theme-secondary text-uppercase">
										{t("q:looking.replay")}
									</span>
								</>
							) : null}
						</div>
					</div>
				)}
			</Show>
			<Show
				when={
					props.group.tier && props.displayOnly && !props.group.members
						? props.group.tier
						: null
				}
			>
				{(tier) => (
					<div class={styles.displayTier}>
						<TierImage tier={tier()} width={38} />
						{tier().name}
						{tier().isPlus ? "+" : ""}
					</div>
				)}
			</Show>
			<Show when={props.group.tierRange}>
				{(tierRange) => (
					<div class="stack md items-center">
						<div class="stack sm horizontal items-center justify-center">
							<div class="stack xs items-center">
								<TierImage tier={tierRange().range[0]} width={80} />
								{tierRange().diff[0] ? (
									<div class="text-lighter text-sm font-bold">
										({tierRange().diff[0]})
									</div>
								) : null}
							</div>
							{/** in preview mode they don't see full group tiers (because they don't have a group to compare against) so it is a "true range" */}
							{tierRange().diff[0] ? (
								<SendouPopover
									popoverClassName="text-main-forced"
									trigger={
										<SendouButton class={styles.popoverButton}>
											{t("q:looking.range.or")}
										</SendouButton>
									}
								>
									{t("q:looking.range.or.explanation")}
								</SendouPopover>
							) : (
								"—"
							)}
							<div class="stack xs items-center">
								<TierImage tier={tierRange().range[1]} width={80} />
								{tierRange().diff[1] ? (
									<div class="text-lighter text-sm font-bold">
										(+{tierRange().diff[1]})
									</div>
								) : null}
							</div>
						</div>
						{props.group.isReplay ? (
							<div class="text-theme-secondary text-uppercase text-xs font-bold">
								{t("q:looking.replay")}
							</div>
						) : null}
					</div>
				)}
			</Show>
			{actionToShow() || props.suggestable || props.trail ? (
				<div class="stack xs items-center">
					<div class="stack sm horizontal items-center justify-center">
						<Show when={actionToShow()}>
							{(action) => (
								<SendouButton
									size="small"
									variant={action() === "UNLIKE" ? "destructive" : undefined}
									isPending={act.pending()}
									onClick={() => void act(action(), props.group.id)}
									testId="group-card-action-button"
								>
									{actionButtonText(action())}
								</SendouButton>
							)}
						</Show>
						{props.suggestable ? (
							<SendouButton
								size="small"
								variant="outlined"
								isPending={suggest.pending()}
								onClick={() => void suggest(props.group.id)}
								testId="group-card-suggest-button"
							>
								{t("q:looking.groups.actions.suggest")}
							</SendouButton>
						) : null}
					</div>
					<Show when={props.trail}>
						{(trail) => (
							<GroupCardTrailText
								trail={trail()}
								isFullGroup={!props.group.members}
							/>
						)}
					</Show>
				</div>
			) : null}
		</section>
	);
}

function GroupCardTrailText(props: {
	trail: GroupCardTrail;
	isFullGroup: boolean;
}) {
	const { t } = useTranslation(["q"]);

	const i18nKey = () => {
		if (props.trail.type === "SUGGESTED") {
			return "q:looking.groups.trail.suggested";
		}

		return props.isFullGroup
			? "q:looking.groups.trail.challenged"
			: "q:looking.groups.trail.invited";
	};

	return (
		<div class="text-xxs text-lighter mt-1" data-testid="group-card-trail">
			<Trans
				t={t as (key: string) => string}
				i18nKey={i18nKey()}
				values={{ username: props.trail.username }}
				components={[(text) => <span class="font-bold">{text}</span>]}
			/>
		</div>
	);
}

function GroupMember(props: {
	member: SQGroupMember;
	hideVc?: SqlBool;
	hideWeapons?: SqlBool;
	hideNote?: boolean;
	isReady?: boolean;
	isKickable?: boolean;
}) {
	const { t } = useTranslation(["q", "user"]);
	const user = useUser();
	const cardData = useUserCardData(() => props.member.id);

	return (
		<div class="stack xxs" data-testid="sendouq-group-card-member">
			<div class={styles.member}>
				<div
					class={`${styles.memberIdentity} text-main-forced stack xs horizontal items-center`}
				>
					<UserCard userId={props.member.id} withMutualFriends>
						<span
							class={`${styles.memberIdentity} stack xs horizontal items-center`}
						>
							<Avatar
								user={props.member}
								size="xs"
								sentiment={cardData()?.privateNote?.sentiment}
								withStatus
							/>
							<span class={`${styles.name} truncate`}>
								{props.member.inGameName ? (
									<>
										<span class="text-lighter font-bold text-xxs">
											{t("user:ign.short")}:
										</span>{" "}
										{inGameNameWithoutDiscriminator(props.member.inGameName)}
									</>
								) : (
									props.member.username
								)}
							</span>
						</span>
					</UserCard>
				</div>
				<div
					class={`ml-auto stack horizontal sm items-center ${styles.memberActions}`}
				>
					{typeof props.isReady === "boolean" ? (
						<ReadyIndicator isReady={props.isReady} />
					) : null}
					<Show when={props.member.skill}>
						{(skill) => <TierInfo skill={skill()} />}
					</Show>
				</div>
			</div>
			{props.isKickable ? (
				<MemberKicker member={props.member} />
			) : (
				<div class="stack horizontal justify-between">
					<div class="stack horizontal items-center xxs">
						{props.member.vc && !props.hideVc ? (
							<div class={styles.extraInfo}>
								<VoiceChatInfo member={props.member} />
							</div>
						) : null}
						{props.member.friendCode ? (
							<SendouPopover
								trigger={
									<SendouButton class={styles.extraInfoButton}>FC</SendouButton>
								}
							>
								SW-{props.member.friendCode}
							</SendouPopover>
						) : null}
					</div>
					{props.member.weapons &&
					props.member.weapons.length > 0 &&
					!props.hideWeapons ? (
						<div class={styles.extraInfo}>
							<For
								each={props.member.weapons}
								keyed={(weapon) => weapon.weaponSplId}
							>
								{(weapon) => <WeaponImage weapon={weapon()} size={26} />}
							</For>
						</div>
					) : null}
				</div>
			)}
			{!props.hideNote ? (
				<MemberNote
					note={props.member.note}
					editable={user()?.id === props.member.id}
				/>
			) : null}
		</div>
	);
}

/** Stand-in for a group whose members are not revealed yet, showing only how many of them are ready to play. */
export function HiddenGroupCard(props: {
	memberCount: number;
	readyCount: number;
}) {
	return (
		<section class={styles.group} data-testid="sendouq-hidden-group-card">
			<div class="stack md">
				<For each={R.range(0, props.memberCount)}>
					{(i) => (
						<div class={`${styles.member} ${styles.hiddenMember}`}>
							<span class={styles.hiddenMemberName}>???</span>
							<div class={`ml-auto ${styles.memberActions}`}>
								<ReadyIndicator isReady={i < props.readyCount} />
							</div>
						</div>
					)}
				</For>
			</div>
		</section>
	);
}

function ReadyIndicator(props: { isReady: boolean }) {
	const { t } = useTranslation(["q"]);
	const Icon = dynamic(() => (props.isReady ? Check : Hourglass));

	return (
		<Icon
			class={[
				styles.readyIcon,
				props.isReady ? styles.readyIconConfirmed : null,
			]
				.filter(Boolean)
				.join(" ")}
			aria-label={t(
				props.isReady ? "q:ready.member.ready" : "q:ready.member.waiting",
			)}
			data-testid={props.isReady ? "member-ready" : "member-not-ready"}
		/>
	);
}

function MemberKicker(props: { member: SQGroupMember }) {
	const { t } = useTranslation(["common", "q"]);
	const kickFromGroup = useMutation(mutations.kickFromGroup);

	return (
		<div class="stack horizontal sm items-center justify-between text-xxs text-warning">
			{t("q:looking.groups.missedReadyCheck")}
			<FormWithConfirm
				dialogHeading={t("q:looking.groups.actions.kick.confirm", {
					name: props.member.username,
				})}
				submitButtonText={t("q:looking.groups.actions.kick")}
				onConfirm={() => void kickFromGroup(props.member.id)}
			>
				<SendouButton
					variant="minimal-destructive"
					size="miniscule"
					isPending={kickFromGroup.pending()}
					testId="group-card-kick-button"
				>
					{t("q:looking.groups.actions.kick")}
				</SendouButton>
			</FormWithConfirm>
		</div>
	);
}

function MemberNote(props: { note?: string | null; editable: boolean }) {
	const { t } = useTranslation(["common", "q"]);
	const [editing, setEditing] = createSignal(false);

	const startEditing = () => {
		setEditing(true);
	};

	return (
		<Switch>
			<Match when={editing()}>
				<AddPrivateNoteForm
					note={props.note}
					stopEditing={() => setEditing(false)}
				/>
			</Match>
			<Match when={props.note}>
				<div class="text-lighter text-center text-xs mt-1">
					{props.note}{" "}
					{props.editable ? (
						<SendouButton
							size="miniscule"
							variant="minimal"
							onClick={startEditing}
							class="mt-2 ml-auto"
						>
							{t("q:looking.groups.editNote")}
						</SendouButton>
					) : null}
				</div>
			</Match>
			<Match when={props.editable}>
				<SendouButton variant="minimal" size="miniscule" onClick={startEditing}>
					{t("q:looking.groups.addNote")}
				</SendouButton>
			</Match>
		</Switch>
	);
}

function AddPrivateNoteForm(props: {
	note?: string | null;
	stopEditing: () => void;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<SendouForm
			schema={updateGroupNoteSchema}
			mutation={mutations.updateNote}
			defaultValues={{ value: props.note ?? "" }}
			class="stack sm mt-1"
			submitButtonText={t("common:actions.save")}
			submitButtonVariant="minimal"
			submitButtonSize="miniscule"
			secondarySubmit={
				<SendouButton
					variant="minimal-destructive"
					size="miniscule"
					onClick={props.stopEditing}
				>
					{t("common:actions.cancel")}
				</SendouButton>
			}
			onSuccess={props.stopEditing}
		>
			{({ FormField }) => <FormField name="value" autoFocus />}
		</SendouForm>
	);
}

function TierInfo(props: { skill: TieredSkill | "CALCULATING" }) {
	const { t } = useTranslation(["q"]);

	return (
		<Show
			when={props.skill !== "CALCULATING" ? props.skill : null}
			fallback={
				<div class={styles.tier}>
					<SendouPopover
						trigger={
							<SendouButton variant="minimal">
								<Image
									path={tierImageUrl("CALCULATING")}
									alt=""
									height={32.965}
									class={styles.tierPlaceholder}
								/>
							</SendouButton>
						}
					>
						{t("q:looking.rankCalculating", {
							count: MATCHES_COUNT_NEEDED_FOR_LEADERBOARD,
						})}
					</SendouPopover>
				</div>
			}
		>
			{(skill) => (
				<div class={styles.tier}>
					<SendouPopover
						trigger={
							<SendouButton variant="minimal">
								<TierImage tier={skill().tier} width={38} />
							</SendouButton>
						}
					>
						<div class="stack sm items-center">
							<div class="stack items-center">
								<TierImage tier={skill().tier} width={80} />
								<div class="text-lighter text-xxs">
									{skill().tier.name}
									{skill().tier.isPlus ? "+" : ""}
								</div>
								<a href={TIERS_PAGE} class="text-xxs">
									{t("q:looking.allTiers")}
								</a>
							</div>
							{!skill().approximate ? (
								<div class="text-lg">
									{" "}
									{ordinalToRoundedSp(skill().ordinal)}
									<span class="text-lighter">SP</span>
								</div>
							) : null}
						</div>
					</SendouPopover>
				</div>
			)}
		</Show>
	);
}

function VoiceChatInfo(props: {
	member: Pick<SQGroupMember, "id" | "vc" | "languages">;
}) {
	const user = useUser();
	const { t } = useTranslation(["q"]);

	const Icon = dynamic(() =>
		props.member.vc === "YES"
			? Mic
			: props.member.vc === "LISTEN_ONLY"
				? Volume2
				: VolumeX,
	);

	const iconTestId = () =>
		props.member.vc === "YES"
			? "microphone-icon"
			: props.member.vc === "LISTEN_ONLY"
				? "speaker-icon"
				: "speaker-x-icon";

	const color = () => {
		const languagesMatch =
			// always green for yourself: root loaders don't reload until a full
			// page refresh, so it could otherwise show red
			props.member.id === user()?.id ||
			props.member.languages?.some((l) => user()?.languages.includes(l));

		if (!languagesMatch) return "text-error";

		return props.member.vc === "YES"
			? "text-success"
			: props.member.vc === "LISTEN_ONLY"
				? "text-warning"
				: "text-error";
	};

	const languageToFull = (code: string) =>
		languagesUnified.find((l) => l.code === code)?.name ?? "";

	const languagesString = () =>
		props.member.languages && props.member.languages.length > 0
			? `(${props.member.languages.map(languageToFull).join(", ")})`
			: null;

	return (
		<Show when={props.member.languages && props.member.vc}>
			<SendouPopover
				trigger={
					<SendouButton
						variant="minimal"
						size="miniscule"
						icon={
							<Icon
								class={`${styles.vcIcon} ${color()}`}
								data-testid={iconTestId()}
							/>
						}
					/>
				}
			>
				{t(`q:vc.${props.member.vc!}`)} {languagesString()}
			</SendouPopover>
		</Show>
	);
}
