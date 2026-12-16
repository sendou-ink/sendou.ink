/**
 * The Lucide icons (https://lucide.dev) the app uses, as Solid components rendering Lucide's own SVG.
 * To add one, copy the icon's SVG child elements from lucide.dev into a `createIcon` entry, in alphabetical order.
 */
import { createIcon } from "./Icon";

export type { LucideIcon } from "./Icon";

export const Armchair = createIcon({
	name: "armchair",
	node: [
		["path", { d: "M19 9V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v3" }],
		[
			"path",
			{
				d: "M3 16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z",
			},
		],
		["path", { d: "M5 18v2" }],
		["path", { d: "M19 18v2" }],
	],
});
export const ArrowDown = createIcon({
	name: "arrow-down",
	node: [
		["path", { d: "M12 5v14" }],
		["path", { d: "m19 12-7 7-7-7" }],
	],
});
export const ArrowDownNarrowWide = createIcon({
	name: "arrow-down-narrow-wide",
	node: [
		["path", { d: "m3 16 4 4 4-4" }],
		["path", { d: "M7 20V4" }],
		["path", { d: "M11 4h4" }],
		["path", { d: "M11 8h7" }],
		["path", { d: "M11 12h10" }],
	],
});
export const ArrowDownToLine = createIcon({
	name: "arrow-down-to-line",
	node: [
		["path", { d: "M12 17V3" }],
		["path", { d: "m6 11 6 6 6-6" }],
		["path", { d: "M19 21H5" }],
	],
});
export const ArrowLeft = createIcon({
	name: "arrow-left",
	node: [
		["path", { d: "m12 19-7-7 7-7" }],
		["path", { d: "M19 12H5" }],
	],
});
export const ArrowLeftRight = createIcon({
	name: "arrow-left-right",
	node: [
		["path", { d: "M8 3 4 7l4 4" }],
		["path", { d: "M4 7h16" }],
		["path", { d: "m16 21 4-4-4-4" }],
		["path", { d: "M20 17H4" }],
	],
});
export const ArrowRight = createIcon({
	name: "arrow-right",
	node: [
		["path", { d: "M5 12h14" }],
		["path", { d: "m12 5 7 7-7 7" }],
	],
});
export const ArrowRightLeft = createIcon({
	name: "arrow-right-left",
	node: [
		["path", { d: "m16 3 4 4-4 4" }],
		["path", { d: "M20 7H4" }],
		["path", { d: "m8 21-4-4 4-4" }],
		["path", { d: "M4 17h16" }],
	],
});
export const ArrowUp = createIcon({
	name: "arrow-up",
	node: [
		["path", { d: "m5 12 7-7 7 7" }],
		["path", { d: "M12 19V5" }],
	],
});
export const ArrowUpFromLine = createIcon({
	name: "arrow-up-from-line",
	node: [
		["path", { d: "m18 9-6-6-6 6" }],
		["path", { d: "M12 3v14" }],
		["path", { d: "M5 21h14" }],
	],
});
export const ArrowUpRight = createIcon({
	name: "arrow-up-right",
	node: [
		["path", { d: "M7 7h10v10" }],
		["path", { d: "M7 17 17 7" }],
	],
});
export const BadgeCheck = createIcon({
	name: "badge-check",
	aliases: ["verified"],
	node: [
		[
			"path",
			{
				d: "M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z",
			},
		],
		["path", { d: "m16 9-5.5 5.5L8 12" }],
	],
});
export const Ban = createIcon({
	name: "ban",
	node: [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["path", { d: "M4.929 4.929 19.07 19.071" }],
	],
});
export const BarChart3 = createIcon({
	name: "chart-column",
	aliases: ["bar-chart-3"],
	node: [
		["path", { d: "M3 3v16a2 2 0 0 0 2 2h16" }],
		["path", { d: "M18 17V9" }],
		["path", { d: "M13 17V5" }],
		["path", { d: "M8 17v-3" }],
	],
});
export const Bell = createIcon({
	name: "bell",
	node: [
		["path", { d: "M10.268 21a2 2 0 0 0 3.464 0" }],
		[
			"path",
			{
				d: "M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326",
			},
		],
	],
});
export const Bookmark = createIcon({
	name: "bookmark",
	node: [
		[
			"path",
			{
				d: "M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z",
			},
		],
	],
});
export const BookmarkCheck = createIcon({
	name: "bookmark-check",
	node: [
		[
			"path",
			{
				d: "M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z",
			},
		],
		["path", { d: "m9 10 2 2 4-4" }],
	],
});
export const BookOpen = createIcon({
	name: "book-open",
	node: [
		["path", { d: "M12 5v16" }],
		[
			"path",
			{
				d: "M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z",
			},
		],
	],
});
export const Braces = createIcon({
	name: "braces",
	aliases: ["curly-braces"],
	node: [
		[
			"path",
			{
				d: "M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1",
			},
		],
		[
			"path",
			{
				d: "M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1",
			},
		],
	],
});
export const BringToFront = createIcon({
	name: "bring-to-front",
	node: [
		["rect", { x: "8", y: "8", width: "8", height: "8", rx: "2" }],
		["path", { d: "M4 10a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2" }],
		["path", { d: "M14 20a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2" }],
	],
});
export const Brush = createIcon({
	name: "brush",
	node: [
		["path", { d: "m11 10 3 3" }],
		[
			"path",
			{
				d: "M6.5 21A3.5 3.5 0 1 0 3 17.5a2.62 2.62 0 0 1-.708 1.792A1 1 0 0 0 3 21z",
			},
		],
		[
			"path",
			{ d: "M9.969 17.031 21.378 5.624a1 1 0 0 0-3.002-3.002L6.967 14.031" },
		],
	],
});
export const BrushCleaning = createIcon({
	name: "brush-cleaning",
	node: [
		["path", { d: "m16 22-1-4" }],
		[
			"path",
			{
				d: "M19 14a1 1 0 0 0 1-1v-1a2 2 0 0 0-2-2h-3a1 1 0 0 1-1-1V4a2 2 0 0 0-4 0v5a1 1 0 0 1-1 1H6a2 2 0 0 0-2 2v1a1 1 0 0 0 1 1",
			},
		],
		[
			"path",
			{ d: "M19 14H5l-1.973 6.767A1 1 0 0 0 4 22h16a1 1 0 0 0 .973-1.233z" },
		],
		["path", { d: "m8 22 1-4" }],
	],
});
export const Bug = createIcon({
	name: "bug",
	node: [
		["path", { d: "M12 20v-9" }],
		["path", { d: "M14 7a4 4 0 0 1 4 4v3a6 6 0 0 1-12 0v-3a4 4 0 0 1 4-4z" }],
		["path", { d: "M14.12 3.88 16 2" }],
		["path", { d: "M21 21a4 4 0 0 0-3.81-4" }],
		["path", { d: "M21 5a4 4 0 0 1-3.55 3.97" }],
		["path", { d: "M22 13h-4" }],
		["path", { d: "M3 21a4 4 0 0 1 3.81-4" }],
		["path", { d: "M3 5a4 4 0 0 0 3.55 3.97" }],
		["path", { d: "M6 13H2" }],
		["path", { d: "m8 2 1.88 1.88" }],
		["path", { d: "M9 7.13V6a3 3 0 1 1 6 0v1.13" }],
	],
});
export const Cable = createIcon({
	name: "cable",
	node: [
		[
			"path",
			{
				d: "M17 19a1 1 0 0 1-1-1v-2a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a1 1 0 0 1-1 1z",
			},
		],
		["path", { d: "M17 21v-2" }],
		["path", { d: "M19 14V6.5a1 1 0 0 0-7 0v11a1 1 0 0 1-7 0V10" }],
		["path", { d: "M21 21v-2" }],
		["path", { d: "M3 5V3" }],
		[
			"path",
			{
				d: "M4 10a2 2 0 0 1-2-2V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2a2 2 0 0 1-2 2z",
			},
		],
		["path", { d: "M7 5V3" }],
	],
});
export const Calculator = createIcon({
	name: "calculator",
	node: [
		["rect", { width: "16", height: "20", x: "4", y: "2", rx: "2" }],
		["line", { x1: "8", x2: "16", y1: "6", y2: "6" }],
		["line", { x1: "16", x2: "16", y1: "14", y2: "18" }],
		["path", { d: "M16 10h.01" }],
		["path", { d: "M12 10h.01" }],
		["path", { d: "M8 10h.01" }],
		["path", { d: "M12 14h.01" }],
		["path", { d: "M8 14h.01" }],
		["path", { d: "M12 18h.01" }],
		["path", { d: "M8 18h.01" }],
	],
});
export const Calendar = createIcon({
	name: "calendar",
	node: [
		["path", { d: "M8 2v3" }],
		["path", { d: "M16 2v3" }],
		["rect", { x: "3", y: "3", width: "18", height: "18", rx: "2" }],
		["path", { d: "M3 9h18" }],
	],
});
export const CalendarClock = createIcon({
	name: "calendar-clock",
	node: [
		["path", { d: "M16 2v3" }],
		["path", { d: "M17 15.5v1.7l1 .625" }],
		[
			"path",
			{ d: "M21 8.936V5a2 2 0 00-2-2H5a2 2 0 00-2 2v14a2 2 0 002 2h3.935" },
		],
		["path", { d: "M3 9h9.873" }],
		["path", { d: "M8 2v3" }],
		["circle", { cx: "17", cy: "17", r: "5" }],
	],
});
export const CalendarDays = createIcon({
	name: "calendar-days",
	node: [
		["path", { d: "M8 2v3" }],
		["path", { d: "M16 2v3" }],
		["rect", { x: "3", y: "3", width: "18", height: "18", rx: "2" }],
		["path", { d: "M3 9h18" }],
		["path", { d: "M8 13h.01" }],
		["path", { d: "M12 13h.01" }],
		["path", { d: "M16 13h.01" }],
		["path", { d: "M8 17h.01" }],
		["path", { d: "M12 17h.01" }],
		["path", { d: "M16 17h.01" }],
	],
});
export const CalendarPlus = createIcon({
	name: "calendar-plus",
	node: [
		["path", { d: "M16 18h6" }],
		["path", { d: "M16 2v3" }],
		["path", { d: "M19 15v6" }],
		[
			"path",
			{ d: "M21 11.5V5a2 2 0 00-2-2H5a2 2 0 00-2 2v14a2 2 0 002 2h8.3" },
		],
		["path", { d: "M3 9h18" }],
		["path", { d: "M8 2v3" }],
	],
});
export const CalendarX = createIcon({
	name: "calendar-x",
	node: [
		["path", { d: "M8 2v3" }],
		["path", { d: "M16 2v3" }],
		["rect", { x: "3", y: "3", width: "18", height: "18", rx: "2" }],
		["path", { d: "M3 9h18" }],
		["path", { d: "m14 13-4 4" }],
		["path", { d: "m10 13 4 4" }],
	],
});
export const Camera = createIcon({
	name: "camera",
	node: [
		[
			"path",
			{
				d: "M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z",
			},
		],
		["circle", { cx: "12", cy: "13", r: "3" }],
	],
});
export const ChartColumn = createIcon({
	name: "chart-column",
	aliases: ["bar-chart-3"],
	node: [
		["path", { d: "M3 3v16a2 2 0 0 0 2 2h16" }],
		["path", { d: "M18 17V9" }],
		["path", { d: "M13 17V5" }],
		["path", { d: "M8 17v-3" }],
	],
});
export const ChartColumnBig = createIcon({
	name: "chart-column-big",
	aliases: ["bar-chart-big"],
	node: [
		["path", { d: "M3 3v16a2 2 0 0 0 2 2h16" }],
		["rect", { x: "15", y: "5", width: "4", height: "12", rx: "1" }],
		["rect", { x: "7", y: "8", width: "4", height: "9", rx: "1" }],
	],
});
export const ChartLine = createIcon({
	name: "chart-line",
	aliases: ["line-chart"],
	node: [
		["path", { d: "M3 3v16a2 2 0 0 0 2 2h16" }],
		["path", { d: "m19 9-5 5-4-4-3 3" }],
	],
});
export const ChartNoAxesColumn = createIcon({
	name: "chart-no-axes-column",
	aliases: ["bar-chart-2"],
	node: [
		["path", { d: "M5 21v-6" }],
		["path", { d: "M12 21V3" }],
		["path", { d: "M19 21V9" }],
	],
});
export const ChartSpline = createIcon({
	name: "chart-spline",
	node: [
		["path", { d: "M3 3v16a2 2 0 0 0 2 2h16" }],
		["path", { d: "M7 16c.5-2 1.5-7 4-7 2 0 2 3 4 3 2.5 0 4.5-5 5-7" }],
	],
});
export const Check = createIcon({
	name: "check",
	node: [["path", { d: "M20 6 9 17l-5-5" }]],
});
export const ChevronDown = createIcon({
	name: "chevron-down",
	node: [["path", { d: "m6 9 6 6 6-6" }]],
});
export const ChevronLeft = createIcon({
	name: "chevron-left",
	node: [["path", { d: "m15 18-6-6 6-6" }]],
});
export const ChevronRight = createIcon({
	name: "chevron-right",
	node: [["path", { d: "m9 18 6-6-6-6" }]],
});
export const ChevronsDownUp = createIcon({
	name: "chevrons-down-up",
	node: [
		["path", { d: "m7 20 5-5 5 5" }],
		["path", { d: "m7 4 5 5 5-5" }],
	],
});
export const ChevronsLeft = createIcon({
	name: "chevrons-left",
	node: [
		["path", { d: "m11 17-5-5 5-5" }],
		["path", { d: "m18 17-5-5 5-5" }],
	],
});
export const ChevronsRight = createIcon({
	name: "chevrons-right",
	node: [
		["path", { d: "m6 17 5-5-5-5" }],
		["path", { d: "m13 17 5-5-5-5" }],
	],
});
export const ChevronsUp = createIcon({
	name: "chevrons-up",
	node: [
		["path", { d: "m17 11-5-5-5 5" }],
		["path", { d: "m17 18-5-5-5 5" }],
	],
});
export const ChevronsUpDown = createIcon({
	name: "chevrons-up-down",
	node: [
		["path", { d: "m7 15 5 5 5-5" }],
		["path", { d: "m7 9 5-5 5 5" }],
	],
});
export const ChevronUp = createIcon({
	name: "chevron-up",
	node: [["path", { d: "m18 15-6-6-6 6" }]],
});
export const Circle = createIcon({
	name: "circle",
	node: [["circle", { cx: "12", cy: "12", r: "10" }]],
});
export const CircleAlert = createIcon({
	name: "circle-exclamation-point",
	aliases: ["alert-circle", "circle-alert"],
	node: [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["line", { x1: "12", x2: "12", y1: "8", y2: "12" }],
		["line", { x1: "12", x2: "12.01", y1: "16", y2: "16" }],
	],
});
export const CircleCheck = createIcon({
	name: "circle-check",
	aliases: ["check-circle-2"],
	node: [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["path", { d: "m16 9-5.5 5.5L8 12" }],
	],
});
export const CircleDashed = createIcon({
	name: "circle-dashed",
	node: [
		["path", { d: "M10.1 2.182a10 10 0 0 1 3.8 0" }],
		["path", { d: "M13.9 21.818a10 10 0 0 1-3.8 0" }],
		["path", { d: "M17.609 3.721a10 10 0 0 1 2.69 2.7" }],
		["path", { d: "M2.182 13.9a10 10 0 0 1 0-3.8" }],
		["path", { d: "M20.279 17.609a10 10 0 0 1-2.7 2.69" }],
		["path", { d: "M21.818 10.1a10 10 0 0 1 0 3.8" }],
		["path", { d: "M3.721 6.391a10 10 0 0 1 2.7-2.69" }],
		["path", { d: "M6.391 20.279a10 10 0 0 1-2.69-2.7" }],
	],
});
export const CircleHelp = createIcon({
	name: "circle-question-mark",
	aliases: ["help-circle", "circle-help"],
	node: [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["path", { d: "M9 9.5a3 2.5 0 016 0c0 2-2 2-3 3.5" }],
		["path", { d: "M12 17h.01" }],
	],
});
export const CircleOff = createIcon({
	name: "circle-off",
	node: [
		["path", { d: "m2 2 20 20" }],
		["path", { d: "M8.35 2.69A10 10 0 0 1 21.3 15.65" }],
		["path", { d: "M19.08 19.08A10 10 0 1 1 4.92 4.92" }],
	],
});
export const CirclePlay = createIcon({
	name: "circle-play",
	aliases: ["play-circle"],
	node: [
		[
			"path",
			{
				d: "M9 9.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997A1 1 0 0 1 9 14.996z",
			},
		],
		["circle", { cx: "12", cy: "12", r: "10" }],
	],
});
export const CircleSlash = createIcon({
	name: "circle-slash",
	node: [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["line", { x1: "9", x2: "15", y1: "15", y2: "9" }],
	],
});
export const CircleStop = createIcon({
	name: "circle-stop",
	aliases: ["stop-circle"],
	node: [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["rect", { x: "9", y: "9", width: "6", height: "6", rx: "1" }],
	],
});
export const CircleX = createIcon({
	name: "circle-x",
	aliases: ["x-circle"],
	node: [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["path", { d: "m15 9-6 6" }],
		["path", { d: "m9 9 6 6" }],
	],
});
export const Clapperboard = createIcon({
	name: "clapperboard",
	node: [
		["path", { d: "m12.296 3.464 3.02 3.956" }],
		[
			"path",
			{
				d: "M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3z",
			},
		],
		["path", { d: "M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" }],
		["path", { d: "m6.18 5.276 3.1 3.899" }],
	],
});
export const Clipboard = createIcon({
	name: "clipboard",
	node: [
		["rect", { width: "8", height: "4", x: "8", y: "2", rx: "1", ry: "1" }],
		[
			"path",
			{
				d: "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2",
			},
		],
	],
});
export const ClipboardCheck = createIcon({
	name: "clipboard-check",
	node: [
		["rect", { width: "8", height: "4", x: "8", y: "2", rx: "1", ry: "1" }],
		[
			"path",
			{
				d: "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2",
			},
		],
		["path", { d: "m9 14 2 2 4-4" }],
	],
});
export const ClipboardCopy = createIcon({
	name: "clipboard-copy",
	node: [
		["path", { d: "m15 11-3 3 3 3" }],
		["path", { d: "M16 4h2a2 2 0 012 2v4" }],
		["path", { d: "M20 14h-8" }],
		["path", { d: "M8 4H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2v-2" }],
		["rect", { x: "8", y: "2", width: "8", height: "4", rx: "1" }],
	],
});
export const ClipboardList = createIcon({
	name: "clipboard-list",
	node: [
		["rect", { width: "8", height: "4", x: "8", y: "2", rx: "1", ry: "1" }],
		[
			"path",
			{
				d: "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2",
			},
		],
		["path", { d: "M12 11h4" }],
		["path", { d: "M12 16h4" }],
		["path", { d: "M8 11h.01" }],
		["path", { d: "M8 16h.01" }],
	],
});
export const Clock = createIcon({
	name: "clock",
	node: [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["path", { d: "M12 6v6l4 2" }],
	],
});
export const CloudOff = createIcon({
	name: "cloud-off",
	node: [
		[
			"path",
			{ d: "M10.94 5.274A7 7 0 0 1 15.71 10h1.79a4.5 4.5 0 0 1 4.222 6.057" },
		],
		[
			"path",
			{ d: "M18.796 18.81A4.5 4.5 0 0 1 17.5 19H9A7 7 0 0 1 5.79 5.78" },
		],
		["path", { d: "m2 2 20 20" }],
	],
});
export const CloudUpload = createIcon({
	name: "cloud-upload",
	aliases: ["upload-cloud"],
	node: [
		["path", { d: "M12 13v8" }],
		["path", { d: "M5 16.75A7 7 0 1115.71 9h1.79a4.5 4.5 0 011.5 8.742" }],
		["path", { d: "m9 16 3-3 3 3" }],
	],
});
export const Coffee = createIcon({
	name: "coffee",
	node: [
		["path", { d: "M10 2v2" }],
		["path", { d: "M14 2v2" }],
		[
			"path",
			{
				d: "M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1",
			},
		],
		["path", { d: "M6 2v2" }],
	],
});
export const Columns3 = createIcon({
	name: "columns-3",
	aliases: ["panels-left-right"],
	node: [
		["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }],
		["path", { d: "M9 3v18" }],
		["path", { d: "M15 3v18" }],
	],
});
export const Copy = createIcon({
	name: "copy",
	node: [
		["rect", { width: "14", height: "14", x: "8", y: "8", rx: "2", ry: "2" }],
		["path", { d: "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" }],
	],
});
export const Crosshair = createIcon({
	name: "crosshair",
	node: [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["line", { x1: "22", x2: "18", y1: "12", y2: "12" }],
		["line", { x1: "6", x2: "2", y1: "12", y2: "12" }],
		["line", { x1: "12", x2: "12", y1: "6", y2: "2" }],
		["line", { x1: "12", x2: "12", y1: "22", y2: "18" }],
	],
});
export const Crown = createIcon({
	name: "crown",
	node: [
		[
			"path",
			{
				d: "M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z",
			},
		],
		["path", { d: "M5 21h14" }],
	],
});
export const Database = createIcon({
	name: "database",
	node: [
		["ellipse", { cx: "12", cy: "5", rx: "9", ry: "3" }],
		["path", { d: "M3 5V19A9 3 0 0 0 21 19V5" }],
		["path", { d: "M3 12A9 3 0 0 0 21 12" }],
	],
});
export const DoorClosed = createIcon({
	name: "door-closed",
	node: [
		["path", { d: "M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16" }],
		["path", { d: "M2 21h20" }],
		["path", { d: "M9 12h.01" }],
	],
});
export const DoorOpen = createIcon({
	name: "door-open",
	node: [
		["path", { d: "M10 21H2" }],
		["path", { d: "M10 3H7a2 2 0 00-2 2v16" }],
		["path", { d: "M14 12h.01" }],
		[
			"path",
			{
				d: "M19 21V5a2 2 0 00-1.675-1.974l-6.163-1.013A1 1 0 0010 3v18a1 1 0 001.124.992z",
			},
		],
		["path", { d: "M22 21h-3" }],
	],
});
export const Dot = createIcon({
	name: "dot",
	node: [["circle", { cx: "12", cy: "12", r: "1" }]],
});
export const Download = createIcon({
	name: "download",
	node: [
		["path", { d: "M12 15V3" }],
		["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }],
		["path", { d: "m7 10 5 5 5-5" }],
	],
});
export const Edit = createIcon({
	name: "square-pen",
	aliases: ["pen-box", "edit", "pen-square"],
	node: [
		[
			"path",
			{ d: "M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" },
		],
		[
			"path",
			{
				d: "M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z",
			},
		],
	],
});
export const Ellipsis = createIcon({
	name: "ellipsis",
	aliases: ["more-horizontal"],
	node: [
		["circle", { cx: "12", cy: "12", r: "1" }],
		["circle", { cx: "19", cy: "12", r: "1" }],
		["circle", { cx: "5", cy: "12", r: "1" }],
	],
});
export const EllipsisVertical = createIcon({
	name: "ellipsis-vertical",
	aliases: ["more-vertical"],
	node: [
		["circle", { cx: "12", cy: "12", r: "1" }],
		["circle", { cx: "12", cy: "5", r: "1" }],
		["circle", { cx: "12", cy: "19", r: "1" }],
	],
});
export const Eraser = createIcon({
	name: "eraser",
	node: [
		[
			"path",
			{
				d: "M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21",
			},
		],
		["path", { d: "m5.082 11.09 8.828 8.828" }],
	],
});
export const ExclamationMark = createIcon({
	name: "exclamation-mark",
	node: [
		["path", { d: "M12 15V4" }],
		["path", { d: "M12 20h.01" }],
	],
});
export const ExternalLink = createIcon({
	name: "external-link",
	node: [
		["path", { d: "M15 3h6v6" }],
		["path", { d: "M10 14 21 3" }],
		["path", { d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" }],
	],
});
export const Eye = createIcon({
	name: "eye",
	node: [
		[
			"path",
			{
				d: "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0",
			},
		],
		["circle", { cx: "12", cy: "12", r: "3" }],
	],
});
export const EyeOff = createIcon({
	name: "eye-off",
	node: [
		[
			"path",
			{
				d: "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49",
			},
		],
		["path", { d: "M14.084 14.158a3 3 0 0 1-4.242-4.242" }],
		[
			"path",
			{
				d: "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",
			},
		],
		["path", { d: "m2 2 20 20" }],
	],
});
export const FileDown = createIcon({
	name: "file-down",
	node: [
		[
			"path",
			{
				d: "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z",
			},
		],
		["path", { d: "M14 2v5a1 1 0 0 0 1 1h5" }],
		["path", { d: "M12 18v-6" }],
		["path", { d: "m9 15 3 3 3-3" }],
	],
});
export const FileSearch = createIcon({
	name: "file-search",
	node: [
		[
			"path",
			{
				d: "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z",
			},
		],
		["path", { d: "M14 2v5a1 1 0 0 0 1 1h5" }],
		["circle", { cx: "11.5", cy: "14.5", r: "2.5" }],
		["path", { d: "M13.3 16.3 15 18" }],
	],
});
export const FileText = createIcon({
	name: "file-text",
	node: [
		[
			"path",
			{
				d: "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z",
			},
		],
		["path", { d: "M14 2v5a1 1 0 0 0 1 1h5" }],
		["path", { d: "M10 9H8" }],
		["path", { d: "M16 13H8" }],
		["path", { d: "M16 17H8" }],
	],
});
export const Film = createIcon({
	name: "film",
	node: [
		["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }],
		["path", { d: "M7 3v18" }],
		["path", { d: "M3 7.5h4" }],
		["path", { d: "M3 12h18" }],
		["path", { d: "M3 16.5h4" }],
		["path", { d: "M17 3v18" }],
		["path", { d: "M17 7.5h4" }],
		["path", { d: "M17 16.5h4" }],
	],
});
export const Flag = createIcon({
	name: "flag",
	node: [
		[
			"path",
			{
				d: "M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528",
			},
		],
	],
});
export const Flame = createIcon({
	name: "flame",
	node: [
		[
			"path",
			{
				d: "M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4",
			},
		],
	],
});
export const FlaskConical = createIcon({
	name: "flask-conical",
	node: [
		[
			"path",
			{
				d: "M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2",
			},
		],
		["path", { d: "M6.453 15h11.094" }],
		["path", { d: "M8.5 2h7" }],
	],
});
export const FlipHorizontal2 = createIcon({
	name: "carets-to-axis-dashed-horizontal",
	aliases: ["flip-horizontal-2", "triangles-centerline-dashed-horizontal"],
	node: [
		["path", { d: "M10 12H8" }],
		["path", { d: "M16 12h-2" }],
		["path", { d: "M22 12h-2" }],
		["path", { d: "M4 12H2" }],
		[
			"path",
			{
				d: "M7.298 20.288A1 1 0 0 0 8 22h8a1 1 0 0 0 .703-1.712l-3.991-3.99a1 1 0 0 0-1.424-.001z",
			},
		],
		[
			"path",
			{
				d: "M7.298 3.712A1 1 0 0 1 8 2h8a1 1 0 0 1 .703 1.712l-3.991 3.99a1 1 0 0 1-1.424.001z",
			},
		],
	],
});
export const FolderOpen = createIcon({
	name: "folder-open",
	node: [
		[
			"path",
			{
				d: "m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2",
			},
		],
	],
});
export const FoldHorizontal = createIcon({
	name: "arrows-to-axis-dashed-vertical",
	aliases: ["fold-horizontal"],
	node: [
		["path", { d: "M12 10V8" }],
		["path", { d: "M12 16v-2" }],
		["path", { d: "M12 22v-2" }],
		["path", { d: "M12 4V2" }],
		["path", { d: "M16 12h6" }],
		["path", { d: "m19 15-3-3 3-3" }],
		["path", { d: "M2 12h6" }],
		["path", { d: "m5 15 3-3-3-3" }],
	],
});
export const Fullscreen = createIcon({
	name: "fullscreen",
	node: [
		["path", { d: "M3 7V5a2 2 0 0 1 2-2h2" }],
		["path", { d: "M17 3h2a2 2 0 0 1 2 2v2" }],
		["path", { d: "M21 17v2a2 2 0 0 1-2 2h-2" }],
		["path", { d: "M7 21H5a2 2 0 0 1-2-2v-2" }],
		["rect", { width: "10", height: "8", x: "7", y: "8", rx: "1" }],
	],
});
export const Funnel = createIcon({
	name: "funnel",
	aliases: ["filter"],
	node: [
		[
			"path",
			{
				d: "M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z",
			},
		],
	],
});
export const Gamepad2 = createIcon({
	name: "gamepad-2",
	node: [
		["line", { x1: "6", x2: "10", y1: "11", y2: "11" }],
		["line", { x1: "8", x2: "8", y1: "9", y2: "13" }],
		["line", { x1: "15", x2: "15.01", y1: "12", y2: "12" }],
		["line", { x1: "18", x2: "18.01", y1: "10", y2: "10" }],
		[
			"path",
			{
				d: "M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z",
			},
		],
	],
});
export const Gauge = createIcon({
	name: "gauge",
	node: [
		["path", { d: "m12 14 4-4" }],
		["path", { d: "M3.34 19a10 10 0 1 1 17.32 0" }],
	],
});
export const Gavel = createIcon({
	name: "gavel",
	node: [
		["path", { d: "m14 13-8.381 8.38a1 1 0 0 1-3.001-3l8.384-8.381" }],
		["path", { d: "m16 16 6-6" }],
		["path", { d: "m21.5 10.5-8-8" }],
		["path", { d: "m8 8 6-6" }],
		["path", { d: "m8.5 7.5 8 8" }],
	],
});
export const GitMerge = createIcon({
	name: "git-merge",
	node: [
		["circle", { cx: "18", cy: "18", r: "3" }],
		["circle", { cx: "6", cy: "6", r: "3" }],
		["path", { d: "M6 21V9a9 9 0 0 0 9 9" }],
	],
});
export const Globe = createIcon({
	name: "globe",
	node: [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["path", { d: "M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" }],
		["path", { d: "M2 12h20" }],
	],
});
export const GraduationCap = createIcon({
	name: "graduation-cap",
	node: [
		[
			"path",
			{
				d: "M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z",
			},
		],
		["path", { d: "M22 10v6" }],
		["path", { d: "M6 12.5V16a6 3 0 0 0 12 0v-3.5" }],
	],
});
export const GripVertical = createIcon({
	name: "grip-vertical",
	node: [
		["circle", { cx: "9", cy: "12", r: "1" }],
		["circle", { cx: "9", cy: "5", r: "1" }],
		["circle", { cx: "9", cy: "19", r: "1" }],
		["circle", { cx: "15", cy: "12", r: "1" }],
		["circle", { cx: "15", cy: "5", r: "1" }],
		["circle", { cx: "15", cy: "19", r: "1" }],
	],
});
export const Hand = createIcon({
	name: "hand",
	node: [
		["path", { d: "M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2" }],
		["path", { d: "M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2" }],
		["path", { d: "M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8" }],
		[
			"path",
			{
				d: "M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15",
			},
		],
	],
});
export const Handshake = createIcon({
	name: "handshake",
	node: [
		["path", { d: "m11 17 2 2a1 1 0 1 0 3-3" }],
		[
			"path",
			{
				d: "m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4",
			},
		],
		["path", { d: "m21 3 1 11h-2" }],
		["path", { d: "M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3" }],
		["path", { d: "M3 4h8" }],
	],
});
export const HardDriveDownload = createIcon({
	name: "hard-drive-download",
	node: [
		["path", { d: "M10 18h.01" }],
		["path", { d: "M12 2v8" }],
		["path", { d: "m15 7-3 3-3-3" }],
		["path", { d: "M6 18h.01" }],
		["rect", { x: "2", y: "14", width: "20", height: "8", rx: "2" }],
	],
});
export const Hash = createIcon({
	name: "hash",
	node: [
		["line", { x1: "4", x2: "20", y1: "9", y2: "9" }],
		["line", { x1: "4", x2: "20", y1: "15", y2: "15" }],
		["line", { x1: "10", x2: "8", y1: "3", y2: "21" }],
		["line", { x1: "16", x2: "14", y1: "3", y2: "21" }],
	],
});
export const HatGlasses = createIcon({
	name: "hat-glasses",
	node: [
		["path", { d: "M14 18a2 2 0 0 0-4 0" }],
		[
			"path",
			{
				d: "m19 11-2.11-6.657a2 2 0 0 0-2.752-1.148l-1.276.61A2 2 0 0 1 12 4H8.5a2 2 0 0 0-1.925 1.456L5 11",
			},
		],
		["path", { d: "M2 11h20" }],
		["circle", { cx: "17", cy: "18", r: "3" }],
		["circle", { cx: "7", cy: "18", r: "3" }],
	],
});
export const HeadphoneOff = createIcon({
	name: "headphone-off",
	node: [
		["path", { d: "M21 14h-1.343" }],
		["path", { d: "M9.128 3.47A9 9 0 0 1 21 12v3.343" }],
		["path", { d: "m2 2 20 20" }],
		["path", { d: "M20.414 20.414A2 2 0 0 1 19 21h-1a2 2 0 0 1-2-2v-3" }],
		[
			"path",
			{
				d: "M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 2.636-6.364",
			},
		],
	],
});
export const Headphones = createIcon({
	name: "headphones",
	node: [
		[
			"path",
			{
				d: "M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3",
			},
		],
	],
});
export const Heart = createIcon({
	name: "heart",
	node: [
		[
			"path",
			{
				d: "M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5",
			},
		],
	],
});
export const HeartHandshake = createIcon({
	name: "heart-handshake",
	node: [
		[
			"path",
			{
				d: "M19.414 14.414C21 12.828 22 11.5 22 9.5a5.5 5.5 0 0 0-9.591-3.676.6.6 0 0 1-.818.001A5.5 5.5 0 0 0 2 9.5c0 2.3 1.5 4 3 5.5l5.535 5.362a2 2 0 0 0 2.879.052 2.12 2.12 0 0 0-.004-3 2.124 2.124 0 1 0 3-3 2.124 2.124 0 0 0 3.004 0 2 2 0 0 0 0-2.828l-1.881-1.882a2.41 2.41 0 0 0-3.409 0l-1.71 1.71a2 2 0 0 1-2.828 0 2 2 0 0 1 0-2.828l2.823-2.762",
			},
		],
	],
});
export const History = createIcon({
	name: "rotate-ccw-clock",
	aliases: ["history"],
	node: [
		["path", { d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" }],
		["path", { d: "M3 3v5h5" }],
		["path", { d: "M12 7v5l4 2" }],
	],
});
export const Hourglass = createIcon({
	name: "hourglass",
	node: [
		["path", { d: "M5 22h14" }],
		["path", { d: "M5 2h14" }],
		[
			"path",
			{
				d: "M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22",
			},
		],
		[
			"path",
			{
				d: "M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2",
			},
		],
	],
});
export const IdCard = createIcon({
	name: "id-card",
	node: [
		["path", { d: "M13 19a4 4 0 00-8 0" }],
		["path", { d: "M16 10h2" }],
		["path", { d: "M16 14h2" }],
		["circle", { cx: "9", cy: "12", r: "3" }],
		["rect", { x: "2", y: "5", width: "20", height: "14", rx: "2" }],
	],
});
export const Image = createIcon({
	name: "image",
	node: [
		["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2", ry: "2" }],
		["circle", { cx: "9", cy: "9", r: "2" }],
		["path", { d: "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" }],
	],
});
export const ImageDown = createIcon({
	name: "image-down",
	node: [
		[
			"path",
			{
				d: "M10.3 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10l-3.1-3.1a2 2 0 0 0-2.814.014L6 21",
			},
		],
		["path", { d: "m14 19 3 3v-5.5" }],
		["path", { d: "m17 22 3-3" }],
		["circle", { cx: "9", cy: "9", r: "2" }],
	],
});
export const ImageIcon = createIcon({
	name: "image",
	node: [
		["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2", ry: "2" }],
		["circle", { cx: "9", cy: "9", r: "2" }],
		["path", { d: "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" }],
	],
});
export const ImageOff = createIcon({
	name: "image-off",
	node: [
		["line", { x1: "2", x2: "22", y1: "2", y2: "22" }],
		["path", { d: "M10.41 10.41a2 2 0 1 1-2.83-2.83" }],
		["line", { x1: "13.5", x2: "6", y1: "13.5", y2: "21" }],
		["line", { x1: "18", x2: "21", y1: "12", y2: "15" }],
		[
			"path",
			{
				d: "M3.59 3.59A1.99 1.99 0 0 0 3 5v14a2 2 0 0 0 2 2h14c.55 0 1.052-.22 1.41-.59",
			},
		],
		["path", { d: "M21 15V5a2 2 0 0 0-2-2H9" }],
	],
});
export const ImagePlus = createIcon({
	name: "image-plus",
	node: [
		["path", { d: "M16 5h6" }],
		["path", { d: "M19 2v6" }],
		[
			"path",
			{ d: "M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5" },
		],
		["path", { d: "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" }],
		["circle", { cx: "9", cy: "9", r: "2" }],
	],
});
export const Images = createIcon({
	name: "images",
	node: [
		["path", { d: "m22 11-1.296-1.296a2.4 2.4 0 0 0-3.408 0L11 16" }],
		["path", { d: "M4 8a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2" }],
		["circle", { cx: "13", cy: "7", r: "1", fill: "currentColor" }],
		["rect", { x: "8", y: "2", width: "14", height: "14", rx: "2" }],
	],
});
export const Import = createIcon({
	name: "import",
	node: [
		["path", { d: "M12 3v12" }],
		["path", { d: "m8 11 4 4 4-4" }],
		[
			"path",
			{
				d: "M8 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-4",
			},
		],
	],
});
export const Info = createIcon({
	name: "info",
	node: [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["path", { d: "M12 16v-4" }],
		["path", { d: "M12 8h.01" }],
	],
});
export const Key = createIcon({
	name: "key",
	node: [
		["path", { d: "m2 21 9.6-9.6" }],
		[
			"path",
			{ d: "m7.5 15.5 2.3 2.3a1 1 0 0 1 0 1.4l-2.1 2.1a1 1 0 0 1-1.4 0L4 19" },
		],
		["circle", { cx: "15.5", cy: "7.5", r: "5.5" }],
	],
});
export const Keyboard = createIcon({
	name: "keyboard",
	node: [
		["path", { d: "M10 8h.01" }],
		["path", { d: "M12 12h.01" }],
		["path", { d: "M14 8h.01" }],
		["path", { d: "M16 12h.01" }],
		["path", { d: "M18 8h.01" }],
		["path", { d: "M6 8h.01" }],
		["path", { d: "M7 16h10" }],
		["path", { d: "M8 12h.01" }],
		["rect", { width: "20", height: "16", x: "2", y: "4", rx: "2" }],
	],
});
export const KeyRound = createIcon({
	name: "key-round",
	node: [
		[
			"path",
			{
				d: "M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z",
			},
		],
		["circle", { cx: "16.5", cy: "7.5", r: ".5", fill: "currentColor" }],
	],
});
export const Languages = createIcon({
	name: "languages",
	node: [
		["path", { d: "m5 8 6 6" }],
		["path", { d: "m4 14 6-6 2-3" }],
		["path", { d: "M2 5h12" }],
		["path", { d: "M7 2h1" }],
		["path", { d: "m22 22-5-10-5 10" }],
		["path", { d: "M14 18h6" }],
	],
});
export const Layers = createIcon({
	name: "layers",
	aliases: ["layers-3"],
	node: [
		[
			"path",
			{
				d: "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z",
			},
		],
		[
			"path",
			{
				d: "M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12",
			},
		],
		[
			"path",
			{
				d: "M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17",
			},
		],
	],
});
export const LayoutGrid = createIcon({
	name: "layout-grid",
	node: [
		["rect", { width: "7", height: "7", x: "3", y: "3", rx: "1" }],
		["rect", { width: "7", height: "7", x: "14", y: "3", rx: "1" }],
		["rect", { width: "7", height: "7", x: "14", y: "14", rx: "1" }],
		["rect", { width: "7", height: "7", x: "3", y: "14", rx: "1" }],
	],
});
export const LifeBuoy = createIcon({
	name: "life-buoy",
	node: [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["path", { d: "m4.93 4.93 4.24 4.24" }],
		["path", { d: "m14.83 9.17 4.24-4.24" }],
		["path", { d: "m14.83 14.83 4.24 4.24" }],
		["path", { d: "m9.17 14.83-4.24 4.24" }],
		["circle", { cx: "12", cy: "12", r: "4" }],
	],
});
export const Link = createIcon({
	name: "link",
	node: [
		[
			"path",
			{ d: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" },
		],
		[
			"path",
			{ d: "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" },
		],
	],
});
export const Link2 = createIcon({
	name: "link-2",
	node: [
		["path", { d: "M9 17H7A5 5 0 0 1 7 7h2" }],
		["path", { d: "M15 7h2a5 5 0 1 1 0 10h-2" }],
		["line", { x1: "8", x2: "16", y1: "12", y2: "12" }],
	],
});
export const ListOrdered = createIcon({
	name: "list-ordered",
	node: [
		["path", { d: "M11 5h10" }],
		["path", { d: "M11 12h10" }],
		["path", { d: "M11 19h10" }],
		["path", { d: "M4 4h1v5" }],
		["path", { d: "M4 9h2" }],
		["path", { d: "M6.5 20H3.4c0-1 2.6-1.925 2.6-3.5a1.5 1.5 0 0 0-2.6-1.02" }],
	],
});
export const ListPlus = createIcon({
	name: "list-plus",
	node: [
		["path", { d: "M16 5H3" }],
		["path", { d: "M11 12H3" }],
		["path", { d: "M16 19H3" }],
		["path", { d: "M18 9v6" }],
		["path", { d: "M21 12h-6" }],
	],
});
export const ListTree = createIcon({
	name: "list-tree",
	node: [
		["path", { d: "M8 5h13" }],
		["path", { d: "M13 12h8" }],
		["path", { d: "M13 19h8" }],
		["path", { d: "M3 10a2 2 0 0 0 2 2h3" }],
		["path", { d: "M3 5v12a2 2 0 0 0 2 2h3" }],
	],
});
export const Lock = createIcon({
	name: "lock",
	node: [
		["rect", { width: "18", height: "11", x: "3", y: "11", rx: "2", ry: "2" }],
		["path", { d: "M7 11V7a5 5 0 0 1 10 0v4" }],
	],
});
export const LockOpen = createIcon({
	name: "lock-open",
	aliases: ["unlock"],
	node: [
		["rect", { width: "18", height: "11", x: "3", y: "11", rx: "2", ry: "2" }],
		["path", { d: "M7 11V7a5 5 0 0 1 9.9-1" }],
	],
});
export const LogIn = createIcon({
	name: "log-in",
	node: [
		["path", { d: "m10 17 5-5-5-5" }],
		["path", { d: "M15 12H3" }],
		["path", { d: "M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" }],
	],
});
export const LogOut = createIcon({
	name: "log-out",
	node: [
		["path", { d: "m16 17 5-5-5-5" }],
		["path", { d: "M21 12H9" }],
		["path", { d: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" }],
	],
});
// biome-ignore lint/suspicious/noShadowRestrictedNames: lucide-react's export name
export const Map = createIcon({
	name: "map",
	node: [
		[
			"path",
			{
				d: "M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z",
			},
		],
		["path", { d: "M15 5.764v15" }],
		["path", { d: "M9 3.236v15" }],
	],
});
export const MapIcon = createIcon({
	name: "map",
	node: [
		[
			"path",
			{
				d: "M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z",
			},
		],
		["path", { d: "M15 5.764v15" }],
		["path", { d: "M9 3.236v15" }],
	],
});
export const MapPin = createIcon({
	name: "map-pin",
	node: [
		[
			"path",
			{
				d: "M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0",
			},
		],
		["circle", { cx: "12", cy: "10", r: "3" }],
	],
});
export const MapPinned = createIcon({
	name: "map-pinned",
	node: [
		[
			"path",
			{
				d: "M18 8c0 3.613-3.869 7.429-5.393 8.795a1 1 0 01-1.214 0C9.87 15.429 6 11.613 6 8a6 6 0 0112 0",
			},
		],
		[
			"path",
			{
				d: "M4.474 15h-.197a1 1 0 00-.969.753l-1.097 4.35a1.5 1.5 0 001.444 1.898L20.344 22a1.5 1.5 0 001.446-1.897l-1.098-4.35a1 1 0 00-.969-.753h-.197",
			},
		],
		["circle", { cx: "12", cy: "8", r: "2" }],
	],
});
export const Maximize = createIcon({
	name: "maximize",
	node: [
		["path", { d: "M8 3H5a2 2 0 0 0-2 2v3" }],
		["path", { d: "M21 8V5a2 2 0 0 0-2-2h-3" }],
		["path", { d: "M3 16v3a2 2 0 0 0 2 2h3" }],
		["path", { d: "M16 21h3a2 2 0 0 0 2-2v-3" }],
	],
});
export const Medal = createIcon({
	name: "medal",
	node: [
		[
			"path",
			{
				d: "M7.21 15 2.66 7.14a2 2 0 0 1 .13-2.2L4.4 2.8A2 2 0 0 1 6 2h12a2 2 0 0 1 1.6.8l1.6 2.14a2 2 0 0 1 .14 2.2L16.79 15",
			},
		],
		["path", { d: "M11 12 5.12 2.2" }],
		["path", { d: "m13 12 5.88-9.8" }],
		["path", { d: "M8 7h8" }],
		["circle", { cx: "12", cy: "17", r: "5" }],
		["path", { d: "M12 18v-2h-.5" }],
	],
});
export const Megaphone = createIcon({
	name: "megaphone",
	node: [
		[
			"path",
			{
				d: "M11 6a13 13 0 0 0 8.4-2.8A1 1 0 0 1 21 4v12a1 1 0 0 1-1.6.8A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z",
			},
		],
		[
			"path",
			{ d: "M6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14" },
		],
		["path", { d: "M8 6v8" }],
	],
});
export const Menu = createIcon({
	name: "menu",
	node: [
		["path", { d: "M4 5h16" }],
		["path", { d: "M4 12h16" }],
		["path", { d: "M4 19h16" }],
	],
});
export const MessageCircle = createIcon({
	name: "message-circle",
	node: [
		[
			"path",
			{
				d: "M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719",
			},
		],
	],
});
export const MessageCircleMore = createIcon({
	name: "message-circle-more",
	node: [
		[
			"path",
			{
				d: "M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719",
			},
		],
		["path", { d: "M8 12h.01" }],
		["path", { d: "M12 12h.01" }],
		["path", { d: "M16 12h.01" }],
	],
});
export const MessageSquare = createIcon({
	name: "message-square",
	node: [
		[
			"path",
			{
				d: "M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z",
			},
		],
	],
});
export const MessageSquareHeart = createIcon({
	name: "message-square-heart",
	node: [
		[
			"path",
			{
				d: "M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z",
			},
		],
		[
			"path",
			{
				d: "M7.5 9.5c0 .687.265 1.383.697 1.844l3.009 3.264a1.14 1.14 0 0 0 .407.314 1 1 0 0 0 .783-.004 1.14 1.14 0 0 0 .398-.31l3.008-3.264A2.77 2.77 0 0 0 16.5 9.5 2.5 2.5 0 0 0 12 8a2.5 2.5 0 0 0-4.5 1.5",
			},
		],
	],
});
export const Mic = createIcon({
	name: "mic",
	node: [
		["path", { d: "M12 19v3" }],
		["path", { d: "M19 10v2a7 7 0 0 1-14 0v-2" }],
		["rect", { x: "9", y: "2", width: "6", height: "13", rx: "3" }],
	],
});
export const MicOff = createIcon({
	name: "mic-off",
	node: [
		["path", { d: "M12 19v3" }],
		["path", { d: "M15 9.34V5a3 3 0 0 0-5.68-1.33" }],
		["path", { d: "M16.95 16.95A7 7 0 0 1 5 12v-2" }],
		["path", { d: "M18.89 13.23A7 7 0 0 0 19 12v-2" }],
		["path", { d: "m2 2 20 20" }],
		["path", { d: "M9 9v3a3 3 0 0 0 5.12 2.12" }],
	],
});
export const Minimize = createIcon({
	name: "minimize",
	node: [
		["path", { d: "M8 3v3a2 2 0 0 1-2 2H3" }],
		["path", { d: "M21 8h-3a2 2 0 0 1-2-2V3" }],
		["path", { d: "M3 16h3a2 2 0 0 1 2 2v3" }],
		["path", { d: "M16 21v-3a2 2 0 0 1 2-2h3" }],
	],
});
export const Minus = createIcon({
	name: "minus",
	node: [["path", { d: "M5 12h14" }]],
});
export const Monitor = createIcon({
	name: "monitor",
	node: [
		["rect", { width: "20", height: "14", x: "2", y: "3", rx: "2" }],
		["line", { x1: "8", x2: "16", y1: "21", y2: "21" }],
		["line", { x1: "12", x2: "12", y1: "17", y2: "21" }],
	],
});
export const MonitorOff = createIcon({
	name: "monitor-off",
	node: [
		["path", { d: "M12 17v4" }],
		["path", { d: "M17 17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 1.184-1.826" }],
		["path", { d: "m2 2 20 20" }],
		["path", { d: "M8 21h8" }],
		["path", { d: "M8.656 3H20a2 2 0 0 1 2 2v10a2 2 0 0 1-.293 1.042" }],
	],
});
export const MonitorPlay = createIcon({
	name: "monitor-play",
	node: [
		[
			"path",
			{
				d: "M15.033 9.44a.647.647 0 0 1 0 1.12l-4.065 2.352a.645.645 0 0 1-.968-.56V7.648a.645.645 0 0 1 .967-.56z",
			},
		],
		["path", { d: "M12 17v4" }],
		["path", { d: "M8 21h8" }],
		["rect", { x: "2", y: "3", width: "20", height: "14", rx: "2" }],
	],
});
export const MonitorUp = createIcon({
	name: "monitor-up",
	node: [
		["path", { d: "m9 10 3-3 3 3" }],
		["path", { d: "M12 13V7" }],
		["rect", { width: "20", height: "14", x: "2", y: "3", rx: "2" }],
		["path", { d: "M12 17v4" }],
		["path", { d: "M8 21h8" }],
	],
});
export const Moon = createIcon({
	name: "moon",
	node: [
		[
			"path",
			{
				d: "M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401",
			},
		],
	],
});
export const MoreHorizontal = createIcon({
	name: "ellipsis",
	aliases: ["more-horizontal"],
	node: [
		["circle", { cx: "12", cy: "12", r: "1" }],
		["circle", { cx: "19", cy: "12", r: "1" }],
		["circle", { cx: "5", cy: "12", r: "1" }],
	],
});
export const MousePointer2 = createIcon({
	name: "mouse-pointer-2",
	node: [
		[
			"path",
			{
				d: "M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z",
			},
		],
	],
});
export const MousePointerClick = createIcon({
	name: "mouse-pointer-click",
	node: [
		["path", { d: "M14 4.1 12 6" }],
		["path", { d: "m5.1 8-2.9-.8" }],
		["path", { d: "m6 12-1.9 2" }],
		["path", { d: "M7.2 2.2 8 5.1" }],
		[
			"path",
			{
				d: "M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z",
			},
		],
	],
});
export const MoveUpRight = createIcon({
	name: "move-up-right",
	node: [
		["path", { d: "M13 5H19V11" }],
		["path", { d: "M19 5L5 19" }],
	],
});
export const Music = createIcon({
	name: "eighth-notes",
	aliases: ["music"],
	node: [
		[
			"path",
			{ d: "M21 16V3a1 1 0 0 0-1.28-.96l-10 2.917a1 1 0 0 0-.72.96V19" },
		],
		["circle", { cx: "18", cy: "16", r: "3" }],
		["circle", { cx: "6", cy: "19", r: "3" }],
	],
});
export const Network = createIcon({
	name: "network",
	node: [
		["rect", { x: "16", y: "16", width: "6", height: "6", rx: "1" }],
		["rect", { x: "2", y: "16", width: "6", height: "6", rx: "1" }],
		["rect", { x: "9", y: "2", width: "6", height: "6", rx: "1" }],
		["path", { d: "M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3" }],
		["path", { d: "M12 12V8" }],
	],
});
export const NotebookPen = createIcon({
	name: "notebook-pen",
	node: [
		[
			"path",
			{ d: "M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4" },
		],
		["path", { d: "M2 6h4" }],
		["path", { d: "M2 10h4" }],
		["path", { d: "M2 14h4" }],
		["path", { d: "M2 18h4" }],
		[
			"path",
			{
				d: "M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z",
			},
		],
	],
});
export const NotebookText = createIcon({
	name: "notebook-text",
	node: [
		["path", { d: "M2 6h4" }],
		["path", { d: "M2 10h4" }],
		["path", { d: "M2 14h4" }],
		["path", { d: "M2 18h4" }],
		["rect", { width: "16", height: "20", x: "4", y: "2", rx: "2" }],
		["path", { d: "M9.5 8h5" }],
		["path", { d: "M9.5 12H16" }],
		["path", { d: "M9.5 16H14" }],
	],
});
export const PaintRoller = createIcon({
	name: "paint-roller",
	node: [
		["rect", { width: "16", height: "6", x: "2", y: "2", rx: "2" }],
		[
			"path",
			{ d: "M10 16v-2a2 2 0 0 1 2-2h8a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" },
		],
		["rect", { width: "4", height: "6", x: "8", y: "16", rx: "1" }],
	],
});
export const Palette = createIcon({
	name: "palette",
	node: [
		[
			"path",
			{
				d: "M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z",
			},
		],
		["circle", { cx: "13.5", cy: "6.5", r: ".5", fill: "currentColor" }],
		["circle", { cx: "17.5", cy: "10.5", r: ".5", fill: "currentColor" }],
		["circle", { cx: "6.5", cy: "12.5", r: ".5", fill: "currentColor" }],
		["circle", { cx: "8.5", cy: "7.5", r: ".5", fill: "currentColor" }],
	],
});
export const PanelLeft = createIcon({
	name: "panel-left",
	aliases: ["sidebar"],
	node: [
		["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }],
		["path", { d: "M9 3v18" }],
	],
});
export const Pause = createIcon({
	name: "pause",
	node: [
		["rect", { x: "14", y: "3", width: "5", height: "18", rx: "1" }],
		["rect", { x: "5", y: "3", width: "5", height: "18", rx: "1" }],
	],
});
export const Pencil = createIcon({
	name: "pencil",
	node: [
		[
			"path",
			{
				d: "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",
			},
		],
		["path", { d: "m15 5 4 4" }],
	],
});
export const PencilLine = createIcon({
	name: "pencil-line",
	node: [
		["path", { d: "M13 21h8" }],
		["path", { d: "m15 5 4 4" }],
		[
			"path",
			{
				d: "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",
			},
		],
	],
});
export const Phone = createIcon({
	name: "phone",
	node: [
		[
			"path",
			{
				d: "M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384",
			},
		],
	],
});
export const PhoneOff = createIcon({
	name: "phone-off",
	node: [
		[
			"path",
			{
				d: "M10.1 13.9a14 14 0 0 0 3.732 2.668 1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2 18 18 0 0 1-12.728-5.272",
			},
		],
		["path", { d: "M22 2 2 22" }],
		[
			"path",
			{
				d: "M4.76 13.582A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 .244.473",
			},
		],
	],
});
export const Pin = createIcon({
	name: "pin",
	node: [
		["path", { d: "M12 17v5" }],
		[
			"path",
			{
				d: "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z",
			},
		],
	],
});
export const Play = createIcon({
	name: "play",
	node: [
		[
			"path",
			{
				d: "M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z",
			},
		],
	],
});
export const Plus = createIcon({
	name: "plus",
	node: [
		["path", { d: "M5 12h14" }],
		["path", { d: "M12 5v14" }],
	],
});
export const Puzzle = createIcon({
	name: "puzzle",
	node: [
		[
			"path",
			{
				d: "M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z",
			},
		],
	],
});
export const Radio = createIcon({
	name: "radio",
	node: [
		["path", { d: "M16.247 7.761a6 6 0 0 1 0 8.478" }],
		["path", { d: "M19.075 4.933a10 10 0 0 1 0 14.134" }],
		["path", { d: "M4.925 19.067a10 10 0 0 1 0-14.134" }],
		["path", { d: "M7.753 16.239a6 6 0 0 1 0-8.478" }],
		["circle", { cx: "12", cy: "12", r: "2" }],
	],
});
export const RadioTower = createIcon({
	name: "radio-tower",
	node: [
		["path", { d: "M4.9 16.1C1 12.2 1 5.8 4.9 1.9" }],
		["path", { d: "M7.8 4.7a6.14 6.14 0 0 0-.8 7.5" }],
		["circle", { cx: "12", cy: "9", r: "2" }],
		["path", { d: "M16.2 4.8c2 2 2.26 5.11.8 7.47" }],
		["path", { d: "M19.1 1.9a9.96 9.96 0 0 1 0 14.1" }],
		["path", { d: "M9.5 18h5" }],
		["path", { d: "m8 22 4-11 4 11" }],
	],
});
export const Radius = createIcon({
	name: "radius",
	node: [
		["path", { d: "M20.34 17.52a10 10 0 1 0-2.82 2.82" }],
		["circle", { cx: "19", cy: "19", r: "2" }],
		["path", { d: "m13.41 13.41 4.18 4.18" }],
		["circle", { cx: "12", cy: "12", r: "2" }],
	],
});
export const Redo2 = createIcon({
	name: "redo-2",
	node: [
		["path", { d: "m15 14 5-5-5-5" }],
		["path", { d: "M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13" }],
	],
});
export const RefreshCcw = createIcon({
	name: "refresh-ccw",
	node: [
		["path", { d: "M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" }],
		["path", { d: "M3 3v5h5" }],
		["path", { d: "M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" }],
		["path", { d: "M16 16h5v5" }],
	],
});
export const RefreshCw = createIcon({
	name: "refresh-cw",
	node: [
		["path", { d: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" }],
		["path", { d: "M21 3v5h-5" }],
		["path", { d: "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" }],
		["path", { d: "M8 16H3v5" }],
	],
});
export const Repeat = createIcon({
	name: "repeat",
	node: [
		["path", { d: "m17 2 4 4-4 4" }],
		["path", { d: "M3 11v-1a4 4 0 0 1 4-4h14" }],
		["path", { d: "m7 22-4-4 4-4" }],
		["path", { d: "M21 13v1a4 4 0 0 1-4 4H3" }],
	],
});
export const Reply = createIcon({
	name: "reply",
	node: [
		["path", { d: "M20 18v-2a4 4 0 0 0-4-4H4" }],
		["path", { d: "m9 17-5-5 5-5" }],
	],
});
export const Rotate3d = createIcon({
	name: "rotate-3d",
	aliases: ["rotate-3-d"],
	node: [
		["path", { d: "m15.194 13.707 3.814 1.86-1.86 3.814" }],
		["path", { d: "M16.47214 7.52786 A 5 10 0 1 0 13 21.79796" }],
		["path", { d: "M21.79796 11 A 10 5 0 1 0 19 15.57071" }],
	],
});
export const RotateCcw = createIcon({
	name: "rotate-ccw",
	node: [
		["path", { d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" }],
		["path", { d: "M3 3v5h5" }],
	],
});
export const RotateCw = createIcon({
	name: "rotate-cw",
	node: [
		["path", { d: "M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" }],
		["path", { d: "M21 3v5h-5" }],
	],
});
export const Scale = createIcon({
	name: "scale",
	node: [
		["path", { d: "M12 3v18" }],
		["path", { d: "m19 8 3 8a5 5 0 0 1-6 0zV7" }],
		["path", { d: "M3 7h1a17 17 0 0 0 8-2 17 17 0 0 0 8 2h1" }],
		["path", { d: "m5 8 3 8a5 5 0 0 1-6 0zV7" }],
		["path", { d: "M7 21h10" }],
	],
});
export const Scan = createIcon({
	name: "scan",
	node: [
		["path", { d: "M3 7V5a2 2 0 0 1 2-2h2" }],
		["path", { d: "M17 3h2a2 2 0 0 1 2 2v2" }],
		["path", { d: "M21 17v2a2 2 0 0 1-2 2h-2" }],
		["path", { d: "M7 21H5a2 2 0 0 1-2-2v-2" }],
	],
});
export const ScanEye = createIcon({
	name: "scan-eye",
	node: [
		["path", { d: "M3 7V5a2 2 0 0 1 2-2h2" }],
		["path", { d: "M17 3h2a2 2 0 0 1 2 2v2" }],
		["path", { d: "M21 17v2a2 2 0 0 1-2 2h-2" }],
		["path", { d: "M7 21H5a2 2 0 0 1-2-2v-2" }],
		["circle", { cx: "12", cy: "12", r: "1" }],
		[
			"path",
			{
				d: "M18.944 12.33a1 1 0 0 0 0-.66 7.5 7.5 0 0 0-13.888 0 1 1 0 0 0 0 .66 7.5 7.5 0 0 0 13.888 0",
			},
		],
	],
});
export const ScanSearch = createIcon({
	name: "scan-search",
	node: [
		["path", { d: "M3 7V5a2 2 0 0 1 2-2h2" }],
		["path", { d: "M17 3h2a2 2 0 0 1 2 2v2" }],
		["path", { d: "M21 17v2a2 2 0 0 1-2 2h-2" }],
		["path", { d: "M7 21H5a2 2 0 0 1-2-2v-2" }],
		["circle", { cx: "12", cy: "12", r: "3" }],
		["path", { d: "m16 16-1.9-1.9" }],
	],
});
export const Scissors = createIcon({
	name: "scissors",
	node: [
		["circle", { cx: "6", cy: "6", r: "3" }],
		["path", { d: "M8.12 8.12 12 12" }],
		["path", { d: "M20 4 8.12 15.88" }],
		["circle", { cx: "6", cy: "18", r: "3" }],
		["path", { d: "M14.8 14.8 20 20" }],
	],
});
export const ScrollText = createIcon({
	name: "scroll-text",
	node: [
		["path", { d: "M15 12h-5" }],
		["path", { d: "M15 8h-5" }],
		["path", { d: "M19 17V5a2 2 0 0 0-2-2H4" }],
		[
			"path",
			{
				d: "M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3",
			},
		],
	],
});
export const Search = createIcon({
	name: "search",
	node: [
		["path", { d: "m21 21-4.34-4.34" }],
		["circle", { cx: "11", cy: "11", r: "8" }],
	],
});
export const SearchIcon = createIcon({
	name: "search",
	node: [
		["path", { d: "m21 21-4.34-4.34" }],
		["circle", { cx: "11", cy: "11", r: "8" }],
	],
});
export const Send = createIcon({
	name: "send",
	node: [
		[
			"path",
			{
				d: "M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z",
			},
		],
		["path", { d: "m21.854 2.147-10.94 10.939" }],
	],
});
export const SendHorizontal = createIcon({
	name: "send-horizontal",
	aliases: ["send-horizonal"],
	node: [
		[
			"path",
			{
				d: "M3.714 3.048a.498.498 0 0 0-.683.627l2.843 7.627a2 2 0 0 1 0 1.396l-2.842 7.627a.498.498 0 0 0 .682.627l18-8.5a.5.5 0 0 0 0-.904z",
			},
		],
		["path", { d: "M6 12h16" }],
	],
});
export const SendToBack = createIcon({
	name: "send-to-back",
	node: [
		["rect", { x: "14", y: "14", width: "8", height: "8", rx: "2" }],
		["rect", { x: "2", y: "2", width: "8", height: "8", rx: "2" }],
		["path", { d: "M7 14v1a2 2 0 0 0 2 2h1" }],
		["path", { d: "M14 7h1a2 2 0 0 1 2 2v1" }],
	],
});
export const Server = createIcon({
	name: "server",
	node: [
		["rect", { width: "20", height: "8", x: "2", y: "2", rx: "2", ry: "2" }],
		["rect", { width: "20", height: "8", x: "2", y: "14", rx: "2", ry: "2" }],
		["line", { x1: "6", x2: "6.01", y1: "6", y2: "6" }],
		["line", { x1: "6", x2: "6.01", y1: "18", y2: "18" }],
	],
});
export const Settings = createIcon({
	name: "settings",
	node: [
		[
			"path",
			{
				d: "M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915",
			},
		],
		["circle", { cx: "12", cy: "12", r: "3" }],
	],
});
export const Shapes = createIcon({
	name: "shapes",
	node: [
		[
			"path",
			{
				d: "M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z",
			},
		],
		["rect", { x: "3", y: "14", width: "7", height: "7", rx: "1" }],
		["circle", { cx: "17.5", cy: "17.5", r: "3.5" }],
	],
});
export const Share = createIcon({
	name: "share",
	node: [
		["path", { d: "M12 2v13" }],
		["path", { d: "m16 6-4-4-4 4" }],
		["path", { d: "M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" }],
	],
});
export const Share2 = createIcon({
	name: "share-2",
	node: [
		["circle", { cx: "18", cy: "5", r: "3" }],
		["circle", { cx: "6", cy: "12", r: "3" }],
		["circle", { cx: "18", cy: "19", r: "3" }],
		["line", { x1: "8.59", x2: "15.42", y1: "13.51", y2: "17.49" }],
		["line", { x1: "15.41", x2: "8.59", y1: "6.51", y2: "10.49" }],
	],
});
export const Shell = createIcon({
	name: "shell",
	node: [
		[
			"path",
			{
				d: "M14 11a2 2 0 1 1-4 0 4 4 0 0 1 8 0 6 6 0 0 1-12 0 8 8 0 0 1 16 0 10 10 0 1 1-20 0 11.93 11.93 0 0 1 2.42-7.22 2 2 0 1 1 3.16 2.44",
			},
		],
	],
});
export const Shield = createIcon({
	name: "shield",
	node: [
		[
			"path",
			{
				d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
			},
		],
	],
});
export const ShieldCheck = createIcon({
	name: "shield-check",
	node: [
		[
			"path",
			{
				d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
			},
		],
		["path", { d: "m9 12 2 2 4-4" }],
	],
});
export const ShieldMinus = createIcon({
	name: "shield-minus",
	node: [
		[
			"path",
			{
				d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
			},
		],
		["path", { d: "M9 12h6" }],
	],
});
export const ShieldPlus = createIcon({
	name: "shield-plus",
	node: [
		[
			"path",
			{
				d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
			},
		],
		["path", { d: "M9 12h6" }],
		["path", { d: "M12 9v6" }],
	],
});
export const Shirt = createIcon({
	name: "shirt",
	node: [
		[
			"path",
			{
				d: "M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z",
			},
		],
	],
});
export const Shuffle = createIcon({
	name: "shuffle",
	node: [
		["path", { d: "m18 14 4 4-4 4" }],
		["path", { d: "m18 2 4 4-4 4" }],
		[
			"path",
			{ d: "M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22" },
		],
		["path", { d: "M2 6h1.972a4 4 0 0 1 3.6 2.2" }],
		["path", { d: "M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45" }],
	],
});
export const Sidebar = createIcon({
	name: "panel-left",
	aliases: ["sidebar"],
	node: [
		["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }],
		["path", { d: "M9 3v18" }],
	],
});
export const Signal = createIcon({
	name: "signal",
	node: [
		["path", { d: "M2 20h.01" }],
		["path", { d: "M7 20v-4" }],
		["path", { d: "M12 20v-8" }],
		["path", { d: "M17 20V8" }],
		["path", { d: "M22 4v16" }],
	],
});
export const Signpost = createIcon({
	name: "signpost",
	node: [
		["path", { d: "M12 13v8" }],
		["path", { d: "M12 3v3" }],
		[
			"path",
			{
				d: "M2.354 10.354a1.207 1.207 0 0 1 0-1.708l2.06-2.06A2 2 0 0 1 5.828 6h12.344a2 2 0 0 1 1.414.586l2.06 2.06a1.207 1.207 0 0 1 0 1.708l-2.06 2.06a2 2 0 0 1-1.414.586H5.828a2 2 0 0 1-1.414-.586z",
			},
		],
	],
});
export const SkipBack = createIcon({
	name: "skip-back",
	node: [
		[
			"path",
			{
				d: "M17.971 4.285A2 2 0 0 1 21 6v12a2 2 0 0 1-3.029 1.715l-9.997-5.998a2 2 0 0 1-.003-3.432z",
			},
		],
		["path", { d: "M3 20V4" }],
	],
});
export const SkipForward = createIcon({
	name: "skip-forward",
	node: [
		["path", { d: "M21 4v16" }],
		[
			"path",
			{
				d: "M6.029 4.285A2 2 0 0 0 3 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z",
			},
		],
	],
});
export const Skull = createIcon({
	name: "skull",
	node: [
		["path", { d: "m12.5 17-.5-1-.5 1h1z" }],
		[
			"path",
			{
				d: "M15 22a1 1 0 0 0 1-1v-1a2 2 0 0 0 1.56-3.25 8 8 0 1 0-11.12 0A2 2 0 0 0 8 20v1a1 1 0 0 0 1 1z",
			},
		],
		["circle", { cx: "15", cy: "12", r: "1" }],
		["circle", { cx: "9", cy: "12", r: "1" }],
	],
});
export const SlidersHorizontal = createIcon({
	name: "sliders-horizontal",
	node: [
		["path", { d: "M10 5H3" }],
		["path", { d: "M12 19H3" }],
		["path", { d: "M14 3v4" }],
		["path", { d: "M16 17v4" }],
		["path", { d: "M21 12h-9" }],
		["path", { d: "M21 19h-5" }],
		["path", { d: "M21 5h-7" }],
		["path", { d: "M8 10v4" }],
		["path", { d: "M8 12H3" }],
	],
});
export const SportShoe = createIcon({
	name: "sport-shoe",
	node: [
		["path", { d: "m15 10.42 4.8-5.07" }],
		["path", { d: "M19 18h3" }],
		[
			"path",
			{
				d: "M9.5 22 21.414 9.415A2 2 0 0 0 21.2 6.4l-5.61-4.208A1 1 0 0 0 14 3v2a2 2 0 0 1-1.394 1.906L8.677 8.053A1 1 0 0 0 8 9c-.155 6.393-2.082 9-4 9a2 2 0 0 0 0 4h14",
			},
		],
	],
});
export const Square = createIcon({
	name: "square",
	node: [["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }]],
});
export const SquareArrowOutUpRight = createIcon({
	name: "square-arrow-up-right-exit",
	aliases: ["arrow-up-right-from-square", "square-arrow-out-up-right"],
	node: [
		["path", { d: "M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6" }],
		["path", { d: "m21 3-9 9" }],
		["path", { d: "M15 3h6v6" }],
	],
});
export const SquareDashed = createIcon({
	name: "square-dashed",
	node: [
		["path", { d: "M5 3a2 2 0 0 0-2 2" }],
		["path", { d: "M19 3a2 2 0 0 1 2 2" }],
		["path", { d: "M21 19a2 2 0 0 1-2 2" }],
		["path", { d: "M5 21a2 2 0 0 1-2-2" }],
		["path", { d: "M9 3h1" }],
		["path", { d: "M9 21h1" }],
		["path", { d: "M14 3h1" }],
		["path", { d: "M14 21h1" }],
		["path", { d: "M3 9v1" }],
		["path", { d: "M21 9v1" }],
		["path", { d: "M3 14v1" }],
		["path", { d: "M21 14v1" }],
	],
});
export const SquarePen = createIcon({
	name: "square-pen",
	aliases: ["pen-box", "edit", "pen-square"],
	node: [
		[
			"path",
			{ d: "M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" },
		],
		[
			"path",
			{
				d: "M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z",
			},
		],
	],
});
export const Stamp = createIcon({
	name: "stamp",
	node: [
		["path", { d: "M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-6 0c0 2 1 2 1 3.5V13" }],
		[
			"path",
			{
				d: "M20 15.5a2.5 2.5 0 0 0-2.5-2.5h-11A2.5 2.5 0 0 0 4 15.5V17a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1z",
			},
		],
		["path", { d: "M5 22h14" }],
	],
});
export const Star = createIcon({
	name: "star",
	node: [
		[
			"path",
			{
				d: "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z",
			},
		],
	],
});
export const StepBack = createIcon({
	name: "step-back",
	node: [
		[
			"path",
			{
				d: "M13.971 4.285A2 2 0 0 1 17 6v12a2 2 0 0 1-3.029 1.715l-9.997-5.998a2 2 0 0 1-.003-3.432z",
			},
		],
		["path", { d: "M21 20V4" }],
	],
});
export const StepForward = createIcon({
	name: "step-forward",
	node: [
		[
			"path",
			{
				d: "M10.029 4.285A2 2 0 0 0 7 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z",
			},
		],
		["path", { d: "M3 4v16" }],
	],
});
export const Sticker = createIcon({
	name: "sticker",
	node: [
		[
			"path",
			{
				d: "M21 9a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2z",
			},
		],
		["path", { d: "M15 3v5a1 1 0 0 0 1 1h5" }],
		["path", { d: "M8 13h.01" }],
		["path", { d: "M16 13h.01" }],
		["path", { d: "M10 16s.8 1 2 1c1.3 0 2-1 2-1" }],
	],
});
export const Sun = createIcon({
	name: "sun",
	node: [
		["circle", { cx: "12", cy: "12", r: "4" }],
		["path", { d: "M12 2v2" }],
		["path", { d: "M12 20v2" }],
		["path", { d: "m4.93 4.93 1.41 1.41" }],
		["path", { d: "m17.66 17.66 1.41 1.41" }],
		["path", { d: "M2 12h2" }],
		["path", { d: "M20 12h2" }],
		["path", { d: "m6.34 17.66-1.41 1.41" }],
		["path", { d: "m19.07 4.93-1.41 1.41" }],
	],
});
export const SunMoon = createIcon({
	name: "sun-moon",
	node: [
		["path", { d: "M12 2v2" }],
		[
			"path",
			{
				d: "M14.837 16.385a6 6 0 1 1-7.223-7.222c.624-.147.97.66.715 1.248a4 4 0 0 0 5.26 5.259c.589-.255 1.396.09 1.248.715",
			},
		],
		["path", { d: "M16 12a4 4 0 0 0-4-4" }],
		["path", { d: "m19 5-1.256 1.256" }],
		["path", { d: "M20 12h2" }],
	],
});
export const Swords = createIcon({
	name: "swords",
	node: [
		["path", { d: "m13 19 6-6" }],
		[
			"path",
			{
				d: "M14.5 17.5 3.586 6.586A2 2 0 013 5.172V3h2.172a2 2 0 011.414.586L17.5 14.5",
			},
		],
		[
			"path",
			{
				d: "m14.828 6.172 2.586-2.586A2 2 0 0118.828 3H21v2.172a2 2 0 01-.586 1.414l-2.586 2.586",
			},
		],
		["path", { d: "m16 16 4 4" }],
		["path", { d: "m19 21 2-2" }],
		["path", { d: "m5 14 4 4" }],
		["path", { d: "m5 21-2-2" }],
		["path", { d: "M7.5 16.5 4 20" }],
	],
});
export const Table = createIcon({
	name: "table",
	node: [
		["path", { d: "M12 3v18" }],
		["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }],
		["path", { d: "M3 9h18" }],
		["path", { d: "M3 15h18" }],
	],
});
export const Tally3 = createIcon({
	name: "tally-3",
	node: [
		["path", { d: "M4 4v16" }],
		["path", { d: "M9 4v16" }],
		["path", { d: "M14 4v16" }],
	],
});
export const Tally5 = createIcon({
	name: "tally-5",
	node: [
		["path", { d: "M4 4v16" }],
		["path", { d: "M9 4v16" }],
		["path", { d: "M14 4v16" }],
		["path", { d: "M19 4v16" }],
		["path", { d: "M22 6 2 18" }],
	],
});
export const Target = createIcon({
	name: "target",
	node: [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["circle", { cx: "12", cy: "12", r: "6" }],
		["circle", { cx: "12", cy: "12", r: "2" }],
	],
});
export const ThumbsUp = createIcon({
	name: "thumbs-up",
	node: [
		[
			"path",
			{
				d: "M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z",
			},
		],
		["path", { d: "M7 10v12" }],
	],
});
export const Trash = createIcon({
	name: "trash",
	aliases: ["trash-2"],
	node: [
		["path", { d: "M10 11v6" }],
		["path", { d: "M14 11v6" }],
		["path", { d: "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" }],
		["path", { d: "M3 6h18" }],
		["path", { d: "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" }],
	],
});
export const Trash2 = createIcon({
	name: "trash",
	aliases: ["trash-2"],
	node: [
		["path", { d: "M10 11v6" }],
		["path", { d: "M14 11v6" }],
		["path", { d: "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" }],
		["path", { d: "M3 6h18" }],
		["path", { d: "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" }],
	],
});
export const TrendingUp = createIcon({
	name: "trending-up",
	node: [
		["path", { d: "M16 7h6v6" }],
		["path", { d: "m22 7-8.5 8.5-5-5L2 17" }],
	],
});
export const TriangleAlert = createIcon({
	name: "triangle-exclamation-point",
	aliases: ["alert-triangle", "triangle-alert"],
	node: [
		[
			"path",
			{
				d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",
			},
		],
		["path", { d: "M12 9v4" }],
		["path", { d: "M12 17h.01" }],
	],
});
export const Trophy = createIcon({
	name: "trophy",
	node: [
		["path", { d: "M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2" }],
		["path", { d: "M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2" }],
		["path", { d: "M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3" }],
		["path", { d: "M4 22h16" }],
		["path", { d: "M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z" }],
		["path", { d: "M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3" }],
	],
});
export const Tv = createIcon({
	name: "tv",
	node: [
		["path", { d: "m17 2-5 5-5-5" }],
		["rect", { width: "20", height: "15", x: "2", y: "7", rx: "2" }],
	],
});
export const Type = createIcon({
	name: "type",
	node: [
		["path", { d: "M12 4v16" }],
		["path", { d: "M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2" }],
		["path", { d: "M9 20h6" }],
	],
});
export const Undo2 = createIcon({
	name: "undo-2",
	node: [
		["path", { d: "M9 14 4 9l5-5" }],
		["path", { d: "M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" }],
	],
});
export const UnfoldHorizontal = createIcon({
	name: "arrows-from-axis-dashed-vertical",
	aliases: ["unfold-horizontal"],
	node: [
		["path", { d: "M12 10V8" }],
		["path", { d: "M12 16v-2" }],
		["path", { d: "M12 22v-2" }],
		["path", { d: "M12 4V2" }],
		["path", { d: "m19 15 3-3-3-3" }],
		["path", { d: "M22 12h-6" }],
		["path", { d: "m5 15-3-3 3-3" }],
		["path", { d: "M8 12H2" }],
	],
});
export const Unlink = createIcon({
	name: "unlink",
	node: [
		[
			"path",
			{
				d: "m18.84 12.25 1.72-1.71h-.02a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71",
			},
		],
		[
			"path",
			{
				d: "m5.17 11.75-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71",
			},
		],
		["line", { x1: "8", x2: "8", y1: "2", y2: "5" }],
		["line", { x1: "2", x2: "5", y1: "8", y2: "8" }],
		["line", { x1: "16", x2: "16", y1: "19", y2: "22" }],
		["line", { x1: "19", x2: "22", y1: "16", y2: "16" }],
	],
});
export const Unplug = createIcon({
	name: "unplug",
	node: [
		["path", { d: "m19 5 3-3" }],
		["path", { d: "m2 22 3-3" }],
		[
			"path",
			{
				d: "M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z",
			},
		],
		["path", { d: "M7.5 13.5 10 11" }],
		["path", { d: "M10.5 16.5 13 14" }],
		[
			"path",
			{
				d: "m12 6 6 6 2.3-2.3a2.4 2.4 0 0 0 0-3.4l-2.6-2.6a2.4 2.4 0 0 0-3.4 0Z",
			},
		],
	],
});
export const Upload = createIcon({
	name: "upload",
	node: [
		["path", { d: "M12 3v12" }],
		["path", { d: "m17 8-5-5-5 5" }],
		["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }],
	],
});
export const Usb = createIcon({
	name: "usb",
	node: [
		["circle", { cx: "10", cy: "7", r: "1" }],
		["circle", { cx: "4", cy: "20", r: "1" }],
		["path", { d: "M4.7 19.3 19 5" }],
		["path", { d: "m21 3-3 1 2 2Z" }],
		["path", { d: "M9.26 7.68 5 12l2 5" }],
		["path", { d: "m10 14 5 2 3.5-3.5" }],
		["path", { d: "m18 12 1-1 1 1-1 1Z" }],
	],
});
export const User = createIcon({
	name: "user",
	node: [
		["path", { d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" }],
		["circle", { cx: "12", cy: "7", r: "4" }],
	],
});
export const UserCheck = createIcon({
	name: "user-check",
	node: [
		["path", { d: "m16 11 2 2 4-4" }],
		["path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }],
		["circle", { cx: "9", cy: "7", r: "4" }],
	],
});
export const UserCog = createIcon({
	name: "user-cog",
	node: [
		["path", { d: "M10 15H6a4 4 0 0 0-4 4v2" }],
		["path", { d: "m14.305 16.53.923-.382" }],
		["path", { d: "m15.228 13.852-.923-.383" }],
		["path", { d: "m16.852 12.228-.383-.923" }],
		["path", { d: "m16.852 17.772-.383.924" }],
		["path", { d: "m19.148 12.228.383-.923" }],
		["path", { d: "m19.53 18.696-.382-.924" }],
		["path", { d: "m20.772 13.852.924-.383" }],
		["path", { d: "m20.772 16.148.924.383" }],
		["circle", { cx: "18", cy: "15", r: "3" }],
		["circle", { cx: "9", cy: "7", r: "4" }],
	],
});
export const UserMinus = createIcon({
	name: "user-minus",
	node: [
		["path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }],
		["circle", { cx: "9", cy: "7", r: "4" }],
		["line", { x1: "22", x2: "16", y1: "11", y2: "11" }],
	],
});
export const UserPen = createIcon({
	name: "user-pen",
	node: [
		["path", { d: "M11.5 15H7a4 4 0 0 0-4 4v2" }],
		[
			"path",
			{
				d: "M21.378 16.626a1 1 0 0 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z",
			},
		],
		["circle", { cx: "10", cy: "7", r: "4" }],
	],
});
export const UserPlus = createIcon({
	name: "user-plus",
	node: [
		["path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }],
		["circle", { cx: "9", cy: "7", r: "4" }],
		["line", { x1: "19", x2: "19", y1: "8", y2: "14" }],
		["line", { x1: "22", x2: "16", y1: "11", y2: "11" }],
	],
});
export const UserRound = createIcon({
	name: "user-round",
	aliases: ["user-2"],
	node: [
		["circle", { cx: "12", cy: "8", r: "5" }],
		["path", { d: "M20 21a8 8 0 0 0-16 0" }],
	],
});
export const UserRoundCheck = createIcon({
	name: "user-round-check",
	aliases: ["user-check-2"],
	node: [
		["path", { d: "M2 21a8 8 0 0 1 13.292-6" }],
		["circle", { cx: "10", cy: "8", r: "5" }],
		["path", { d: "m16 19 2 2 4-4" }],
	],
});
export const Users = createIcon({
	name: "users",
	node: [
		["path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }],
		["path", { d: "M16 3.128a4 4 0 0 1 0 7.744" }],
		["path", { d: "M22 21v-2a4 4 0 0 0-3-3.87" }],
		["circle", { cx: "9", cy: "7", r: "4" }],
	],
});
export const UsersRound = createIcon({
	name: "users-round",
	aliases: ["users-2"],
	node: [
		["path", { d: "M18 21a8 8 0 0 0-16 0" }],
		["circle", { cx: "10", cy: "8", r: "5" }],
		["path", { d: "M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3" }],
	],
});
export const UserX = createIcon({
	name: "user-x",
	node: [
		["path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }],
		["circle", { cx: "9", cy: "7", r: "4" }],
		["line", { x1: "17", x2: "22", y1: "8", y2: "13" }],
		["line", { x1: "22", x2: "17", y1: "8", y2: "13" }],
	],
});
export const VenetianMask = createIcon({
	name: "venetian-mask",
	node: [
		["path", { d: "M18 11c-1.5 0-2.5.5-3 2" }],
		[
			"path",
			{
				d: "M4 6a2 2 0 0 0-2 2v4a5 5 0 0 0 5 5 8 8 0 0 1 5 2 8 8 0 0 1 5-2 5 5 0 0 0 5-5V8a2 2 0 0 0-2-2h-3a8 8 0 0 0-5 2 8 8 0 0 0-5-2z",
			},
		],
		["path", { d: "M6 11c1.5 0 2.5.5 3 2" }],
	],
});
export const Video = createIcon({
	name: "video",
	node: [
		[
			"path",
			{
				d: "m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5",
			},
		],
		["rect", { x: "2", y: "6", width: "14", height: "12", rx: "2" }],
	],
});
export const Videotape = createIcon({
	name: "videotape",
	node: [
		["rect", { width: "20", height: "16", x: "2", y: "4", rx: "2" }],
		["path", { d: "M2 8h20" }],
		["circle", { cx: "8", cy: "14", r: "2" }],
		["path", { d: "M8 12h8" }],
		["circle", { cx: "16", cy: "14", r: "2" }],
	],
});
export const Volume2 = createIcon({
	name: "volume-2",
	node: [
		[
			"path",
			{
				d: "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z",
			},
		],
		["path", { d: "M16 9a5 5 0 0 1 0 6" }],
		["path", { d: "M19.364 18.364a9 9 0 0 0 0-12.728" }],
	],
});
export const VolumeX = createIcon({
	name: "volume-x",
	node: [
		[
			"path",
			{
				d: "M11 4.702a.7.7 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.7.7 0 0 0 11 19.298z",
			},
		],
		["path", { d: "m16.5 14.5 5-5" }],
		["path", { d: "m16.5 9.5 5 5" }],
	],
});
export const Vote = createIcon({
	name: "vote",
	node: [
		["path", { d: "m9 12 2 2 4-4" }],
		["path", { d: "M5 7c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v12H5V7Z" }],
		["path", { d: "M22 19H2" }],
	],
});
export const WandSparkles = createIcon({
	name: "wand-sparkles",
	aliases: ["wand-2"],
	node: [
		[
			"path",
			{
				d: "m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72",
			},
		],
		["path", { d: "m14 7 3 3" }],
		["path", { d: "M5 6v4" }],
		["path", { d: "M19 14v4" }],
		["path", { d: "M10 2v2" }],
		["path", { d: "M7 8H3" }],
		["path", { d: "M21 16h-4" }],
		["path", { d: "M11 3H9" }],
	],
});
export const Waves = createIcon({
	name: "waves-horizontal",
	aliases: ["waves"],
	node: [
		["path", { d: "M2 12q2.5 2 5 0t5 0 5 0 5 0" }],
		["path", { d: "M2 19q2.5 2 5 0t5 0 5 0 5 0" }],
		["path", { d: "M2 5q2.5 2 5 0t5 0 5 0 5 0" }],
	],
});
export const Wrench = createIcon({
	name: "wrench",
	node: [
		[
			"path",
			{
				d: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z",
			},
		],
	],
});
export const X = createIcon({
	name: "x",
	node: [
		["path", { d: "M18 6 6 18" }],
		["path", { d: "m6 6 12 12" }],
	],
});
export const Zap = createIcon({
	name: "zap",
	node: [
		[
			"path",
			{
				d: "M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z",
			},
		],
	],
});
