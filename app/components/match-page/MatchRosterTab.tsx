import type { JSX } from "@solidjs/web";
import { children, createMemo, createSignal, For, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { Image, TierImage } from "~/components/Image";
import { Armchair, Edit, LogOut } from "~/components/icons/lucide";
import type { TierName } from "~/features/mmr/mmr-constants";
import {
	UserCard,
	useUserCardData,
} from "~/features/user-card/components/UserCard";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { invariant } from "~/utils/invariant";
import type { CommonUser } from "~/utils/kysely.server";
import { tierImageUrl } from "~/utils/urls";
import { SendouTabPanel } from "../elements/Tabs";
import styles from "./MatchRosterTab.module.css";
import { TAB_KEYS } from "./MatchTabs";
import { WeaponPool } from "./WeaponPool";

type RosterTabMember = CommonUser & {
	tier?: { name: TierName; isPlus: boolean } | "CALCULATING";
	weaponPool?: Array<MainWeaponId>;
	inGameName?: string | null;
	/** The member leaves once the set is over, marked with a popover telling so. */
	leaving?: { label: string; explanation: string };
};

interface RosterTabTeam {
	team?: {
		id: number;
		name: string;
		url: string;
		avatar?: string;
	};
	defaultName?: string;
	members: Array<RosterTabMember>;
	/** users not in the current active roster */
	subbedOut?: Array<number>;
	/** Shown to the right of the team's name, e.g. the weapons a weapon randomizer gave the team */
	headerAside?: JSX.Element;
	tier?: { name: TierName; isPlus: boolean };
	/** tournament only */
	seed?: number | null;
}

interface MatchRosterTabProps {
	teams: [RosterTabTeam, RosterTabTeam];
	minMembersPerTeam: number;
	canEditSubbedOut?: [boolean, boolean];
	defaultIsEditing?: [boolean, boolean];
	onSubbedOutChange?: (teamId: number, subbedOut: number[]) => void;
	isSubmitting?: boolean;
	/** Shown under the rosters, e.g. an action the viewer has no other tab for. */
	children?: JSX.Element;
}

export function MatchRosterTab(props: MatchRosterTabProps) {
	return (
		<SendouTabPanel id={TAB_KEYS.ROSTERS}>
			<div class={styles.rosters}>
				<TeamRoster
					team={props.teams[0]}
					side="alpha"
					canEditSubbedOut={props.canEditSubbedOut?.[0] ?? false}
					defaultIsEditing={props.defaultIsEditing?.[0] ?? false}
					minMembersPerTeam={props.minMembersPerTeam}
					onSubbedOutChange={props.onSubbedOutChange}
					isSubmitting={props.isSubmitting}
				/>
				<div class={styles.rostersDivider} />
				<TeamRoster
					team={props.teams[1]}
					side="bravo"
					canEditSubbedOut={props.canEditSubbedOut?.[1] ?? false}
					defaultIsEditing={props.defaultIsEditing?.[1] ?? false}
					minMembersPerTeam={props.minMembersPerTeam}
					onSubbedOutChange={props.onSubbedOutChange}
					isSubmitting={props.isSubmitting}
				/>
			</div>
			{props.children}
		</SendouTabPanel>
	);
}

function TeamRoster(props: {
	team: RosterTabTeam;
	side: "alpha" | "bravo";
	canEditSubbedOut: boolean;
	defaultIsEditing: boolean;
	minMembersPerTeam: number;
	onSubbedOutChange?: (teamId: number, subbedOut: number[]) => void;
	isSubmitting?: boolean;
}) {
	const { t } = useTranslation(["common"]);

	// the editing state resets when the roster changes
	const rosterIdentity = createMemo(() => rosterIdentityKey(props.team));
	// a changed default alone, without a roster change, does not reset it
	const editingSeed = createMemo(
		(previous?: { rosterIdentity: string; isEditing: boolean }) => {
			const identity = rosterIdentity();
			const isEditing = props.defaultIsEditing;
			return previous?.rosterIdentity === identity
				? previous
				: { rosterIdentity: identity, isEditing };
		},
	);
	const [isEditing, setIsEditing] = createSignal(() => editingSeed().isEditing);
	const [selectedMemberIds, setSelectedMemberIds] = createSignal<number[]>(
		() => {
			rosterIdentity();
			return [];
		},
	);

	const isSubbedOut = (member: RosterTabMember) =>
		props.team.subbedOut?.includes(member.id) ?? false;
	const activeMembers = () =>
		props.team.members.filter((member) => !isSubbedOut(member));
	const subbedOutMembers = () => props.team.members.filter(isSubbedOut);

	const showEditButton = () =>
		props.canEditSubbedOut && props.team.team && !isEditing();

	const handleToggleMember = (memberId: number) => {
		setSelectedMemberIds((prev) =>
			prev.includes(memberId)
				? prev.filter((id) => id !== memberId)
				: [...prev, memberId],
		);
	};

	const handleSubmit = () => {
		if (!props.team.team || !props.onSubbedOutChange) return;

		const subbedOutIds = props.team.members
			.filter((m) => !selectedMemberIds().includes(m.id))
			.map((m) => m.id);
		props.onSubbedOutChange(props.team.team.id, subbedOutIds);
		setIsEditing(false);
	};

	const handleCancel = () => {
		setSelectedMemberIds(activeMembers().map((m) => m.id));
		setIsEditing(false);
	};

	return (
		<div class={["stack xxs", styles.rosterColumn]}>
			<TeamHeader team={props.team} side={props.side} />
			{props.team.members.length > 0 ? (
				<ul class={styles.rosterMembers}>
					{isEditing() ? (
						<For each={props.team.members} keyed={(member) => member.id}>
							{(member, index) => (
								<li>
									<label class="stack horizontal sm items-center cursor-pointer">
										<input
											type="checkbox"
											checked={selectedMemberIds().includes(member().id)}
											onChange={() => handleToggleMember(member().id)}
											data-testid={`player-checkbox-${props.side}-${index()}`}
										/>
										<Avatar user={member()} size="xxs" />
										<span>{member().username}</span>
									</label>
								</li>
							)}
						</For>
					) : (
						<For each={activeMembers()} keyed={(member) => member.id}>
							{(member) => (
								<li class={styles.memberGrid}>
									<RosterMemberLink
										member={member()}
										class={styles.memberLink}
									/>
									<div class={styles.memberSecondRow}>
										<div class={styles.memberTier}>
											<MemberTierPopover tier={member().tier} />
										</div>
										<MemberMeta weaponPool={member().weaponPool} />
										<LeavingPopover leaving={member().leaving} />
									</div>
								</li>
							)}
						</For>
					)}
					{!isEditing() && subbedOutMembers().length > 0 ? (
						<li>
							<SubbedOutPopover members={subbedOutMembers()} />
						</li>
					) : null}
				</ul>
			) : null}
			{isEditing() ? (
				<div>
					<div class={styles.rosterEditCount}>
						{selectedMemberIds().length}/{props.minMembersPerTeam}
					</div>
					<div class={styles.rosterEditButtons}>
						<SendouButton
							variant="primary"
							size="small"
							isDisabled={
								props.isSubmitting ||
								selectedMemberIds().length !== props.minMembersPerTeam
							}
							onClick={handleSubmit}
							testId={`save-active-roster-button-${props.side}`}
						>
							{t("common:actions.submit")}
						</SendouButton>
						{props.defaultIsEditing ? null : (
							<SendouButton
								variant="outlined"
								size="small"
								onClick={handleCancel}
							>
								{t("common:actions.cancel")}
							</SendouButton>
						)}
					</div>
				</div>
			) : null}
			{showEditButton() ? (
				<SendouButton
					icon={<Edit />}
					class="mt-4 mx-auto"
					size="small"
					onClick={() => {
						setSelectedMemberIds(activeMembers().map((m) => m.id));
						setIsEditing(true);
					}}
					testId={`edit-active-roster-button-${props.side}`}
				>
					{t("common:actions.edit")}
				</SendouButton>
			) : null}
		</div>
	);
}

function rosterIdentityKey(team: RosterTabTeam) {
	return [
		team.members.map((member) => member.id).join("-"),
		(team.subbedOut ?? []).join("-"),
	].join("_");
}

function TeamHeader(props: { team: RosterTabTeam; side: "alpha" | "bravo" }) {
	const { t } = useTranslation(["common"]);
	const headerAside = children(() => props.team.headerAside);

	const tierText = () =>
		props.team.tier
			? `${props.team.tier.name.toLowerCase()}${props.team.tier.isPlus ? "+" : ""}`
			: undefined;

	const aside = () =>
		headerAside() ? (
			<div class={styles.teamHeaderAside}>{headerAside()}</div>
		) : null;

	const meta = () => (
		<div class="stack xs horizontal items-center text-lighter">
			{typeof props.team.seed === "number" ? (
				<span>{t("common:seed", { number: props.team.seed })}</span>
			) : null}
			<Show when={tierText() ? props.team.tier : undefined}>
				{(tier) => (
					<div class="stack xxs horizontal items-center">
						<TierImage tier={tier()} width={20} />
						<span class="text-capitalize">{tierText()}</span>
					</div>
				)}
			</Show>
		</div>
	);

	return (
		<Show
			when={props.team.team}
			fallback={
				<div class="stack horizontal sm items-center">
					<div class={styles.teamAvatar} data-side={props.side} />
					<div
						class={[
							"stack justify-center line-height-tight",
							styles.teamHeaderText,
						]}
					>
						<h2
							class={[
								"text-main-forced font-bold truncate",
								styles.teamNameHeading,
							]}
							title={defaultName(props.team)}
						>
							{defaultName(props.team)}
						</h2>
						{meta()}
					</div>
					{aside()}
				</div>
			}
		>
			{(team) => (
				<div class="stack horizontal sm items-center">
					<a href={team().url} class="stack horizontal sm min-w-0">
						<Avatar
							url={team().avatar}
							identiconInput={team().name}
							size="sm"
						/>
						<div
							class={[
								"stack justify-center line-height-tight",
								styles.teamHeaderText,
							]}
						>
							<h2
								class={[
									"text-main-forced font-bold truncate",
									styles.teamNameHeading,
								]}
								title={team().name}
							>
								{team().name}
							</h2>
							{meta()}
						</div>
					</a>
					{aside()}
				</div>
			)}
		</Show>
	);
}

function defaultName(team: RosterTabTeam) {
	invariant(team.defaultName, "team or defaultName must be provided");

	return team.defaultName;
}

function MemberTierPopover(props: {
	tier?: { name: TierName; isPlus: boolean } | "CALCULATING";
}) {
	return (
		<Show when={props.tier}>
			{(tier) => (
				<SendouPopover
					trigger={
						<SendouButton
							variant="minimal"
							class={styles.tierBadge}
							aria-label="Tier"
						>
							<TierBadgeImage tier={tier()} />
						</SendouButton>
					}
				>
					<MemberTierPopoverContent tier={tier()} />
				</SendouPopover>
			)}
		</Show>
	);
}

function TierBadgeImage(props: {
	tier: { name: TierName; isPlus: boolean } | "CALCULATING";
}) {
	return (
		<Show
			when={props.tier !== "CALCULATING" ? props.tier : undefined}
			fallback={
				<Image
					path={tierImageUrl("CALCULATING")}
					alt=""
					width={22}
					height={22 * 0.8675}
				/>
			}
		>
			{(tier) => <TierImage tier={tier()} width={22} />}
		</Show>
	);
}

function MemberTierPopoverContent(props: {
	tier: { name: TierName; isPlus: boolean } | "CALCULATING";
}) {
	const { t } = useTranslation(["q"]);

	return (
		<Show
			when={props.tier !== "CALCULATING" ? props.tier : undefined}
			fallback={
				<div class={styles.tierPopover}>
					<Image
						path={tierImageUrl("CALCULATING")}
						alt=""
						width={80}
						height={80 * 0.8675}
					/>
					<span class={styles.tierPopoverName}>
						{t("q:looking.sp.calculating")}
					</span>
				</div>
			}
		>
			{(tier) => (
				<div class={styles.tierPopover}>
					<TierImage tier={tier()} width={80} />
					<span class={styles.tierPopoverName}>
						{tier().name.toLowerCase()}
						{tier().isPlus ? "+" : ""}
					</span>
				</div>
			)}
		</Show>
	);
}

function LeavingPopover(props: Pick<RosterTabMember, "leaving">) {
	return (
		<Show when={props.leaving}>
			{(leaving) => (
				<SendouPopover
					trigger={
						<SendouButton
							variant="minimal"
							class={styles.leavingBadge}
							aria-label={leaving().label}
						>
							<LogOut size={14} />
						</SendouButton>
					}
				>
					<div
						class={styles.leavingPopover}
						data-testid="roster-leaving-popover"
					>
						<div class={styles.subbedOutHeader}>{leaving().label}</div>
						{leaving().explanation}
					</div>
				</SendouPopover>
			)}
		</Show>
	);
}

function MemberMeta(props: { weaponPool?: Array<MainWeaponId> }) {
	return (
		<Show
			when={
				props.weaponPool && props.weaponPool.length > 0
					? props.weaponPool
					: undefined
			}
		>
			{(weaponPool) => (
				<div class={styles.memberMeta}>
					<WeaponPool weapons={weaponPool()} size={18} />
				</div>
			)}
		</Show>
	);
}

function SubbedOutPopover(props: { members: Array<RosterTabMember> }) {
	const { t } = useTranslation(["q"]);

	return (
		<SendouPopover
			trigger={
				<SendouButton variant="minimal" size="small" class="h-max">
					<div class={styles.subbedOutTrigger}>
						<div class={styles.subbedOutIcon}>
							<Armchair size={16} />
						</div>
						+{props.members.length}
					</div>
				</SendouButton>
			}
		>
			<div class={styles.subbedOutPopover}>
				<div class={styles.subbedOutHeader}>{t("q:match.subbedOut")}</div>
				<For each={props.members} keyed={(member) => member.id}>
					{(member) => (
						<RosterMemberLink
							member={member()}
							class="stack horizontal sm items-center"
						/>
					)}
				</For>
			</div>
		</SendouPopover>
	);
}

function RosterMemberLink(props: { member: RosterTabMember; class?: string }) {
	const cardData = useUserCardData(() => props.member.id);

	return (
		<UserCard userId={props.member.id}>
			<span class={props.class}>
				<Avatar
					user={props.member}
					size="xxs"
					sentiment={cardData()?.privateNote?.sentiment}
					withStatus
				/>
				<div class={styles.memberNameStack}>
					<span>{props.member.username}</span>
					{props.member.inGameName ? (
						<span class={styles.memberInGameName}>
							{props.member.inGameName}
						</span>
					) : null}
				</div>
			</span>
		</UserCard>
	);
}
