import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import { createSignal, For, onSettled } from "solid-js";
import { Config } from "~/config";
import type { PatronsListResponse } from "~/features/front-page/routes/patrons-list";
import { leaderboardsPage } from "~/features/leaderboards/leaderboards-urls";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import { localTimeZone } from "~/utils/dates";
import { GIT_COMMIT } from "~/utils/git-commit";
import { logger } from "~/utils/logger";
import {
	ANALYZER_URL,
	API_PAGE,
	ART_PAGE,
	ASSOCIATIONS_PAGE,
	BUILDS_PAGE,
	CALENDAR_PAGE,
	COMP_ANALYZER_URL,
	CONTRIBUTIONS_PAGE,
	DOCS_SITE_URL,
	EVENTS_PAGE,
	FAQ_PAGE,
	HELPDESK_PAGE,
	LFG_PAGE,
	LUTI_PAGE,
	lobbiesPage,
	NINTENDO_COMMUNITY_TOURNAMENTS_GUIDELINES_URL,
	navIconUrl,
	OBJECT_DAMAGE_CALCULATOR_URL,
	PATRONS_LIST_ROUTE,
	PLANNER_URL,
	PLUS_SUGGESTIONS_PAGE,
	PLUS_VOTING_RESULTS_PAGE,
	SCANNER_PAGE,
	SENDOU_INK_DISCORD_URL,
	SENDOU_INK_GITHUB_URL,
	SENDOU_LOVE_EMOJI_PATH,
	SENDOUQ_PAGE,
	SENDOUQ_RULES_PAGE,
	SETTINGS_PAGE,
	SUNKEN_SCROLLS_URL,
	SUPPORT_PAGE,
	scrimsPage,
	TIER_LIST_MAKER_URL,
	TIERS_PAGE,
	TROPHIES_PAGE,
	userPage,
	VODS_PAGE,
	WELCOME_PAGE,
	weaponParamsPage,
	XSEARCH_PAGE,
} from "~/utils/urls";
import { LinkButton } from "../elements/Button";
import { Image } from "../Image";
import { DiscordIcon } from "../icons/Discord";
import { GitHubIcon } from "../icons/GitHub";
import {
	BookOpen,
	Braces,
	CircleHelp,
	Hand,
	Heart,
	HeartHandshake,
	LifeBuoy,
	ScrollText,
} from "../icons/lucide";
import { PatreonIcon } from "../icons/Patreon";
import styles from "./Footer.module.css";

const MARQUEE_ROWS_COUNT = 3;
const MARQUEE_MOUNT_MARGIN = "400px";

const SITEMAP_COLUMNS = [
	{
		title: "nav.play",
		items: [
			{ name: "sendouq", url: SENDOUQ_PAGE },
			{ name: "sendouq", url: SENDOUQ_RULES_PAGE, label: "footer.link.qRules" },
			{ name: "sendouq", url: TIERS_PAGE, label: "footer.link.tiers" },
			{ name: "scrims", url: scrimsPage() },
			{ name: "lobbies", url: lobbiesPage() },
			{ name: "lfg", url: LFG_PAGE },
			{ name: "calendar", url: CALENDAR_PAGE },
			{ name: "calendar", url: EVENTS_PAGE, label: "footer.link.events" },
			{
				name: "leaderboards",
				url: leaderboardsPage({ type: "USER" }),
				label: "footer.link.userLeaderboard",
			},
			{
				name: "leaderboards",
				url: leaderboardsPage({ type: "TEAM" }),
				label: "footer.link.teamLeaderboard",
			},
			{
				name: "leaderboards",
				url: leaderboardsPage({ type: "XP-ALL" }),
				label: "footer.link.xpLeaderboard",
			},
			...(Config.showLutiNavItem
				? [{ name: "luti", url: LUTI_PAGE } as const]
				: []),
		],
	},
	{
		title: "nav.tools",
		items: [
			{ name: "analyzer", url: ANALYZER_URL },
			{
				name: "analyzer",
				url: weaponParamsPage("splattershot"),
				label: "footer.link.params",
			},
			{ name: "comp-analyzer", url: COMP_ANALYZER_URL },
			{ name: "object-damage-calculator", url: OBJECT_DAMAGE_CALCULATOR_URL },
			{ name: "plans", url: PLANNER_URL },
			{ name: "tier-list-maker", url: TIER_LIST_MAKER_URL },
			{ name: "xsearch", url: XSEARCH_PAGE },
			{ name: "scanner", url: SCANNER_PAGE },
			{ name: "settings", url: SETTINGS_PAGE },
		],
	},
	{
		title: "nav.community",
		items: [
			{ name: "builds", url: BUILDS_PAGE },
			{
				name: "associations",
				url: ASSOCIATIONS_PAGE,
				label: "footer.link.associations",
			},
			{ name: "art", url: ART_PAGE },
			{ name: "vods", url: VODS_PAGE },
			{ name: "trophies", url: TROPHIES_PAGE },
			{
				name: "plus",
				url: PLUS_SUGGESTIONS_PAGE,
				label: "footer.link.plusSuggestions",
			},
			{
				name: "plus",
				url: PLUS_VOTING_RESULTS_PAGE,
				label: "footer.link.plusVotingResults",
			},
		],
	},
] as const;

