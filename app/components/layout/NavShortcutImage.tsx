import { Match, Switch } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { navIconUrl } from "~/utils/urls";
import { Avatar } from "../Avatar";
import { Image } from "../Image";
import type * as NavShortcuts from "./NavShortcuts";

const ICON_SIZE = 24;

type ShortcutOf<Type extends NavShortcuts.Shortcut["type"]> = Extract<
	NavShortcuts.Shortcut,
	{ type: Type }
>;

export function NavShortcutImage(props: {
	shortcut: NavShortcuts.Shortcut;
	class?: string;
}) {
	return (
		<Switch>
			<Match when={shortcutOf(props.shortcut, "page")}>
				{(shortcut) => (
					<Image
						path={navIconUrl(iconOf(shortcut().page))}
						alt=""
						size={ICON_SIZE}
						class={props.class}
					/>
				)}
			</Match>
			<Match when={shortcutOf(props.shortcut, "profile")}>
				{(shortcut) => (
					<Avatar user={shortcut().user} size="xxs" class={props.class} />
				)}
			</Match>
			<Match when={shortcutOf(props.shortcut, "membership")}>
				{(shortcut) => (
					<Avatar
						url={shortcut().membership.logoUrl}
						identiconInput={shortcut().membership.name}
						size="xxs"
						class={props.class}
					/>
				)}
			</Match>
		</Switch>
	);
}

/** Names a shortcut: the page's name, or the user's, team's or organization's own. */
export function useNavShortcutLabel() {
	const { t } = useTranslation(["common"]);

	return (shortcut: NavShortcuts.Shortcut) => {
		switch (shortcut.type) {
			case "page":
				return t(`common:pages.${shortcut.page.name}`);
			case "profile":
				return shortcut.user.username;
			case "membership":
				return shortcut.membership.name;
		}
	};
}

export function useNavGroupHeading() {
	const { t } = useTranslation(["front"]);

	return (group: NavShortcuts.Group) =>
		group.name === "you"
			? t("front:mobileNav.you")
			: t(`front:nav.${group.name}`);
}

function shortcutOf<Type extends NavShortcuts.Shortcut["type"]>(
	shortcut: NavShortcuts.Shortcut,
	type: Type,
) {
	return shortcut.type === type ? (shortcut as ShortcutOf<Type>) : undefined;
}

function iconOf(page: ShortcutOf<"page">["page"]) {
	return "icon" in page ? page.icon : page.name;
}
