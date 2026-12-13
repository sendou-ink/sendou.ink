import clsx from "clsx";
import {
	CalendarClock,
	ClipboardCheck,
	LayoutGrid,
	LifeBuoy,
	Medal,
	Menu,
	RadioTower,
	ScrollText,
	Settings,
	Trophy,
	Tv,
	UserPlus,
	Users,
} from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { NavLink } from "react-router";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { NotificationDot } from "~/components/NotificationDot";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "~/features/admin/core/dev-controls";
import { useUser } from "~/features/auth/core/user";
import { tournamentBroadcastsPage } from "~/features/broadcast/broadcast-urls";
import * as TournamentHelpdesk from "~/features/helpdesk/core/TournamentHelpdesk";
import { tournamentHelpdeskPage } from "~/features/helpdesk/helpdesk-urls";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { tournamentBracketsPage } from "~/features/tournament-bracket/tournament-bracket-urls";
import { useIsomorphicLayoutEffect } from "~/hooks/useIsomorphicLayoutEffect";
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
	icon: React.ReactNode;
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

export function TournamentNav({
	tournament,
	streamsCount,
	helpdeskWaitingCount = 0,
}: {
	tournament: Tournament;
	streamsCount: number;
	/** Requests waiting for a handler, told on the helpdesk tab to the organizers. */
	helpdeskWaitingCount?: number;
}) {
	const { t } = useTranslation(["tournament"]);
	const navItems = useNavItems({
		tournament,
		streamsCount,
		helpdeskWaitingCount,
	});
	const { visibleCount, containerRef, measureRef } = useNavOverflow(
		navItems.map((item) => item.key).join(),
	);
	const [overflowOpen, setOverflowOpen] = React.useState(false);

	const overflowItems =
		visibleCount === null ? [] : navItems.slice(visibleCount);

	const { name, subtext } = tournamentNameParts(tournament);

	const homeHref = tournamentInfoPage(tournament.ctx.id);

	return (
		<nav className={styles.nav} aria-label={t("tournament:nav.label")}>
			<NavLink
				to={homeHref}
				className={styles.identity}
				end
				prefetch="intent"
				preventScrollReset
			>
				<Avatar url={tournament.ctx.logoUrl} size="sm" alt="" />
				<div className={styles.identityText}>
					<span className={clsx(styles.identityName, "truncate")}>{name}</span>
					{subtext ? (
						<span className={styles.identitySubtext}>
							<span className="truncate">{subtext}</span>
						</span>
					) : null}
				</div>
			</NavLink>

			<div className={styles.separator} aria-hidden="true" />

			<div className={styles.itemsWrapper} ref={containerRef}>
				<ul
					className={clsx(styles.items, {
						[styles.itemsUnmeasured]: visibleCount === null,
					})}
					ref={measureRef}
				>
					{navItems.map((item, index) => (
						<li
							key={item.key}
							className={styles.itemSlot}
							data-hidden={
								visibleCount !== null && index >= visibleCount
									? "true"
									: undefined
							}
						>
							<NavItemLink item={item} />
							{visibleCount === null ? (
								<SendouButton
									variant="minimal"
									size="big"
									icon={<Menu />}
									aria-hidden="true"
									tabIndex={-1}
									className={styles.overflowHint}
								/>
							) : null}
						</li>
					))}
				</ul>

				{overflowItems.some((item) => item.hasNotification) ? (
					<NotificationDot
						className={styles.hamburgerDot}
						testId="tournament-nav-more-dot"
					/>
				) : null}
				{overflowItems.length > 0 ? (
					<SendouPopover
						placement="bottom end"
						isOpen={overflowOpen}
						onOpenChange={setOverflowOpen}
						trigger={
							<SendouButton
								variant="minimal"
								size="big"
								icon={<Menu />}
								aria-label={t("tournament:nav.moreItems")}
								className={styles.hamburger}
							/>
						}
					>
						<ul className={styles.overflowList}>
							{overflowItems.map((item) => (
								<li key={item.key}>
									<NavItemLink
										item={item}
										overflow
										onNavigate={() => setOverflowOpen(false)}
									/>
								</li>
							))}
						</ul>
					</SendouPopover>
				) : null}
			</div>
		</nav>
	);
}

