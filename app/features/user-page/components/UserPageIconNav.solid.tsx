// twin-of: UserPageIconNav.tsx@a1470e18a73c
import { useLocation } from "@solidjs/router";
import { For } from "solid-js";
import { Image } from "~/components/Image";
import { navIconUrl } from "~/utils/urls";
import styles from "./UserPageIconNav.module.css";

export interface UserPageNavItem {
	to: string;
	iconName: string;
	label: string;
	count?: number;
	isVisible: boolean;
	testId?: string;
	end?: boolean;
}

export function UserPageIconNav(props: { items: UserPageNavItem[] }) {
	const location = useLocation();
	const visibleItems = () => props.items.filter((item) => item.isVisible);

	const isActive = (item: UserPageNavItem) => {
		const locationPathname = location.pathname.toLowerCase();
		const toPathname = item.to.toLowerCase();
		if (locationPathname === toPathname) return true;

		return (
			!(item.end ?? true) &&
			locationPathname.startsWith(toPathname) &&
			locationPathname.charAt(toPathname.length) === "/"
		);
	};

	return (
		<nav class={styles.iconNav}>
			<For each={visibleItems()} keyed={(item) => item.to}>
				{(item) => (
					<a
						href={item().to}
						data-testid={item().testId}
						class={[styles.iconNavItem, { [styles.active]: isActive(item()) }]}
						aria-label={
							item().count !== undefined
								? `${item().label} (${item().count})`
								: undefined
						}
					>
						<Image
							path={navIconUrl(item().iconName)}
							width={24}
							height={24}
							alt=""
						/>
						<span class={[styles.label, "truncate"]}>{item().label}</span>
					</a>
				)}
			</For>
		</nav>
	);
}