export function Footer() {
	const { t } = useTranslation(["common", "front"]);
	const isPatron = useHasRole("MINOR_SUPPORT");

	const showPrivacySettings = () => Config.fuseEnabled && !isPatron();

	const currentYear = Temporal.Now.plainDateISO(localTimeZone()).year;

	return (
		<footer class={styles.footer}>
			<div class={styles.cards}>
				<FooterCard
					icon={<Hand class={styles.cardIcon} />}
					title={t("common:pages.welcome")}
					subtitle={t("common:footer.welcome.subtitle")}
					to={WELCOME_PAGE}
				/>
				<FooterCard
					icon={<CircleHelp class={styles.cardIcon} />}
					title={t("common:pages.faq")}
					subtitle={t("common:footer.faq.subtitle")}
					to={FAQ_PAGE}
				/>
				<FooterCard
					icon={<LifeBuoy class={styles.cardIcon} />}
					title={t("common:pages.helpdesk")}
					subtitle={t("common:footer.helpdesk.subtitle")}
					to={HELPDESK_PAGE}
				/>
				<FooterCard
					icon={<BookOpen class={styles.cardIcon} />}
					title={t("common:pages.docs")}
					subtitle={t("common:footer.docs.subtitle")}
					href={DOCS_SITE_URL}
				/>
				<FooterCard
					icon={<Braces class={styles.cardIcon} />}
					title={t("common:pages.api")}
					subtitle={t("common:footer.api.subtitle")}
					to={API_PAGE}
				/>
				<FooterCard
					icon={<DiscordIcon class={styles.cardIcon} />}
					title="Discord"
					subtitle={t("common:footer.discord.subtitle")}
					href={SENDOU_INK_DISCORD_URL}
				/>
				<FooterCard
					icon={<GitHubIcon class={styles.cardIcon} />}
					title="GitHub"
					subtitle={t("common:footer.github.subtitle")}
					href={SENDOU_INK_GITHUB_URL}
				/>
				<FooterCard
					icon={<PatreonIcon class={styles.cardIcon} />}
					title="Patreon"
					subtitle={t("common:footer.patreon.subtitle")}
					to={SUPPORT_PAGE}
				/>
				<FooterCard
					icon={<HeartHandshake class={styles.cardIcon} />}
					title={t("common:pages.contributors")}
					subtitle={t("common:footer.contributors.subtitle")}
					to={CONTRIBUTIONS_PAGE}
				/>
				<FooterCard
					icon={<ScrollText class={styles.cardIcon} />}
					title="Sunken Scrolls"
					subtitle={t("common:footer.sunkenScrolls.subtitle")}
					href={SUNKEN_SCROLLS_URL}
				/>
			</div>
			<div class={styles.thanks}>
				<Image alt="" path={SENDOU_LOVE_EMOJI_PATH} width={40} height={40} />
				<h4 class={styles.thanksTitle}>{t("common:footer.thanks")}</h4>
				<p class={styles.thanksSubtitle}>
					{t("common:footer.thanks.subtitle")}
				</p>
			</div>
			<PatronMarquee />
			{isPatron() ? null : (
				<LinkButton
					to={SUPPORT_PAGE}
					size="small"
					variant="primary"
					icon={<Heart fill="currentColor" />}
					class={styles.cta}
				>
					{t("common:footer.support")}
				</LinkButton>
			)}
			<div class={styles.sitemap}>
				{SITEMAP_COLUMNS.map((column) => (
					<nav
						class={styles.sitemapColumn}
						aria-label={t(`front:${column.title}`)}
					>
						<h5 class={styles.sitemapTitle}>{t(`front:${column.title}`)}</h5>
						{column.items.map((item) => (
							<a href={item.url} class={styles.sitemapLink}>
								<Image
									path={navIconUrl(item.name)}
									alt=""
									size={18}
									containerClassName={styles.sitemapIcon}
								/>
								{"label" in item
									? t(`common:${item.label}`)
									: t(`common:pages.${item.name}`)}
							</a>
						))}
					</nav>
				))}
			</div>
			{showPrivacySettings() ? (
				<div class={styles.privacy} data-fuse-privacy-tool="true" />
			) : null}
			<div class={styles.legal}>
				<p>
					sendou.ink © Copyright of Sendou and contributors 2019-{currentYear}.
					Original content & source code is licensed under the AGPL-3.0 license.
				</p>
				<p>
					Splatoon is trademark & © of Nintendo 2014-{currentYear}. sendou.ink
					is not affiliated with Nintendo.
				</p>
				<p>
					All tournaments hosted on sendou.ink are unofficial and are not
					sponsored by or affiliated with Nintendo. Terms for participating in
					and viewing Community Tournaments using Nintendo Games can be found
					here:{" "}
					<a
						href={NINTENDO_COMMUNITY_TOURNAMENTS_GUIDELINES_URL}
						target="_blank"
						rel="noreferrer"
					>
						{NINTENDO_COMMUNITY_TOURNAMENTS_GUIDELINES_URL}
					</a>
				</p>
			</div>
			{GIT_COMMIT ? (
				<a
					class={styles.versionLink}
					href={`${SENDOU_INK_GITHUB_URL}/commits/${GIT_COMMIT}/`}
					target="_blank"
					rel="noreferrer"
				>
					{t("common:footer.version")} {GIT_COMMIT.slice(0, 10)}
				</a>
			) : null}
		</footer>
	);
}

