import { For } from "solid-js";
import {
	GraphicContainer,
	GraphicDateSubtitle,
	GraphicFooter,
	GraphicHeader,
	GraphicSiteUrl,
	GraphicTitle,
} from "~/features/img-export/components/Graphic";
import type { LFGType } from "~/features/lfg/lfg-constants";
import { lfgSearchParams } from "~/features/lfg/lfg-search-params";
import type { UnifiedLanguageCode } from "~/modules/i18n/config";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { databaseTimestampToDate } from "~/utils/dates";
import { avatarUrl, LFG_PAGE } from "~/utils/urls";
import { Avatar } from "./Avatar";
import { Flag } from "./Flag";
import { WeaponImage } from "./Image";
import styles from "./LFGPostGraphic.module.css";

const GRAPHIC_WIDTH = 480;
const WEAPON_SIZE = 40;
const MEMBER_WEAPON_SIZE = 28;

interface LFGPostGraphicUser {
	id: number;
	username: string;
	avatar: string | null;
	country: string | null;
	weaponPool: Array<{
		weaponSplId: MainWeaponId;
		isFavorite: boolean | number;
		isTenStar: boolean | number;
	}>;
}

export interface LFGPostGraphicPost {
	id: number;
	type: LFGType;
	text: string;
	updatedAt: number;
	timezone: string;
	languages: UnifiedLanguageCode[] | null;
	author: LFGPostGraphicUser;
	team: {
		name: string;
		avatarUrl: string | null;
		members: Array<LFGPostGraphicUser>;
	} | null;
}

/** Search param carrying the post id so the QR code lands on the post itself */
export const lfgPostGraphicPath = (postId: number) =>
	lfgSearchParams.href(LFG_PAGE, { post: postId });

export function LFGPostGraphic(props: { post: LFGPostGraphicPost }) {
	return (
		<GraphicContainer width={GRAPHIC_WIDTH}>
			<PostHeader post={props.post} />
			<div class={styles.details}>
				{props.post.team ? null : (
					<WeaponsRow weapons={props.post.author.weaponPool} />
				)}
				<DetailPills post={props.post} />
			</div>
			{props.post.team ? (
				<TeamMembersList members={props.post.team.members} />
			) : null}
			<div class={styles.textBox}>{props.post.text}</div>
			<GraphicFooter>
				<GraphicSiteUrl path={lfgPostGraphicPath(props.post.id)} />
			</GraphicFooter>
		</GraphicContainer>
	);
}

function PostHeader(props: { post: LFGPostGraphicPost }) {
	const { t } = useTranslation(["lfg"]);

	return (
		<GraphicHeader
			avatarUrl={
				props.post.team
					? (props.post.team.avatarUrl ?? undefined)
					: userAvatarUrl(props.post.author)
			}
			identiconInput={props.post.team?.name ?? String(props.post.author.id)}
			titleRow={
				<>
					{!props.post.team && props.post.author.country ? (
						<Flag countryCode={props.post.author.country} tiny />
					) : null}
					<GraphicTitle>
						{props.post.team?.name ?? props.post.author.username}
					</GraphicTitle>
				</>
			}
			subtitle={
				<GraphicDateSubtitle
					date={databaseTimestampToDate(props.post.updatedAt)}
				/>
			}
			trailing={
				<div class={styles.typeBadge}>{t(`lfg:types.${props.post.type}`)}</div>
			}
			alignTrailingWithTitle
		/>
	);
}

function WeaponsRow(props: {
	weapons: LFGPostGraphicUser["weaponPool"];
	size?: number;
}) {
	return (
		<>
			{props.weapons.length === 0 ? null : (
				<div class={styles.weapons}>
					<For each={props.weapons}>
						{(weapon) => (
							<WeaponImage weapon={weapon} size={props.size ?? WEAPON_SIZE} />
						)}
					</For>
				</div>
			)}
		</>
	);
}

function DetailPills(props: { post: LFGPostGraphicPost }) {
	return (
		<div class={styles.pills}>
			<div class={styles.pill}>{timezoneOffsetLabel(props.post.timezone)}</div>
			{props.post.languages && props.post.languages.length > 0 ? (
				<div class={styles.pill}>{languagesLabel(props.post.languages)}</div>
			) : null}
		</div>
	);
}

function TeamMembersList(props: {
	members: NonNullable<LFGPostGraphicPost["team"]>["members"];
}) {
	return (
		<div class={styles.members}>
			<For each={props.members}>
				{(member) => (
					<div class={styles.member}>
						<Avatar
							url={userAvatarUrl(member)}
							identiconInput={String(member.id)}
							size="xxs"
							alt=""
						/>
						<div class={styles.memberName}>
							{member.country ? (
								<Flag countryCode={member.country} tiny />
							) : null}
							<span class={styles.memberUsername}>{member.username}</span>
						</div>
						<WeaponsRow weapons={member.weaponPool} size={MEMBER_WEAPON_SIZE} />
					</div>
				)}
			</For>
		</div>
	);
}

function userAvatarUrl(user: LFGPostGraphicUser) {
	return user.avatar ? avatarUrl(user.avatar, "lg") : undefined;
}

function languagesLabel(languages: UnifiedLanguageCode[]) {
	return languages.join(" / ").toUpperCase();
}

/** e.g. "GMT+3", absolute rather than relative to the viewer since the image travels */
function timezoneOffsetLabel(timezone: string) {
	// biome-ignore lint/plugin: text of an exported image, not of the page
	const offsetPart = new Intl.DateTimeFormat("en", {
		timeZone: timezone,
		timeZoneName: "shortOffset",
	})
		.formatToParts(new Date())
		.find((part) => part.type === "timeZoneName");

	return offsetPart?.value ?? timezone;
}
