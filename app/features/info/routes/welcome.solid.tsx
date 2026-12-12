// twin-of: welcome.tsx@7f9c018e82dd

import { For, Show } from "solid-js";
import { Main } from "~/components/Main";
import { PagePill } from "~/components/PagePill";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	ANALYZER_URL,
	BUILDS_PAGE,
	CALENDAR_PAGE,
	FAQ_PAGE,
	LFG_PAGE,
	LUTI_PAGE,
	MATCH_PROFILE_PAGE,
	OBJECT_DAMAGE_CALCULATOR_URL,
	SENDOUQ_PAGE,
	scrimsPage,
	TIERS_PAGE,
	VODS_PAGE,
	WELCOME_HERO_IMAGE_PATH,
} from "~/utils/urls";
import styles from "./welcome.module.css";

const SECTION_KEYS = [
	"whatDoINeed",
	"motionControls",
	"weapons",
	"builds",
	"mapsModes",
	"findingTeam",
	"noTeam",
	"haveTeam",
	"ranks",
	"divs",
	"plusServer",
] as const;

const PAGE_PILLS: Record<
	string,
	{ to: string; labelKey: string; navItem?: string }
> = {
	builds: {
		to: BUILDS_PAGE,
		labelKey: "common:pages.builds",
		navItem: "builds",
	},
	analyzer: {
		to: ANALYZER_URL,
		labelKey: "common:pages.analyzer",
		navItem: "analyzer",
	},
	"object-damage-calculator": {
		to: OBJECT_DAMAGE_CALCULATOR_URL,
		labelKey: "common:pages.object-damage-calculator",
		navItem: "object-damage-calculator",
	},
	lfg: {
		to: LFG_PAGE,
		labelKey: "common:pages.lfg",
		navItem: "lfg",
	},
	settings: {
		to: MATCH_PROFILE_PAGE,
		labelKey: "common:pages.settings",
		navItem: "settings",
	},
	calendar: {
		to: CALENDAR_PAGE,
		labelKey: "common:pages.calendar",
		navItem: "calendar",
	},
	vods: {
		to: VODS_PAGE,
		labelKey: "common:pages.vods",
		navItem: "vods",
	},
	sendouq: {
		to: SENDOUQ_PAGE,
		labelKey: "common:pages.sendouq",
		navItem: "sendouq",
	},
	scrims: {
		to: scrimsPage(),
		labelKey: "common:pages.scrims",
		navItem: "scrims",
	},
	tiers: {
		to: TIERS_PAGE,
		labelKey: "welcome:pills.tiers",
		navItem: "sendouq",
	},
	luti: {
		to: LUTI_PAGE,
		labelKey: "common:pages.luti",
		navItem: "luti",
	},
	faq: {
		to: FAQ_PAGE,
		labelKey: "common:pages.faq",
	},
};

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Welcome",
		description: "Guide to competitive Splatoon for new players",
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: "welcome",
};

export default function WelcomePage() {
	const { t } = useTranslation(["welcome"]);

	return (
		<Main class="stack lg">
			<figure class={styles.heroFigure}>
				<div class={styles.heroContainer}>
					<img
						src={WELCOME_HERO_IMAGE_PATH}
						alt=""
						class={styles.heroImg}
						width={3200}
						height={4000}
					/>
				</div>
				<figcaption class="text-xs text-lighter">
					{t("welcome:photoCredit")}
				</figcaption>
			</figure>
			<h1 class="text-xl">{t("welcome:title")}</h1>
			{SECTION_KEYS.map((sectionKey) => (
				<section class="stack sm">
					<h2 class="text-lg">{t(`welcome:${sectionKey}.header`)}</h2>
					<For each={(t(`welcome:${sectionKey}.body`) as string).split("\n\n")}>
						{(paragraph) => <ParagraphWithPagePills text={paragraph} />}
					</For>
				</section>
			))}
		</Main>
	);
}

function ParagraphWithPagePills(props: { text: string }) {
	return (
		<p class={styles.paragraph}>
			{props.text
				.split(/>>([a-z-]+)<</)
				.map((part, i) =>
					i % 2 === 0 ? part : <WelcomePagePill slug={part} />,
				)}
		</p>
	);
}

function WelcomePagePill(props: { slug: string }) {
	const { t } = useTranslation(["welcome", "common"]);
	const pill = () => PAGE_PILLS[props.slug];

	return (
		<Show when={pill()} fallback={props.slug}>
			{(shownPill) => (
				<PagePill to={shownPill().to} navItem={shownPill().navItem}>
					{t(shownPill().labelKey as any)}
				</PagePill>
			)}
		</Show>
	);
}
