import {
	createMemo,
	createSignal,
	For,
	onSettled,
	type Setter,
	Show,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import { Divider } from "~/components/Divider";
import { SendouButton } from "~/components/elements/Button";
import { WithTriggerProps } from "~/components/elements/Trigger";
import { Flag } from "~/components/Flag";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { WeaponImage } from "~/components/Image";
import { HardDriveDownload, SquarePen, Trash } from "~/components/icons/lucide";
import {
	LFGPostGraphic,
	lfgPostGraphicPath,
} from "~/components/LFGPostGraphic";
import { LocaleTime } from "~/components/LocaleTime";
import { ImageExportDialog } from "~/features/img-export/components/ImageExportDialog";
import { lfgNewPostPage } from "~/features/lfg/lfg-urls";
import {
	UserCard,
	useUserCardData,
} from "~/features/user-card/components/UserCard";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useUserIntlPreference } from "~/hooks/intl/useUserIntlPreference";
import { createSeededSignal } from "~/hooks/seeded-signal";
import type { UnifiedLanguageCode } from "~/modules/i18n/config";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import { databaseTimestampToDate } from "~/utils/dates";
import type { LfgPostsData } from "../api/lfg-queries";
import * as LFGPost from "../core/LFGPost";
import * as TimezoneDistance from "../core/TimezoneDistance";

import styles from "./LFGPostCard.module.css";

type BoardPost = LfgPostsData["posts"][number];
type BoardTeam = NonNullable<BoardPost["team"]>;

/** Keep in sync with `.textCollapsed` max-height */
const COLLAPSED_TEXT_HEIGHT = 150;
/** Server-side guess of whether the text gets clipped, corrected by measuring once mounted */
const CLIPPED_TEXT_GUESS = { length: 300, lines: 6 };
const CLOSENESS_TEXT_CLASS = {
	NEAR: "text-success",
	MIDDLE: "text-warning",
	FAR: "text-error",
} as const;

export function LFGPostCard(props: { post: BoardPost; onDelete: () => void }) {
	return (
		<Show
			when={props.post.team}
			fallback={<UserLFGPost post={props.post} onDelete={props.onDelete} />}
		>
			{(team) => (
				<TeamLFGPost
					post={props.post}
					team={team()}
					onDelete={props.onDelete}
				/>
			)}
		</Show>
	);
}

function UserLFGPost(props: { post: BoardPost; onDelete: () => void }) {
	const canEdit = useHasPermission(() => props.post, "EDIT");
	const canDelete = useHasPermission(() => props.post, "DELETE");
	const [isExpanded, setIsExpanded] = createSignal(false);

	return (
		<div class={styles.wideLayout}>
			<div class={styles.leftRow}>
				<PostUserHeader
					author={props.post.author}
					includeWeapons={!LFGPost.isCoachingOffer(props.post.type)}
				/>
				<PostTime
					createdAt={props.post.createdAt}
					updatedAt={props.post.updatedAt}
				/>
				<PostPills
					languages={props.post.languages}
					timezone={props.post.timezone}
					canEdit={canEdit()}
					post={props.post}
				/>
			</div>
			<div>
				<div class="stack horizontal justify-between items-center">
					<PostTextTypeHeader type={props.post.type} />
					{canDelete() ? (
						<PostDeleteButton
							type={props.post.type}
							onDelete={props.onDelete}
						/>
					) : null}
				</div>
				<PostExpandableText
					text={props.post.text}
					isExpanded={isExpanded()}
					setIsExpanded={setIsExpanded}
				/>
			</div>
		</div>
	);
}

function TeamLFGPost(props: {
	post: BoardPost;
	team: BoardTeam;
	onDelete: () => void;
}) {
	const viewerTimezone = useViewerTimezone();
	const canEdit = useHasPermission(() => props.post, "EDIT");
	const canDelete = useHasPermission(() => props.post, "DELETE");
	const [isExpanded, setIsExpanded] = createSignal(false);

	return (
		<div class={styles.wideLayout}>
			<div class="stack md">
				<div class="stack xs">
					<div class="stack horizontal sm items-center justify-between flex-wrap">
						<PostTeamLogoHeader team={props.team} />
						<div class="stack horizontal items-center sm flex-wrap">
							{viewerTimezone() ? (
								<PostTimezonePill
									timezone={props.post.timezone}
									viewerTimezone={viewerTimezone()!}
								/>
							) : null}
							{props.post.languages ? (
								<PostLanguagePill languages={props.post.languages} />
							) : null}
						</div>
					</div>
					<Divider />
					<div class="stack horizontal sm justify-between items-center flex-wrap">
						<PostTime
							createdAt={props.post.createdAt}
							updatedAt={props.post.updatedAt}
						/>
						{canEdit() ? (
							<div class="stack horizontal sm items-center flex-wrap justify-end">
								<PostImageExportDialog post={props.post} />
								<PostEditButton id={props.post.id} />
							</div>
						) : null}
					</div>
				</div>
				<Show
					when={isExpanded()}
					fallback={<PostTeamMembersPeek team={props.team} />}
				>
					<PostTeamMembersFull team={props.team} />
				</Show>
			</div>
			<div>
				<div class="stack horizontal justify-between">
					<PostTextTypeHeader type={props.post.type} />
					{canDelete() ? (
						<PostDeleteButton
							type={props.post.type}
							onDelete={props.onDelete}
						/>
					) : null}
				</div>
				<PostExpandableText
					text={props.post.text}
					isExpanded={isExpanded()}
					setIsExpanded={setIsExpanded}
					alwaysExpandable
				/>
			</div>
		</div>
	);
}

