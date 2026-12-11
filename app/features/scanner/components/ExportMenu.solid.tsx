// twin-of: ExportMenu.tsx@e488ea6e5c4f
/**
 * `⇩ CSV` in a session header: `Matches` (one row per game, the rows the
 * cards render) or `Raw detections` (one row per event), for this session
 * or file. A compacted session no longer has its raw detections, so that
 * option is disabled rather than exporting the few events compaction kept.
 */

import { SendouButton } from "~/components/elements/Button";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { Download, FileText, ListTree } from "~/components/icons/lucide";
import { downloadCsv } from "~/utils/download";
import { eventsToCsv } from "../core/csv/events";
import {
	type ExportClip,
	type MatchCsvSource,
	matchesToCsv,
} from "../core/csv/matches";
import type { BuiltMatch } from "../core/match-builder";
import { SESSION_COMPACT_AFTER_MS } from "../core/sessions";
import type { ScanEvent } from "./session-data";

const RAW_KEPT_DAYS = SESSION_COMPACT_AFTER_MS / (24 * 60 * 60 * 1000);

export function ExportMenu(props: {
	/** chronological */
	built: readonly BuiltMatch<ScanEvent>[];
	/** null once the session is compacted */
	events: readonly ScanEvent[] | null;
	source: MatchCsvSource;
	/** aligned with `built` */
	clipsByMatch: readonly (readonly ExportClip[])[];
	/** `scanner-matches-2026-09-16` / `sws26-finals` — the download's stem */
	fileBase: string;
}) {
	return (
		<SendouMenu
			trigger={
				<SendouButton
					variant="minimal"
					size="small"
					icon={<Download />}
					isDisabled={props.built.length === 0 && !props.events?.length}
				>
					CSV
				</SendouButton>
			}
			placement="bottom end"
		>
			<SendouMenuItem
				icon={<FileText />}
				onAction={() =>
					downloadCsv(
						`${props.fileBase}-matches.csv`,
						matchesToCsv(props.built, props.source, props.clipsByMatch),
					)
				}
			>
				Matches
			</SendouMenuItem>
			<SendouMenuItem
				icon={<ListTree />}
				isDisabled={props.events === null}
				onAction={() => {
					const events = props.events;
					if (!events) return;
					downloadCsv(
						`${props.fileBase}-events.csv`,
						eventsToCsv(
							events.toSorted((a, b) => a.t - b.t),
							props.source.originT,
						),
					);
				}}
			>
				{props.events === null
					? `Raw detections (removed ${RAW_KEPT_DAYS} days after the session)`
					: "Raw detections"}
			</SendouMenuItem>
		</SendouMenu>
	);
}