function useNavItems({
	tournament,
	streamsCount,
	helpdeskWaitingCount,
}: {
	tournament: Tournament;
	streamsCount: number;
	helpdeskWaitingCount: number;
}): NavItem[] {
	const { t } = useTranslation(["tournament"]);
	const user = useUser();

	const items: Partial<Record<NavItemKey, NavItem>> = {};

	// invitational registration is never "open", but captains still need the page for roster & map pool
	const showRegisterForInvitationalCaptain =
		tournament.isInvitational &&
		!tournament.hasStarted &&
		Boolean(tournament.ownedTeamByUser(user));

	if (tournament.registrationOpen || showRegisterForInvitationalCaptain) {
		items.register = {
			key: "register",
			label: t("tournament:nav.register"),
			to: tournamentRegisterPage(tournament.ctx.id),
			icon: <ClipboardCheck />,
			testId: "register-tab",
		};
	}

	// a league with several divisions reaches its brackets through the divisions page, one division at a time
	if (tournament.leagueDivisions.length > 1) {
		items.divisions = {
			key: "divisions",
			label: t("tournament:nav.divisions"),
			to: tournamentDivisionsPage(tournament.ctx.id),
			icon: <LayoutGrid />,
			testId: "divisions-tab",
		};
	} else {
		items.brackets = {
			key: "brackets",
			label: t("tournament:nav.brackets"),
			to: tournamentBracketsPage({ tournamentId: tournament.ctx.id }),
			icon: <Trophy />,
			testId: "brackets-tab",
		};
	}

	if (tournament.isLeague && tournament.hasStarted) {
		items.matches = {
			key: "matches",
			label: t("tournament:nav.matches"),
			to: tournamentMatchesPage(tournament.ctx.id),
			icon: <CalendarClock />,
			testId: "matches-tab",
		};
	}

	items.teams = {
		key: "teams",
		label: t("tournament:nav.teams", {
			count: tournament.ctx.teams.length,
		}),
		to: tournamentTeamsPage(tournament.ctx.id),
		icon: <Users />,
		end: false,
		testId: "teams-tab",
	};

	if (tournament.hasStarted && !tournament.everyBracketOver) {
		items.streams = {
			key: "streams",
			label: t("tournament:nav.streams", {
				count: streamsCount,
			}),
			to: tournamentStreamsPage(tournament.ctx.id),
			icon: <Tv />,
		};
	}

	if (tournament.hasStarted) {
		items.results = {
			key: "results",
			label: t("tournament:nav.results"),
			to: tournamentResultsPage(tournament.ctx.id),
			icon: <Medal />,
			testId: "results-tab",
		};
	}

	if (tournament.hasRulesPage) {
		items.rules = {
			key: "rules",
			label: t("tournament:nav.rules"),
			to: tournamentRulesPage(tournament.ctx.id),
			icon: <ScrollText />,
		};
	}

	const showLfg =
		!tournament.isInvitational &&
		!tournament.everyBracketOver &&
		tournament.lfgEnabled;
	if (showLfg) {
		items.lfg = {
			key: "lfg",
			label: tournament.registrationOpen
				? t("tournament:nav.looking")
				: t("tournament:nav.subs"),
			to: tournamentSubsPage(tournament.ctx.id),
			icon: <UserPlus />,
		};
	}

	if (user && TournamentHelpdesk.settingsOf(tournament.ctx.settings).enabled) {
		items.helpdesk = {
			key: "helpdesk",
			label:
				helpdeskWaitingCount > 0
					? t("tournament:nav.helpdeskWaiting", {
							count: helpdeskWaitingCount,
						})
					: t("tournament:nav.helpdesk"),
			to: tournamentHelpdeskPage(tournament.ctx.id),
			icon: <LifeBuoy />,
			end: false,
			testId: "helpdesk-tab",
			hasNotification: helpdeskWaitingCount > 0,
		};
	}

	// the outro (results, bracket, thanks for watching) runs after the last match
	if (tournament.isOrganizerOrStreamer(user) && !tournament.ctx.isFinalized) {
		items.broadcast = {
			key: "broadcast",
			label: t("tournament:nav.broadcast"),
			to: tournamentBroadcastsPage(tournament.ctx.id),
			icon: <RadioTower />,
			end: false,
			testId: "broadcast-tab",
		};
	}

	const showAdmin =
		tournament.isOrganizer(user) &&
		(!tournament.ctx.isFinalized || DANGEROUS_CAN_ACCESS_DEV_CONTROLS);
	// streamers and pool captains of a LAN get the stations board only
	const showStationsBoardOnly =
		!showAdmin &&
		tournament.isLan &&
		!tournament.ctx.isFinalized &&
		tournament.canSeeStationsBoard(user);
	const showStreamOnly =
		!showAdmin &&
		!showStationsBoardOnly &&
		!tournament.ctx.isFinalized &&
		tournament.isOrganizerOrStreamer(user);
	if (showAdmin || showStationsBoardOnly || showStreamOnly) {
		items.admin = {
			key: "admin",
			label: t("tournament:nav.admin"),
			to: showStationsBoardOnly
				? `${tournamentAdminPage(tournament.ctx.id)}/board`
				: showStreamOnly
					? `${tournamentAdminPage(tournament.ctx.id)}/stream`
					: tournamentAdminPage(tournament.ctx.id),
			icon: <Settings />,
			end: false,
			testId: "admin-tab",
		};
	}

	return PRIORITY_ORDER.flatMap((key) => (items[key] ? [items[key]!] : []));
}

