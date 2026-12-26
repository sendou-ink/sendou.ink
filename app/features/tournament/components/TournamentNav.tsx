import { useLocation } from "@solidjs/router";
import { dynamic } from "@solidjs/web";
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	For,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import {
	CalendarClock,
	ClipboardCheck,
	LayoutGrid,
	LifeBuoy,
	type LucideIcon,
	Medal,
	Menu,
	RadioTower,
	ScrollText,
	Settings,
	Trophy,
	Tv,
	UserPlus,
	Users,
} from "~/components/icons/lucide";
import { NotificationDot } from "~/components/NotificationDot";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "~/features/admin/core/dev-controls";
import { useUser } from "~/features/auth/core/user";
import { tournamentBroadcastsPage } from "~/features/broadcast/broadcast-urls";
import * as TournamentHelpdesk from "~/features/helpdesk/core/TournamentHelpdesk";
import { tournamentHelpdeskPage } from "~/features/helpdesk/helpdesk-urls";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { tournamentBracketsPage } from "~/features/tournament-bracket/tournament-bracket-urls";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { isNavLinkActive } from "~/utils/nav-link";
import {
	tournamentAdminPage,
	tournamentDivisionsPage,
	tournamentInfoPage,
	tournamentMatchesPage,
	tournamentRegisterPage,
	tournamentResultsPage,
	tournamentRulesPage,
	tournamentStreamsPage,
	tournamentSubsPage,
	tournamentTeamsPage,
} from "~/utils/urls";
import { tournamentNameParts } from "../tournament-utils";
import styles from "./TournamentNav.module.css";

type NavItemKey =
	| "register"
	| "brackets"
	| "divisions"
	| "matches"
	| "teams"
	| "streams"
	| "broadcast"
	| "results"
	| "rules"
	| "lfg"
	| "helpdesk"
	| "admin";

interface NavItem {
	key: NavItemKey;
	label: string;
	to: string;
	icon: LucideIcon;
	end?: boolean;
	testId?: string;
	/** Something waits for the user behind the item, told on the hamburger while the item is collapsed into it. */
	hasNotification?: boolean;
}

const PRIORITY_ORDER: NavItemKey[] = [
	"register",
	"brackets",
	"divisions",
	"matches",
	"teams",
	"results",
	"lfg",
	"streams",
	"rules",
	"helpdesk",
	"broadcast",
	"admin",
];

export function TournamentNav(props: {
	tournament: Tournament;
	streamsCount: number;
	/** Requests waiting for a handler, told on the helpdesk tab to the organizers. */
	helpdeskWaitingCount?: number;
}) {
	const { t } = useTranslation(["tournament"]);
	const navItems = useNavItems(
		() => props.tournament,
		() => props.streamsCount,
		() => props.helpdeskWaitingCount ?? 0,
	);
	const { visibleCount, containerRef, measureRef } = useNavOverflow(() =>
		navItems()
			.map((item) => item.key)
			.join(),
	);
	const [overflowOpen, setOverflowOpen] = createSignal(false);

	const overflowItems = () => {
		const count = visibleCount();
		return count === null ? [] : navItems().slice(count);
	};

	const nameParts = () => tournamentNameParts(props.tournament);

	const homeHref = () => tournamentInfoPage(props.tournament.ctx.id);
	const location = useLocation();

	return (
		<nav class={styles.nav} aria-label={t("tournament:nav.label")}>
			<a
				href={homeHref()}
				class={[
					styles.identity,
					{ active: isNavLinkActive(location.pathname, homeHref()) },
				]}
				aria-current={
					isNavLinkActive(location.pathname, homeHref()) ? "true" : undefined
				}
				noscroll=""
			>
				<Avatar url={props.tournament.ctx.logoUrl} size="sm" alt="" />
				<div class={styles.identityText}>
					<span class={[styles.identityName, "truncate"]}>
						{nameParts().name}
					</span>
					{nameParts().subtext ? (
						<span class={styles.identitySubtext}>
							<span class="truncate">{nameParts().subtext}</span>
						</span>
					) : null}
				</div>
			</a>

			<div class={styles.separator} aria-hidden="true" />

			<div class={styles.itemsWrapper} ref={containerRef}>
				<ul
					class={[
						styles.items,
						{ [styles.itemsUnmeasured]: visibleCount() === null },
					]}
					ref={measureRef}
				>
					<For each={navItems()} keyed={(item) => item.key}>
						{(item, index) => (
							<li
								class={styles.itemSlot}
								data-hidden={
									visibleCount() !== null && index() >= visibleCount()!
										? "true"
										: undefined
								}
							>
								<NavItemLink item={item()} />
								{visibleCount() === null ? (
									<SendouButton
										variant="minimal"
										size="big"
										icon={<Menu />}
										aria-hidden="true"
										tabindex={-1}
										class={styles.overflowHint}
									/>
								) : null}
							</li>
						)}
					</For>
				</ul>

				{overflowItems().some((item) => item.hasNotification) ? (
					<NotificationDot
						class={styles.hamburgerDot}
						testId="tournament-nav-more-dot"
					/>
				) : null}
				{overflowItems().length > 0 ? (
					<SendouPopover
						placement="bottom end"
						isOpen={overflowOpen()}
						onOpenChange={setOverflowOpen}
						trigger={
							<SendouButton
								variant="minimal"
								size="big"
								icon={<Menu />}
								aria-label={t("tournament:nav.moreItems")}
								class={styles.hamburger}
							/>
						}
					>
						<ul class={styles.overflowList}>
							<For each={overflowItems()} keyed={(item) => item.key}>
								{(item) => (
									<li>
										<NavItemLink
											item={item()}
											overflow
											onNavigate={() => setOverflowOpen(false)}
										/>
									</li>
								)}
							</For>
						</ul>
					</SendouPopover>
				) : null}
			</div>
		</nav>
	);
}

