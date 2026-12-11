// twin-of: og-images.tsx@a67c86c97592
import type { JSX } from "@solidjs/web";
import { Divider } from "~/components/Divider";
import { Image } from "~/components/Image";
import { Main } from "~/components/Main";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { navIconUrl, OG_IMAGE_PAGES, type OgImagePage } from "~/utils/urls";
import styles from "./og-images.module.css";

// not accessible in production, previews per page OG images

type IconColor = "pink" | "cyan" | "green";

/** Accent (blobs, sticker shadow, ring) and second accent (top blob), matching the nav icon's two main ink colors. */
const PAGE_COLORS: Record<
	OgImagePage,
	{ accent: IconColor; second: IconColor }
> = {
	settings: { accent: "pink", second: "cyan" },
	sendouq: { accent: "green", second: "pink" },
	analyzer: { accent: "cyan", second: "pink" },
	"comp-analyzer": { accent: "pink", second: "green" },
	builds: { accent: "cyan", second: "pink" },
	"object-damage-calculator": { accent: "cyan", second: "pink" },
	leaderboards: { accent: "cyan", second: "green" },
	scrims: { accent: "pink", second: "green" },
	lfg: { accent: "green", second: "pink" },
	plans: { accent: "pink", second: "green" },
	trophies: { accent: "cyan", second: "pink" },
	calendar: { accent: "pink", second: "green" },
	plus: { accent: "cyan", second: "green" },
	xsearch: { accent: "cyan", second: "pink" },
	articles: { accent: "pink", second: "cyan" },
	vods: { accent: "pink", second: "green" },
	art: { accent: "pink", second: "cyan" },
	"tier-list-maker": { accent: "pink", second: "cyan" },
	links: { accent: "green", second: "pink" },
	maps: { accent: "green", second: "pink" },
	lobbies: { accent: "pink", second: "cyan" },
};

export default function OgImages() {
	const { t } = useTranslation(["common"]);

	return (
		<Main class="stack lg" bigger>
			<div class="stack sm">
				<h1>OG Images</h1>
				<div class="text-sm text-lighter">
					Rendered at the real 1200x630 size.
				</div>
			</div>
			<Divider smallText class="text-uppercase text-xs font-bold">
				Default (front page & pages without their own)
			</Divider>
			<div class={styles.grid}>
				<PreviewCard label="default.png">
					<MarqueeRowsOg />
				</PreviewCard>
			</div>
			<Divider smallText class="text-uppercase text-xs font-bold">
				Pages
			</Divider>
			<div class={styles.grid}>
				{OG_IMAGE_PAGES.map((page) => (
					<PreviewCard label={`${page}.png`}>
						<PageOg page={page} title={t(`common:pages.${page}`)} />
					</PreviewCard>
				))}
			</div>
		</Main>
	);
}

function PreviewCard(props: { label: string; children: JSX.Element }) {
	return (
		<div class="stack sm">
			<div class={styles.frame}>{props.children}</div>
			<div class="text-xs text-lighter">{props.label}</div>
		</div>
	);
}

/** Tilted rows of icons as a backdrop, wordmark punched through the middle. */
function MarqueeRowsOg() {
	const { t } = useTranslation(["common"]);

	return (
		<Canvas name="default">
			<div class={styles.rowsBlock}>
				{[0, 1, 2, 3].map((row) => (
					<div class={styles.rowsRow}>
						{OG_IMAGE_PAGES.slice(row * 5, row * 5 + 5).map((page) => (
							<Image
								path={navIconUrl(page)}
								alt=""
								width={150}
								height={150}
								loading="eager"
							/>
						))}
					</div>
				))}
			</div>
			<div class={styles.rowsScrim} />
			<div class={styles.brand}>
				<div class={styles.brandName}>
					sendou<span class={styles.brandInk}>.ink</span>
				</div>
				<div class={styles.brandTagline}>{t("common:websiteSubtitle")}</div>
			</div>
		</Canvas>
	);
}

function PageOg(props: { page: OgImagePage; title: string }) {
	const colors = () => PAGE_COLORS[props.page];

	return (
		<Canvas
			name={props.page}
			class={styles.pageCanvas}
			accent={colors().accent}
			second={colors().second}
		>
			<div class={styles.iconArea}>
				<div class={styles.ring} />
				<Image
					path={navIconUrl(props.page)}
					alt=""
					width={324}
					height={324}
					containerClassName={styles.icon}
					class={styles.fillImage}
					loading="eager"
				/>
			</div>
			<div class={styles.text}>
				<div class={styles.wordmark}>sendou.ink</div>
				<div class={styles.title} data-size={titleSize(props.title)}>
					{props.title}
				</div>
			</div>
			<div class={[styles.blob, styles.blobTop]} />
			<div class={[styles.blob, styles.blobMiddle]} />
			<div class={[styles.blob, styles.blobBottom]} />
		</Canvas>
	);
}

function Canvas(props: {
	/** File name the generator script writes this canvas to. */
	name: string;
	class?: string;
	accent?: IconColor;
	second?: IconColor;
	children: JSX.Element;
}) {
	return (
		<div
			class={[styles.canvas, props.class]}
			data-theme="dark"
			data-default-theme="true"
			data-og-name={props.name}
			data-accent={props.accent}
			data-second={props.second}
		>
			{props.children}
		</div>
	);
}

function titleSize(title: string) {
	if (title.length > 14) return "small";
	if (title.length > 9) return "medium";

	return "large";
}
