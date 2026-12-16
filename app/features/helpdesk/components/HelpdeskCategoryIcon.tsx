import { dynamic } from "@solidjs/web";
import {
	BookOpen,
	Bug,
	CircleCheck,
	CircleHelp,
	Crown,
	Flag,
	Gavel,
	GitMerge,
	LifeBuoy,
	type LucideIcon,
	MessageCircle,
	ShieldCheck,
	Trophy,
	UserMinus,
	UserPen,
	UserPlus,
} from "~/components/icons/lucide";
import type { HelpdeskCategory } from "../helpdesk-constants";
import styles from "./HelpdeskCategoryIcon.module.css";

/** "Report a user" is offered next to the categories but files a user report instead of a post. */
export type HelpdeskPickerEntry = HelpdeskCategory | "REPORT_USER";

/** A tournament's TO request, listed among the posts in the inbox. */
type HelpdeskIconKey = HelpdeskPickerEntry | "TO_REQUEST";

const ICONS: Record<HelpdeskIconKey, LucideIcon> = {
	REQUEST_ROLE: ShieldCheck,
	CHANGE_FRIEND_CODE: UserPen,
	LINK_X_RANK: Trophy,
	MERGE_ACCOUNTS: GitMerge,
	BUG_REPORT: Bug,
	QUESTION: CircleHelp,
	ADD_PLAYER: UserPlus,
	REMOVE_PLAYER: UserMinus,
	CHANGE_CAPTAIN: Crown,
	CHECK_IN_PROBLEM: CircleCheck,
	RULES_QUESTION: BookOpen,
	OTHER: MessageCircle,
	BAN_APPEAL: Gavel,
	REPORT_USER: Flag,
	TO_REQUEST: LifeBuoy,
};

const TONES: Partial<Record<HelpdeskIconKey, string>> = {
	REQUEST_ROLE: styles.success,
	LINK_X_RANK: styles.warning,
	REPORT_USER: styles.error,
	BAN_APPEAL: styles.error,
	BUG_REPORT: styles.error,
	CHECK_IN_PROBLEM: styles.warning,
	TO_REQUEST: styles.warning,
};

/** The category's icon on a tinted square. */
export function HelpdeskCategoryIcon(props: {
	category: HelpdeskIconKey;
	size?: "sm" | "md";
}) {
	const Icon = dynamic(() => ICONS[props.category]);
	const isSmall = () => props.size === "sm";

	return (
		<span
			class={[
				styles.icon,
				TONES[props.category],
				{ [styles.small]: isSmall() },
			]}
			aria-hidden="true"
		>
			<Icon size={isSmall() ? 16 : 20} />
		</span>
	);
}
