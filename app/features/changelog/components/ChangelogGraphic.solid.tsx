// twin-of: ChangelogGraphic.tsx@d41e2cdf1df8
import { For, Show } from "solid-js";
import { Image } from "~/components/Image";
import { SiteLogoMark } from "~/components/SiteLogoMark";
import {
	GraphicContainer,
	GraphicDateSubtitle,
	GraphicHeader,
	GraphicSectionDivider,
	GraphicTitle,
} from "~/features/img-export/components/Graphic";
import { type NavIcon, navIconUrl } from "~/utils/urls";
import styles from "./ChangelogGraphic.module.css";

const GRAPHIC_WIDTH = 560;

const BOLD_PATTERN = /\*\*(.+?)\*\*/;

export interface ChangelogGraphicEntry {
	/** Nav icons shown next to the entry; omitted = sendou.ink logo */
	navItems?: NavIcon[];
	type: "feature" | "bug";
	headline: string;
	bullets?: string[];
}

export function ChangelogGraphic(props: {
	date: Date;
	entries: ChangelogGraphicEntry[];
}) {
	const longFeatures = () =>
		props.entries.filter(
			(entry) => entry.type === "feature" && (entry.bullets?.length ?? 0) > 0,
		);
	const shortFeatures = () =>
		props.entries.filter(
			(entry) => entry.type === "feature" && !entry.bullets?.length,
		);
	const fixes = () => props.entries.filter((entry) => entry.type === "bug");

	return (
		<div
			class={styles.wrapper}
			data-theme="dark"
			data-default-theme="true"
			data-changelog-canvas="true"
		>
			<GraphicContainer width={GRAPHIC_WIDTH}>
				<GraphicHeader
					leading={<SiteLogoMark class={styles.logoHeader} />}
					titleRow={
						<GraphicTitle>
							sendou<span class={styles.titleAccent}>.ink</span> update
						</GraphicTitle>
					}
					subtitle={<GraphicDateSubtitle date={props.date} />}
				/>
				<div class={styles.entries}>
					<For each={longFeatures()}>
						{(entry) => <LongFeature entry={entry} />}
					</For>
					<For each={shortFeatures()}>
						{(entry) => (
							<div class={styles.shortFeature}>
								<EntryIcons entry={entry} size={28} />
								{entry.headline}
							</div>
						)}
					</For>
					<Show when={fixes().length > 0}>
						<GraphicSectionDivider>Fixes</GraphicSectionDivider>
						<For each={fixes()}>
							{(entry) => (
								<div class={styles.fix}>
									<EntryIcons entry={entry} size={22} />
									{entry.headline}
								</div>
							)}
						</For>
					</Show>
				</div>
			</GraphicContainer>
		</div>
	);
}

function LongFeature(props: { entry: ChangelogGraphicEntry }) {
	return (
		<section class={styles.longFeature}>
			<div class={styles.longFeatureHeader}>
				<EntryIcons entry={props.entry} size={36} />
				<h2 class={styles.longFeatureHeadline}>{props.entry.headline}</h2>
			</div>
			<ul class={styles.bullets}>
				<For each={props.entry.bullets}>
					{(bullet) => (
						<li>
							<BulletText text={bullet} />
						</li>
					)}
				</For>
			</ul>
		</section>
	);
}

/** Renders the `**bold**` markdown of a bullet. */
function BulletText(props: { text: string }) {
	return (
		<>
			{props.text
				.split(BOLD_PATTERN)
				.map((part, i) => (i % 2 === 1 ? <strong>{part}</strong> : part))}
		</>
	);
}

function EntryIcons(props: { entry: ChangelogGraphicEntry; size: number }) {
	return (
		<Show
			when={props.entry.navItems}
			fallback={
				<SiteLogoMark style={{ "font-size": `${props.size / 2.25}px` }} />
			}
		>
			{(navItems) => (
				<div class={styles.entryIcons}>
					<For each={navItems()}>
						{(navItem) => (
							<Image
								path={navIconUrl(navItem)}
								alt=""
								size={props.size}
								containerClassName={styles.entryIcon}
								loading="eager"
							/>
						)}
					</For>
				</div>
			)}
		</Show>
	);
}
