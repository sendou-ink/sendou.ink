// twin-of: EventTypeIcon.tsx@66a0033a42fa
/**
 * Shared lucide glyph per detected-event type, so the events summary line
 * and the event cards mark each type with the same icon.
 */

import { dynamic } from "@solidjs/web";
import {
	CircleHelp,
	Crosshair,
	Flag,
	Hash,
	History,
	type LucideIcon,
	Map as MapIcon,
	Play,
	RotateCcw,
	Sidebar,
	Skull,
	Tally3,
	Target,
	TrendingUp,
	Trophy,
	User,
} from "~/components/icons/lucide";
import { DEATH_EVENT_TYPE } from "../core/detectors/death/index";
import { JUDD_FLAG_EVENT_TYPE } from "../core/detectors/judd/index";
import { KILL_EVENT_TYPE } from "../core/detectors/kill/index";
import { MAP_START_EVENT_TYPE } from "../core/detectors/map-start/index";
import { MINIMAP_EVENT_TYPE } from "../core/detectors/minimap/index";
import { OBJECTIVE_EVENT_TYPE } from "../core/detectors/objective/index";
import { QUICK_SCOREBOARD_BATTLE_LOG_EVENT_TYPE } from "../core/detectors/quick-scoreboard-battle-log/index";
import { SCOREBOARD_EVENT_TYPE } from "../core/detectors/scoreboard/index";
import { SCOREBOARD_BATTLE_LOG_EVENT_TYPE } from "../core/detectors/scoreboard-battle-log/index";
import { SCOREBOARD_BATTLE_LOG_REPLAY_EVENT_TYPE } from "../core/detectors/scoreboard-battle-log-replay/index";
import { SCOREBOARD_OWN_EVENT_TYPE } from "../core/detectors/scoreboard-own/index";
import { X_RANK_POSITION_EVENT_TYPE } from "../core/detectors/x-rank/position";
import { X_SET_COUNT_EVENT_TYPE } from "../core/detectors/x-rank/set-count";
import { X_SET_RESULT_EVENT_TYPE } from "../core/detectors/x-rank/set-result";

const EVENT_TYPE_ICONS: Record<string, LucideIcon> = {
	[MAP_START_EVENT_TYPE]: Play,
	[DEATH_EVENT_TYPE]: Skull,
	[KILL_EVENT_TYPE]: Crosshair,
	[JUDD_FLAG_EVENT_TYPE]: Flag,
	[MINIMAP_EVENT_TYPE]: MapIcon,
	[OBJECTIVE_EVENT_TYPE]: Target,
	[SCOREBOARD_EVENT_TYPE]: Trophy,
	[SCOREBOARD_BATTLE_LOG_REPLAY_EVENT_TYPE]: RotateCcw,
	[SCOREBOARD_BATTLE_LOG_EVENT_TYPE]: History,
	[QUICK_SCOREBOARD_BATTLE_LOG_EVENT_TYPE]: Sidebar,
	[SCOREBOARD_OWN_EVENT_TYPE]: User,
	[X_SET_COUNT_EVENT_TYPE]: Tally3,
	[X_SET_RESULT_EVENT_TYPE]: TrendingUp,
	[X_RANK_POSITION_EVENT_TYPE]: Hash,
};

export function EventTypeIcon(props: { type: string; size?: number }) {
	const Icon = dynamic(() => EVENT_TYPE_ICONS[props.type] ?? CircleHelp);
	return <Icon size={props.size ?? 12} aria-hidden="true" />;
}
