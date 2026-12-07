import * as React from "react";
import { useTranslation } from "react-i18next";
import { SendouDialog } from "~/components/elements/Dialog";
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
export function HotkeySheet({ onClose }: { onClose: () => void }) {
	const { t } = useTranslation(["plans", "common"]);
	const [isMac] = React.useState(Hotkeys.isMac);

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
			onClose={onClose}
			isDismissable
			className={styles.dialog}
		>
			<div className={styles.groups} data-testid="plan-hotkey-sheet">
				{PlanHotkeys.HOTKEY_GROUPS.map((group) => (
					<section key={group} className={styles.group}>
						<h3 className={styles.groupHeading}>
							{t(`plans:hotkeys.group.${group}`)}
						</h3>
						<div className={styles.rows}>
							{rowsOf(group).map((row, index, rows) => (
								<React.Fragment key={row.id}>
									{row.scope !== "always" &&
									rows[index - 1]?.scope !== row.scope ? (
										<p className={styles.scope}>
											{t(SCOPE_LABEL_KEYS[row.scope])}
										</p>
									) : null}
									<div className={styles.row}>
										<span>{labelOf(row.command)}</span>
										<span className={styles.keys}>
											{row.keys.map((keys, keysIndex) => (
												<React.Fragment key={keys}>
													{keysIndex > 0 ? (
														<span className={styles.separator}>
															{row.isRange ? "–" : "/"}
														</span>
													) : null}
													<Keycaps keys={keys} isMac={isMac} />
												</React.Fragment>
											))}
										</span>
									</div>
								</React.Fragment>
							))}
						</div>
					</section>
				))}
			</div>
		</SendouDialog>
	);
}

function Keycaps({ keys, isMac }: { keys: string; isMac: boolean }) {
	return (
		<span className={styles.keycaps}>
			{PlanHotkeys.keycaps(keys, { isMac }).map((keycap) => (
				<kbd key={keycap} className={styles.keycap}>
					{keycap}
				</kbd>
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