function PostTeamLogoHeader(props: { team: BoardTeam }) {
	return (
		<div class="stack horizontal sm items-center font-bold">
			{props.team.avatarUrl ? (
				<Avatar size="xs" url={props.team.avatarUrl} />
			) : null}
			{props.team.name}
		</div>
	);
}

function PostTeamMembersPeek(props: { team: BoardTeam }) {
	return (
		<div class="stack sm xs-row horizontal flex-wrap">
			<For each={props.team.members} keyed={(member) => member.id}>
				{(member) => <PostTeamMember member={member()} />}
			</For>
		</div>
	);
}

function PostTeamMembersFull(props: { team: BoardTeam }) {
	return (
		<div class="stack lg">
			<For each={props.team.members} keyed={(member) => member.id}>
				{(member) => <PostUserHeader author={member()} includeWeapons />}
			</For>
		</div>
	);
}

function PostTeamMember(props: { member: BoardTeam["members"][number] }) {
	const cardData = useUserCardData(() => props.member.id);

	return (
		<div class={["stack sm items-center", styles.teamMember]}>
			<UserCard userId={props.member.id} withMutualFriends>
				<span class="stack sm items-center">
					<Avatar
						size="xs"
						user={props.member}
						sentiment={cardData()?.privateNote?.sentiment}
					/>
					<span class={[styles.teamMemberName, "truncate"]}>
						{props.member.username}
					</span>
				</span>
			</UserCard>
		</div>
	);
}

function PostUserHeader(props: {
	author: BoardPost["author"];
	includeWeapons: boolean;
}) {
	const cardData = useUserCardData(() => props.author.id);

	return (
		<div class="stack sm">
			<div class="stack sm horizontal items-center">
				<div class="stack horizontal sm items-center text-md font-bold">
					<UserCard userId={props.author.id} withMutualFriends>
						<span class="stack sm horizontal items-center">
							<Avatar
								size="xsm"
								user={props.author}
								sentiment={cardData()?.privateNote?.sentiment}
							/>
							<span class={[styles.userName, "truncate"]}>
								{props.author.username}
							</span>
						</span>
					</UserCard>{" "}
					{props.author.country ? (
						<Flag countryCode={props.author.country} tiny />
					) : null}
				</div>
			</div>
			{props.includeWeapons ? (
				<div class="stack horizontal sm">
					<For
						each={props.author.weaponPool}
						keyed={(weapon) => weapon.weaponSplId}
					>
						{(weapon) => <WeaponImage weapon={weapon()} size={32} />}
					</For>
				</div>
			) : null}
		</div>
	);
}

function PostTime(props: { createdAt: number; updatedAt: number }) {
	const { t } = useTranslation(["lfg"]);
	const formatDistanceToNow = useFormatDistanceToNow();

	const createdAtDate = () => databaseTimestampToDate(props.createdAt);
	const updatedAtDate = () => databaseTimestampToDate(props.updatedAt);
	const overDayDifferenceBetween = () =>
		updatedAtDate().getTime() - createdAtDate().getTime() > 1000 * 60 * 60 * 24;

	return (
		<div class="text-lighter text-xs font-bold">
			<LocaleTime
				date={createdAtDate()}
				options={{
					month: "numeric",
					day: "numeric",
				}}
			/>{" "}
			{overDayDifferenceBetween() ? (
				<div class="text-xxs">
					<i>
						({t("lfg:post.lastActive")}{" "}
						{formatDistanceToNow(updatedAtDate(), {
							addSuffix: true,
						})}
						)
					</i>
				</div>
			) : null}
		</div>
	);
}

function PostPills(props: {
	timezone?: string | null;
	languages?: UnifiedLanguageCode[] | null;
	canEdit?: boolean;
	post: BoardPost;
}) {
	const viewerTimezone = useViewerTimezone();

	return (
		<div
			class={[
				"stack sm xs-row horizontal flex-wrap",
				{ invisible: !viewerTimezone() },
			]}
		>
			{typeof props.timezone === "string" && viewerTimezone() ? (
				<PostTimezonePill
					timezone={props.timezone}
					viewerTimezone={viewerTimezone()!}
				/>
			) : null}
			{!viewerTimezone() ? <PostTimezonePillPlaceholder /> : null}
			{props.languages ? (
				<PostLanguagePill languages={props.languages} />
			) : null}
			{props.canEdit ? <PostImageExportDialog post={props.post} /> : null}
			{props.canEdit ? <PostEditButton id={props.post.id} /> : null}
		</div>
	);
}