type Patron = PatronsListResponse["patrons"][number];

function PatronMarquee() {
	let element!: HTMLDivElement;
	const hasScrolledIntoView = useHasScrolledIntoView(() => element);

	return (
		<div
			ref={element}
			class={[
				styles.marquee,
				{ [styles.marqueePlaceholder]: !hasScrolledIntoView() },
			]}
		>
			{hasScrolledIntoView() ? <PatronMarqueeRows /> : null}
		</div>
	);
}

function PatronMarqueeRows() {
	const patrons = usePatrons();

	const rows = () => {
		const list = patrons();
		if (!list || list.length === 0) return [];

		return R.chunk(list, Math.ceil(list.length / MARQUEE_ROWS_COUNT));
	};

	return (
		<For each={rows()}>
			{(row) => (
				<div class={styles.marqueeRow}>
					<PatronChips patrons={row} />
					<PatronChips patrons={row} ariaHidden />
				</div>
			)}
		</For>
	);
}

function PatronChips(props: { patrons: Array<Patron>; ariaHidden?: boolean }) {
	return (
		<ul
			class={styles.marqueeGroup}
			aria-hidden={props.ariaHidden ? "true" : "false"}
		>
			<For each={props.patrons}>
				{(patron) => (
					<li>
						<a
							href={userPage(patron)}
							class={[styles.chip, "truncate"]}
							data-custom-theme={patron.customTheme ? "true" : undefined}
							style={customThemeChipStyle(patron.customTheme)}
							tabindex={props.ariaHidden ? -1 : undefined}
						>
							{patron.username}
						</a>
					</li>
				)}
			</For>
		</ul>
	);
}

function FooterCard(props: {
	icon: JSX.Element;
	title: string;
	subtitle: string;
	href?: string;
	to?: string;
}) {
	return (
		<a
			class={styles.card}
			href={props.href ?? props.to ?? "/"}
			target={props.href ? "_blank" : undefined}
			rel={props.href ? "noreferrer" : undefined}
		>
			{props.icon}
			<span class={styles.cardHeader}>
				{props.title}
				<span>{props.subtitle}</span>
			</span>
		</a>
	);
}

function useHasScrolledIntoView(element: () => HTMLElement | undefined) {
	const [hasScrolledIntoView, setHasScrolledIntoView] = createSignal(false);

	onSettled(() => {
		const el = element();
		if (!el) return;

		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.isIntersecting)) return;

				setHasScrolledIntoView(true);
				observer.disconnect();
			},
			{ rootMargin: MARQUEE_MOUNT_MARGIN },
		);
		observer.observe(el);

		return () => observer.disconnect();
	});

	return hasScrolledIntoView;
}

// fetched once per page load; client-only
let patronsRequest: Promise<Patron[] | undefined> | null = null;

function usePatrons() {
	const [patrons, setPatrons] = createSignal<Patron[] | undefined>(undefined);

	onSettled(() => {
		let cancelled = false;
		patronsRequest ??= fetchPatrons();
		void patronsRequest.then((result) => {
			if (!cancelled) setPatrons(result);
		});

		return () => {
			cancelled = true;
		};
	});

	return patrons;
}

async function fetchPatrons() {
	try {
		const response = await fetch(PATRONS_LIST_ROUTE);
		if (response.status !== 200) {
			logger.error(`swr error patrons: status code ${response.status}`);
			patronsRequest = null;
			return undefined;
		}

		return ((await response.json()) as PatronsListResponse).patrons;
	} catch {
		patronsRequest = null;
		return undefined;
	}
}

function customThemeChipStyle(
	customTheme: Patron["customTheme"],
): JSX.CSSProperties {
	return (customTheme ?? {}) as JSX.CSSProperties;
}