function NavItemLink({
	item,
	overflow = false,
	onNavigate,
}: {
	item: NavItem;
	overflow?: boolean;
	onNavigate?: () => void;
}) {
	return (
		<NavLink
			to={item.to}
			end={item.end ?? true}
			prefetch="intent"
			preventScrollReset
			className={({ isActive }) =>
				clsx(overflow ? styles.overflowLink : styles.link, {
					[styles.linkActive]: isActive,
				})
			}
			onClick={onNavigate}
			data-testid={item.testId}
		>
			<span className={styles.icon} aria-hidden="true">
				{item.icon}
			</span>
			<span className={styles.label}>{item.label}</span>
		</NavLink>
	);
}

// space for the absolutely positioned overflow hamburger: its 28px icon box plus breathing room, kept in sync with `.itemsUnmeasured`
const HAMBURGER_WIDTH = 36;

/**
 * How many items fit before the hamburger, `null` until measured: the server render (and the first one in
 * the browser) leaves it to CSS, which wraps what does not fit out of view and shows a stand-in hamburger.
 * Measured again whenever the set of items (`itemKeys`) changes, the nav or an item resizes or fonts load.
 */
function useNavOverflow(itemKeys: string) {
	const containerRef = React.useRef<HTMLDivElement>(null);
	const measureRef = React.useRef<HTMLUListElement>(null);
	const [visibleCount, setVisibleCount] = React.useState<number | null>(null);

	useIsomorphicLayoutEffect(() => {
		const container = containerRef.current;
		const list = measureRef.current;
		if (!container || !list) return;

		const computeVisible = () => {
			// read fresh: items swapped for others (another tournament, same count) are new elements
			const slots = Array.from(list.children) as HTMLElement[];
			const containerWidth = container.getBoundingClientRect().width;
			const gap = Number.parseFloat(getComputedStyle(list).columnGap) || 0;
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
		observer.observe(container);
		for (const slot of Array.from(list.children)) {
			observer.observe(slot);
		}

		document.fonts.addEventListener("loadingdone", computeVisible);

		return () => {
			observer.disconnect();
			document.fonts.removeEventListener("loadingdone", computeVisible);
		};
	}, [itemKeys]);

	return { visibleCount, containerRef, measureRef };
}
