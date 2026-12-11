// twin-of: UserPageIconNav.tsx@a1470e18a73c
import { useLocation } from "@solidjs/router";
import { For } from "solid-js";
import { Image } from "~/components/Image";
import { isNavLinkActive } from "~/glue/nav-link.solid";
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

	const isActive = (item: UserPageNavItem) =>
		isNavLinkActive(location.pathname, item.to, item.end);

	return (
		<nav class={styles.iconNav}>
			<For each={visibleItems()} keyed={(item) => item.to}>
				{(item) => (
					<a
						href={item().to}
						data-testid={item().testId}
						class={[styles.iconNavItem, { [styles.active]: isActive(item()) }]}
						aria-current={isActive(item()) ? "page" : undefined}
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
