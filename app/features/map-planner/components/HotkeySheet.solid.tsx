// twin-of: HotkeySheet.tsx@bc13e9bbef8e
import { SendouDialog } from "~/components/elements/Dialog";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as Hotkeys from "../canvas/Hotkeys";
import * as PlanHotkeys from "../core/PlanHotkeys";
import styles from "./HotkeySheet.module.css";

/** Translation keys of the commands, the tools', statuses' and slots' worked out from them. */
const COMMAND_LABEL_KEYS = {
	undo: "plans:undo",
	redo: "plans:redo",
	selectAll: "plans:hotkeys.selectAll",
	escape: "plans:hotkeys.escape",
	cheatSheet: "plans:hotkeys.title",
	pan: "plans:hotkeys.pan",
	nextInk: "plans:hotkeys.nextInk",
	nextColor: "plans:hotkeys.nextColor",
	smaller: "plans:hotkeys.smaller",
	bigger: "plans:hotkeys.bigger",
	nextLineStyle: "plans:hotkeys.nextLineStyle",
	deleteDrawings: "plans:deleteSelected",
	editText: "plans:hotkeys.editText",
	bringToFront: "plans:menu.bringToFront",
	sendToBack: "plans:menu.sendToBack",
	toggleSpecial: "plans:hotkeys.special",
	toggleRadius: "plans:menu.showRadius",
	throwSub: "plans:menu.throwSub",
	toggleHidden: "plans:hotkeys.hide",
	switchKit: "plans:menu.switchKit",
	switchWeapon: "plans:menu.switchWeapon",
	editLabel: "plans:hotkeys.editLabel",
	removePlayer: "plans:removePlayer",
	stagePicker: "plans:changeMap",
	fitView: "plans:fitView",
	fullScreen: "plans:fullScreen",
	callouts: "plans:callouts.toggle",
	copyLink: "plans:link.copy",
	downloadImage: "plans:file.downloadImage",
	downloadFile: "plans:file.downloadFile",
	openFile: "plans:file.open",
	nextTab: "plans:tabs.next",
	previousTab: "plans:tabs.previous",
	addTab: "plans:tabs.add",
	renameTab: "plans:tabs.rename",
	removeTab: "plans:tabs.delete",
} as const satisfies Record<
	Exclude<PlanHotkeys.HotkeyCommand["type"], "tool" | "status" | "slot">,
	string
>;

const SCOPE_LABEL_KEYS = {
	player: "plans:hotkeys.withPlayer",
	drawings: "plans:hotkeys.withDrawings",
} as const;

/** The cheat sheet of every hotkey of the planner, by group, read from the hotkey table. */
export function HotkeySheet(props: { onClose: () => void }) {
	const { t } = useTranslation(["plans", "common"]);
	const isMac = Hotkeys.isMac();

	const labelOf = (command: PlanHotkeys.HotkeyCommand) => {
		switch (command.type) {
			case "tool":
				return t(`plans:tool.${command.tool}`);
			case "status":
				return t(`plans:status.${command.status}`);
			case "slot":
				return t("plans:hotkeys.slot");
			default:
				return t(COMMAND_LABEL_KEYS[command.type]);
		}
	};

	return (
		<SendouDialog
			heading={t("plans:hotkeys.title")}
			onClose={props.onClose}
			isDismissable
			class={styles.dialog}
		>
			<div class={styles.groups} data-testid="plan-hotkey-sheet">
				{PlanHotkeys.HOTKEY_GROUPS.map((group) => (
					<section class={styles.group}>
						<h3 class={styles.groupHeading}>
							{t(`plans:hotkeys.group.${group}`)}
						</h3>
						<div class={styles.rows}>
							{rowsOf(group).map((row, index, rows) => (
								<>
									{row.scope !== "always" &&
									rows[index - 1]?.scope !== row.scope ? (
										<p class={styles.scope}>{t(SCOPE_LABEL_KEYS[row.scope])}</p>
									) : null}
									<div class={styles.row}>
										<span>{labelOf(row.command)}</span>
										<span class={styles.keys}>
											{row.keys.map((keys, keysIndex) => (
												<>
													{keysIndex > 0 ? (
														<span class={styles.separator}>
															{row.isRange ? "–" : "/"}
														</span>
													) : null}
													<Keycaps keys={keys} isMac={isMac} />
												</>
											))}
										</span>
									</div>
								</>
							))}
						</div>
					</section>
				))}
			</div>
		</SendouDialog>
	);
}

function Keycaps(props: { keys: string; isMac: boolean }) {
	return (
		<span class={styles.keycaps}>
			{PlanHotkeys.keycaps(props.keys, { isMac: props.isMac }).map((keycap) => (
				<kbd class={styles.keycap}>{keycap}</kbd>
			))}
		</span>
	);
}

/** The group's hotkeys, the eight slot keys as one row "1–8". */
function rowsOf(group: PlanHotkeys.HotkeyGroup) {
	const hotkeys = PlanHotkeys.HOTKEYS.filter(
		(hotkey) => hotkey.group === group,
	);
	const slotKeys = hotkeys.filter((hotkey) => hotkey.command.type === "slot");

	return hotkeys.flatMap((hotkey, index) => {
		const id = `${group}-${index}`;
		if (hotkey.command.type !== "slot") {
			return [{ ...hotkey, id, isRange: false }];
		}
		if (hotkey !== slotKeys[0]) return [];

		return [
			{
				...hotkey,
				id,
				keys: [slotKeys[0].keys[0], slotKeys.at(-1)!.keys[0]],
				isRange: true,
			},
		];
	});
}