function PostTimezonePillPlaceholder() {
	return <div class={[styles.pill, styles.pillPlaceholder]} />;
}

function PostTimezonePill(props: { timezone: string; viewerTimezone: string }) {
	const diff = () =>
		TimezoneDistance.hourDifference(props.viewerTimezone, props.timezone);

	return (
		<div
			title={props.timezone}
			class={[
				styles.pill,
				CLOSENESS_TEXT_CLASS[TimezoneDistance.closeness(diff())],
			]}
		>
			{diff() === 0 ? "±" : ""}
			{diff() > 0 ? "+" : ""}
			{diff()}h
		</div>
	);
}

function PostLanguagePill(props: { languages: UnifiedLanguageCode[] }) {
	return (
		<div class={[styles.pill, styles.languagePill]}>
			{props.languages.join(" / ").toUpperCase()}
		</div>
	);
}

function PostTextTypeHeader(props: { type: BoardPost["type"] }) {
	const { t } = useTranslation(["lfg"]);

	return (
		<div class="text-xs text-lighter font-bold">
			{t(`lfg:types.${props.type}`)}
		</div>
	);
}

function PostEditButton(props: { id: number }) {
	const { t } = useTranslation(["common"]);

	return (
		<a class={styles.editButton} href={lfgNewPostPage(props.id)}>
			<SquarePen />
			{t("common:actions.edit")}
		</a>
	);
}

function PostImageExportDialog(props: { post: BoardPost }) {
	const { t } = useTranslation(["common"]);

	return (
		<ImageExportDialog
			trigger={
				<WithTriggerProps>
					{(trigger) => (
						<button type="button" class={styles.editButton} {...trigger}>
							<HardDriveDownload />
							{t("common:imageExport.export")}
						</button>
					)}
				</WithTriggerProps>
			}
			heading={t("common:imageExport.export")}
			filename={`lfg-post-${props.post.id}`}
			qrCodePath={lfgPostGraphicPath(props.post.id)}
		>
			<LFGPostGraphic post={props.post} />
		</ImageExportDialog>
	);
}

function PostDeleteButton(props: {
	type: BoardPost["type"];
	onDelete: () => void;
}) {
	const { t } = useTranslation(["common", "lfg"]);

	return (
		<FormWithConfirm
			dialogHeading={`Delete post (${(t(`lfg:types.${props.type}`) as string).toLowerCase()})?`}
			onConfirm={() => props.onDelete()}
		>
			<SendouButton
				class="small-text"
				variant="minimal-destructive"
				size="small"
				type="submit"
				icon={<Trash />}
			>
				{t("common:actions.delete")}
			</SendouButton>
		</FormWithConfirm>
	);
}

function PostExpandableText(props: {
	text: string;
	isExpanded: boolean;
	setIsExpanded: Setter<boolean>;
	/** Keeps the button even when the text fits, for expanding content outside the text (team roster) */
	alwaysExpandable?: boolean;
}) {
	const { t } = useTranslation(["common"]);
	const [isClipped, setIsClipped] = createSeededSignal(
		() =>
			props.text.length > CLIPPED_TEXT_GUESS.length ||
			props.text.split("\n").length > CLIPPED_TEXT_GUESS.lines,
	);
	let textElement!: HTMLDivElement;

	onSettled(() => {
		const observer = new ResizeObserver(() => {
			setIsClipped(textElement.offsetHeight > COLLAPSED_TEXT_HEIGHT);
		});
		observer.observe(textElement);

		return () => observer.disconnect();
	});

	const showButton = () => isClipped() || Boolean(props.alwaysExpandable);
	const isTextCollapsed = () => isClipped() && !props.isExpanded;

	return (
		<div
			class={[
				styles.textContainer,
				{
					[styles.textCollapsed]: isTextCollapsed(),
					[styles.textWithButtonBelow]: showButton() && !isTextCollapsed(),
				},
			]}
		>
			<div ref={textElement} class={styles.text}>
				{props.text}
			</div>
			{showButton() ? (
				<SendouButton
					onClick={() => props.setIsExpanded(!props.isExpanded)}
					class={
						isTextCollapsed()
							? styles.showAllButton
							: `${styles.showAllButton} ${styles.showAllButtonBelow}`
					}
					variant="outlined"
					size="small"
				>
					{props.isExpanded
						? t("common:actions.showLess")
						: t("common:actions.showMore")}
				</SendouButton>
			) : null}
			{isTextCollapsed() ? <div class={styles.textCut} /> : null}
		</div>
	);
}

/** `null` while unknown: a device's first visit, before hydration */
function useViewerTimezone() {
	const { timeZone, isLoaded } = useUserIntlPreference();

	return createMemo(() => {
		if (!isLoaded()) return null;

		return timeZone() ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
	});
}