function useNavItems(
	tournament: Accessor<Tournament>,
	streamsCount: Accessor<number>,
	helpdeskWaitingCount: Accessor<number>,
): Accessor<NavItem[]> {
	const { t } = useTranslation(["tournament"]);
	const user = useUser();

	return createMemo(() => {
		const tournamentValue = tournament();
		const items: Partial<Record<NavItemKey, NavItem>> = {};

		// invitational registration is never "open", but captains still need the page for roster & map pool
		const showRegisterForInvitationalCaptain =
			tournamentValue.isInvitational &&
			!tournamentValue.hasStarted &&
			Boolean(tournamentValue.ownedTeamByUser(user()));

		if (
			tournamentValue.registrationOpen ||
			showRegisterForInvitationalCaptain
		) {
			items.register = {
				key: "register",
				label: t("tournament:nav.register"),
				to: tournamentRegisterPage(tournamentValue.ctx.id),
				icon: ClipboardCheck,
				testId: "register-tab",
			};
		}

		// a league with several divisions reaches its brackets through the divisions page, one division at a time
		if (tournamentValue.leagueDivisions.length > 1) {
			items.divisions = {
				key: "divisions",
				label: t("tournament:nav.divisions"),
				to: tournamentDivisionsPage(tournamentValue.ctx.id),
				icon: LayoutGrid,
				testId: "divisions-tab",
			};
		} else {
			items.brackets = {
				key: "brackets",
				label: t("tournament:nav.brackets"),
				to: tournamentBracketsPage({ tournamentId: tournamentValue.ctx.id }),
				icon: Trophy,
				testId: "brackets-tab",
			};
		}

		if (tournamentValue.isLeague && tournamentValue.hasStarted) {
			items.matches = {
				key: "matches",
				label: t("tournament:nav.matches"),
				to: tournamentMatchesPage(tournamentValue.ctx.id),
				icon: CalendarClock,
				testId: "matches-tab",
			};
		}

		items.teams = {
			key: "teams",
			label: t("tournament:nav.teams", {
				count: tournamentValue.ctx.teams.length,
			}),
			to: tournamentTeamsPage(tournamentValue.ctx.id),
			icon: Users,
			end: false,
			testId: "teams-tab",
		};

		if (tournamentValue.hasStarted && !tournamentValue.everyBracketOver) {
			items.streams = {
				key: "streams",
				label: t("tournament:nav.streams", {
					count: streamsCount(),
				}),
				to: tournamentStreamsPage(tournamentValue.ctx.id),
				icon: Tv,
			};
		}

		if (tournamentValue.hasStarted) {
			items.results = {
				key: "results",
				label: t("tournament:nav.results"),
				to: tournamentResultsPage(tournamentValue.ctx.id),
				icon: Medal,
				testId: "results-tab",
			};
		}

		if (tournamentValue.hasRulesPage) {
			items.rules = {
				key: "rules",
				label: t("tournament:nav.rules"),
				to: tournamentRulesPage(tournamentValue.ctx.id),
				icon: ScrollText,
			};
		}

		const showLfg =
			!tournamentValue.isInvitational &&
			!tournamentValue.everyBracketOver &&
			tournamentValue.lfgEnabled;
		if (showLfg) {
			items.lfg = {
				key: "lfg",
				label: tournamentValue.registrationOpen
					? t("tournament:nav.looking")
					: t("tournament:nav.subs"),
				to: tournamentSubsPage(tournamentValue.ctx.id),
				icon: UserPlus,
			};
		}

		if (
			user() &&
			TournamentHelpdesk.settingsOf(tournamentValue.ctx.settings).enabled
		) {
			items.helpdesk = {
				key: "helpdesk",
				label:
					helpdeskWaitingCount() > 0
						? t("tournament:nav.helpdeskWaiting", {
								count: helpdeskWaitingCount(),
							})
						: t("tournament:nav.helpdesk"),
				to: tournamentHelpdeskPage(tournamentValue.ctx.id),
				icon: LifeBuoy,
				end: false,
				testId: "helpdesk-tab",
				hasNotification: helpdeskWaitingCount() > 0,
			};
		}

		// the outro (results, bracket, thanks for watching) runs after the last match
		if (
			tournamentValue.isOrganizerOrStreamer(user()) &&
			!tournamentValue.ctx.isFinalized
		) {
			items.broadcast = {
				key: "broadcast",
				label: t("tournament:nav.broadcast"),
				to: tournamentBroadcastsPage(tournamentValue.ctx.id),
				icon: RadioTower,
				end: false,
				testId: "broadcast-tab",
			};
		}

		const showAdmin =
			tournamentValue.isOrganizer(user()) &&
			(!tournamentValue.ctx.isFinalized || DANGEROUS_CAN_ACCESS_DEV_CONTROLS);
		// streamers and pool captains of a LAN get the stations board only
		const showStationsBoardOnly =
			!showAdmin &&
			tournamentValue.isLan &&
			!tournamentValue.ctx.isFinalized &&
			tournamentValue.canSeeStationsBoard(user());
		const showStreamOnly =
			!showAdmin &&
			!showStationsBoardOnly &&
			!tournamentValue.ctx.isFinalized &&
			tournamentValue.isOrganizerOrStreamer(user());
		if (showAdmin || showStationsBoardOnly || showStreamOnly) {
			items.admin = {
				key: "admin",
				label: t("tournament:nav.admin"),
				to: showStationsBoardOnly
					? `${tournamentAdminPage(tournamentValue.ctx.id)}/board`
					: showStreamOnly
						? `${tournamentAdminPage(tournamentValue.ctx.id)}/stream`
						: tournamentAdminPage(tournamentValue.ctx.id),
				icon: Settings,
				end: false,
				testId: "admin-tab",
			};
		}

		return PRIORITY_ORDER.flatMap((key) => (items[key] ? [items[key]!] : []));
	});
}

