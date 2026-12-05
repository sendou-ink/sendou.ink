/**
 * Finding the links in chat message text. Every `http(s)://` link is one of three kinds:
 * a SplatNet room invite (shown with a QR code), a link to this site (shown as a page pill
 * that navigates client-side) or an external link (opened in a new tab).
 */
import { navItems } from "~/components/layout/nav-items";

const SPLATNET_ROOM_HOST = "s.nintendo.com";
const SPLATNET_ROOM_PATH_PATTERN = /^\/[A-Za-z0-9/_-]+$/;

const LINK_CANDIDATE_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING_PUNCTUATION = new Set([".", ",", ";", ":", "!", "?"]);
const OPENING_BRACKET_OF: Record<string, string> = {
	")": "(",
	"]": "[",
	"}": "{",
};

const NAV_ITEM_BY_PATH_SEGMENT = new Map(
	navItems.map((item) => [item.url.split("/")[0], item.name]),
);

const OTHER_SITE_SECTIONS: Record<
	string,
	{ navItem: string | null; labelKey: string }
> = {
	to: { navItem: "medal", labelKey: "common:chat.link.tournament" },
	org: { navItem: "medal", labelKey: "common:chat.link.organization" },
	t: { navItem: "t", labelKey: "common:chat.link.team" },
	u: { navItem: "u", labelKey: "common:chat.link.user" },
	badges: { navItem: "badges", labelKey: "common:chat.link.badges" },
	associations: {
		navItem: "associations",
		labelKey: "common:chat.link.associations",
	},
	luti: { navItem: "luti", labelKey: "common:pages.luti" },
	tiers: { navItem: "sendouq", labelKey: "common:chat.link.tiers" },
	faq: { navItem: null, labelKey: "common:pages.faq" },
	welcome: { navItem: null, labelKey: "common:pages.welcome" },
	support: { navItem: null, labelKey: "common:pages.support" },
	contributions: { navItem: null, labelKey: "common:pages.contributors" },
};

export type MessageLink =
	| { type: "splatnetRoom"; url: string; index: number }
	| { type: "site"; url: string; index: number; path: string }
	| { type: "external"; url: string; index: number };

/** The section of the site a path belongs to, for labeling a link to it. */
export interface SitePage {
	/** Nav icon of the section, `null` when it has none (shown with the site logo). */
	navItem: string | null;
	/** Translation key of the section's name, `null` for a path of no known section. */
	labelKey: string | null;
	/** What follows the section in the path (search and hash included), without a leading slash. */
	rest: string;
}

/**
 * Every `http(s)://` link in the text with the index it starts at, in order. Punctuation
 * ending a sentence and a closing bracket without its opening one are left out of a link.
 * Links to `siteDomain`'s host (e.g. `https://sendou.ink`) are `site` links with the path to
 * navigate to.
 */
export function find(text: string, siteDomain: string): MessageLink[] {
	const siteHost = URL.canParse(siteDomain) ? new URL(siteDomain).host : null;
	const results: MessageLink[] = [];

	for (const match of text.matchAll(LINK_CANDIDATE_PATTERN)) {
		const url = withoutTrailingPunctuation(match[0]);
		if (!URL.canParse(url)) continue;

		const parsed = new URL(url);
		if (!parsed.hostname) continue;

		if (isSplatnetRoomUrl(url)) {
			results.push({ type: "splatnetRoom", url, index: match.index });
		} else if (parsed.host === siteHost) {
			results.push({
				type: "site",
				url,
				index: match.index,
				path: sitePath(parsed),
			});
		} else {
			results.push({ type: "external", url, index: match.index });
		}
	}

	return results;
}

/**
 * The section of the site a path (as in a `site` link's `path`) belongs to, picked by its
 * first segment: the nav page it leads to (`/builds/…`, `/q/…`) or one of the other sections
 * linked to often (tournaments, teams, users…).
 */
export function sitePage(path: string): SitePage {
	const [pathname] = path.split(/[?#]/);
	const firstSegment = pathname.split("/")[1] ?? "";
	const rest = path.slice(firstSegment.length + 1).replace(/^\//, "");

	const navItem = NAV_ITEM_BY_PATH_SEGMENT.get(firstSegment);
	if (navItem) {
		return { navItem, labelKey: `common:pages.${navItem}`, rest };
	}

	const otherSection = Object.hasOwn(OTHER_SITE_SECTIONS, firstSegment)
		? OTHER_SITE_SECTIONS[firstSegment]
		: undefined;
	if (otherSection) return { ...otherSection, rest };

	return { navItem: null, labelKey: null, rest: path.slice(1) };
}

/** @internal */
export function isSplatnetRoomUrl(url: string): boolean {
	if (!URL.canParse(url)) return false;
	const parsed = new URL(url);
	return (
		parsed.protocol === "https:" &&
		parsed.hostname === SPLATNET_ROOM_HOST &&
		parsed.username === "" &&
		parsed.password === "" &&
		parsed.port === "" &&
		parsed.hash === "" &&
		SPLATNET_ROOM_PATH_PATTERN.test(parsed.pathname) &&
		isAllowedSplatnetSearch(parsed.searchParams)
	);
}

function isAllowedSplatnetSearch(params: URLSearchParams): boolean {
	if (params.size === 0) return true;
	if (params.size > 1) return false;
	const p = params.get("p");
	return p !== null && SPLATNET_ROOM_PATH_PATTERN.test(p);
}

function withoutTrailingPunctuation(candidate: string) {
	let url = candidate;

	while (url.length > 0) {
		const last = url.at(-1)!;
		const openingBracket = OPENING_BRACKET_OF[last];
		const isUnbalancedClosingBracket =
			openingBracket !== undefined &&
			countOf(url, last) > countOf(url, openingBracket);

		if (!TRAILING_PUNCTUATION.has(last) && !isUnbalancedClosingBracket) break;

		url = url.slice(0, -1);
	}

	return url;
}

function countOf(text: string, character: string) {
	return text.split(character).length - 1;
}

// collapsing leading slashes keeps `https://sendou.ink//evil.com` from becoming a protocol-relative link
function sitePath(url: URL) {
	return `/${url.pathname.replace(/^\/+/, "")}${url.search}${url.hash}`;
}
