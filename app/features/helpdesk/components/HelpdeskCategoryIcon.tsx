import clsx from "clsx";
import {
	Bug,
	CircleQuestionMark,
	Flag,
	GitMerge,
	Lightbulb,
	type LucideIcon,
	MessageCircle,
	ShieldCheck,
	Trophy,
	UserPen,
} from "lucide-react";
import type { HelpdeskCategory } from "../helpdesk-constants";
import styles from "./HelpdeskCategoryIcon.module.css";

/** "Report a user" is offered next to the categories but files a user report instead of a post. */
export type HelpdeskPickerEntry = HelpdeskCategory | "REPORT_USER";

const ICONS: Record<HelpdeskPickerEntry, LucideIcon> = {
	REQUEST_ROLE: ShieldCheck,
	CHANGE_FRIEND_CODE: UserPen,
	LINK_X_RANK: Trophy,
	MERGE_ACCOUNTS: GitMerge,
	BUG_REPORT: Bug,
	QUESTION: CircleQuestionMark,
	FEEDBACK: Lightbulb,
	OTHER: MessageCircle,
	REPORT_USER: Flag,
};

const TONES: Partial<Record<HelpdeskPickerEntry, string>> = {
	REQUEST_ROLE: styles.success,
	LINK_X_RANK: styles.warning,
	REPORT_USER: styles.error,
	BUG_REPORT: styles.error,
	FEEDBACK: styles.success,
};

/** The category's icon on a tinted square. */
export function HelpdeskCategoryIcon({
	category,
	size = "md",
}: {
	category: HelpdeskPickerEntry;
	size?: "sm" | "md";
}) {
	const Icon = ICONS[category];

	return (
		<span
			className={clsx(styles.icon, TONES[category], {
				[styles.small]: size === "sm",
			})}
			aria-hidden
		>
			<Icon size={size === "sm" ? 16 : 20} />
		</span>
	);
}