function NavItemLink(props: {
	item: NavItem;
	overflow?: boolean;
	onNavigate?: () => void;
}) {
	const location = useLocation();
	const Icon = dynamic(() => props.item.icon);

	const isActive = () =>
		isNavLinkActive(location.pathname, props.item.to, props.item.end);

	return (
		<a
			href={props.item.to}
			noscroll=""
			class={[
				props.overflow ? styles.overflowLink : styles.link,
				{ [styles.linkActive]: isActive() },
			]}
			aria-current={isActive() ? "true" : undefined}
			onClick={() => props.onNavigate?.()}
			data-testid={props.item.testId}
		>
			<span class={styles.icon} aria-hidden="true">
				<Icon />
			</span>
			<span class={styles.label}>{props.item.label}</span>
		</a>
	);
}

// space for the absolutely positioned overflow hamburger: its 28px icon box plus breathing room, kept in sync with `.itemsUnmeasured`
const HAMBURGER_WIDTH = 36;

/**
 * How many items fit before the hamburger, `null` until measured: the server render (and the first one in
 * the browser) leaves it to CSS, which wraps what does not fit out of view and shows a stand-in hamburger.
 * Measured again whenever the set of items (`itemKeys`) changes, the nav or an item resizes or fonts load.
 */
function useNavOverflow(itemKeys: Accessor<string>) {
	let container: HTMLDivElement | undefined;
	let list: HTMLUListElement | undefined;
	const [visibleCount, setVisibleCount] = createSignal<number | null>(null);

	createEffect(createMemo(itemKeys), () => {
		if (!container || !list) return;
		const measuredContainer = container;
		const measuredList = list;

		const computeVisible = () => {
			// read fresh: items swapped for others (another tournament, same count) are new elements
			const slots = Array.from(measuredList.children) as HTMLElement[];
			const containerWidth = measuredContainer.getBoundingClientRect().width;
			const gap =
				Number.parseFloat(getComputedStyle(measuredList).columnGap) || 0;
			// summed from widths, the unmeasured list wraps so the slots' positions can't be used
			let rightEdge = -gap;
			const rightEdges = slots.map((slot) => {
				rightEdge += gap + slot.getBoundingClientRect().width;
				return rightEdge;
			});

			const totalWidth = rightEdges.at(-1) ?? 0;
			if (totalWidth <= containerWidth) {
				setVisibleCount(slots.length);
				return;
			}

			const available = containerWidth - HAMBURGER_WIDTH;
			let count = 0;
			for (const edge of rightEdges) {
				if (edge <= available) {
					count++;
				} else {
					break;
				}
			}
			setVisibleCount(count);
		};

		computeVisible();

		const observer = new ResizeObserver(() => computeVisible());
		observer.observe(measuredContainer);
		for (const slot of Array.from(measuredList.children)) {
			observer.observe(slot);
		}

		document.fonts.addEventListener("loadingdone", computeVisible);

		return () => {
			observer.disconnect();
			document.fonts.removeEventListener("loadingdone", computeVisible);
		};
	});

	return {
		visibleCount,
		containerRef: (element: HTMLDivElement) => {
			container = element;
		},
		measureRef: (element: HTMLUListElement) => {
			list = element;
		},
	};
}
