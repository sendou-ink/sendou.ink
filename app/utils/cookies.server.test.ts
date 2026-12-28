import { describe, expect, test } from "vitest";
import {
	type CookieOptions,
	createCookie,
	createCookieSessionStorage,
} from "./cookies.server";

// The expected strings were produced by React Router 8.5.3's `createCookie` / `createCookieSessionStorage`
// with the same options and secret, the implementation the cookies in users' browsers were written by.
const SECRET = "fixture-secret";
const OLD_SECRET = "old-fixture-secret";
const ONE_YEAR_IN_SECONDS = 31_536_000;
const TEN_YEARS_IN_SECONDS = 315_360_000;

const UNICODE_NOTE = 'Sendou 🦑 äöå ツッ 日本語   "quoted" <tag> %41 +/=';

const REACT_ROUTER_SET_COOKIES = {
	authUser:
		"__Host-session=eyJ1c2VyIjoyNzR9.2f2arbxoD1O628q2LHvbXto5sxZmuk9tYZOwreLqUNg; Max-Age=31536000; Path=/; HttpOnly; Secure; SameSite=Lax",
	authImpersonating:
		"__Host-session=eyJ1c2VyIjoyNzQsImltcGVyc29uYXRlZF91c2VyIjoyfQ%3D%3D.1iCTFZNEExEp4eSFwp8xHKilJW6VXc4OavdjbvhwjTM; Max-Age=31536000; Path=/; HttpOnly; Secure; SameSite=Lax",
	authUnicode:
		"__Host-session=eyJ1c2VyIjoxLCJub3RlIjoiU2VuZG91IPCfppEgw6TDtsOlIOODhOODgyDml6XmnKzoqp4g4oCoIFwicXVvdGVkXCIgPHRhZz4gJTQxICsvPSJ9.dPE6GJzLbIJ3kZvcoohc6O0%2BZBnjRdpwsSUSSCJEEqA; Max-Age=31536000; Path=/; HttpOnly; Secure; SameSite=Lax",
	authDestroy:
		"__Host-session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Lax",
	devSession:
		"__session-5273=eyJ1c2VyIjo1fQ%3D%3D.%2BJnuijVXQujqfPYhOMGzTxVcnUS2f%2FwBd4FTxHKtrrg; Max-Age=31536000; Path=/; HttpOnly; SameSite=Lax",
	legacy:
		"__session=eyJ1c2VyIjoxLCJpbXBlcnNvbmF0ZWRfdXNlciI6Mn0%3D.%2F15jcJLm6qbvOmbYjEuekTcDivrgKLXEyQYbyxqfeKI; Domain=sendou.ink; Path=/; HttpOnly; Secure; SameSite=Lax",
	legacyDestroy:
		"__session=; Domain=sendou.ink; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Lax",
	signedWithOldSecret:
		"__Host-session=eyJ1c2VyIjo0Mn0%3D.P1M%2B%2B%2FQQg57RbfPO2kswy0Wvd3Ee9RrwfmhgYBIrCoo; Max-Age=31536000; Path=/; HttpOnly; Secure; SameSite=Lax",
	sidenavCollapsed:
		"sidenav=eyJjb2xsYXBzZWQiOnRydWV9.eD5hsuneEHAq3ofL6GtCIwCw1ozEHQvfh4z3qNpYKFo; Max-Age=34560000; Path=/; HttpOnly; Secure; SameSite=Lax",
	themeDark:
		"theme=eyJ0aGVtZSI6ImRhcmsifQ%3D%3D.faADHso6ZI%2BE9vgTFTQkwmhaxz1vlpA57Hz8qN%2BXEs4; Max-Age=34560000; Path=/; HttpOnly; SameSite=Lax",
	themeDestroy:
		"theme=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax",
	discordRefreshFlag:
		"discord_refresh=eyJ1c2VySWQiOjI3NCwicmV0dXJuVG8iOiIvdS9zZW5kb3U%2FdGFiPcOkIn0%3D.uHMaKHQrv9uZ8nISM%2FU3sTnDxIZalDHYWXeVar8kU7s; Max-Age=600; Path=/auth; HttpOnly; Secure; SameSite=Lax",
	discordRefreshFlagClear:
		"discord_refresh=; Max-Age=0; Path=/auth; HttpOnly; Secure; SameSite=Lax",
	languageFi: "i18n-site=ImZpIg%3D%3D; Max-Age=34560000; Path=/; SameSite=Lax",
	languageZh:
		"i18n-site=InpoLVRXIg%3D%3D; Max-Age=34560000; Path=/; SameSite=Lax",
} as const;

const authOptions = (secrets: string[]) =>
	({
		name: "__Host-session",
		sameSite: "lax",
		path: "/",
		httpOnly: true,
		secrets,
		secure: true,
		maxAge: ONE_YEAR_IN_SECONDS,
	}) satisfies CookieOptions & { name: string };

const authStorage = createCookieSessionStorage({
	cookie: authOptions([SECRET]),
});
const devStorage = createCookieSessionStorage({
	cookie: {
		name: "__session-5273",
		sameSite: "lax",
		path: "/",
		httpOnly: true,
		secrets: [SECRET],
		secure: false,
		maxAge: ONE_YEAR_IN_SECONDS,
	},
});
const legacyStorage = createCookieSessionStorage({
	cookie: {
		name: "__session",
		domain: "sendou.ink",
		sameSite: "lax",
		path: "/",
		httpOnly: true,
		secrets: [SECRET],
		secure: true,
	},
});
const sidenavStorage = createCookieSessionStorage({
	cookie: {
		name: "sidenav",
		secure: true,
		secrets: [SECRET],
		sameSite: "lax",
		path: "/",
		httpOnly: true,
		maxAge: TEN_YEARS_IN_SECONDS,
	},
});
const themeStorage = createCookieSessionStorage({
	cookie: {
		name: "theme",
		secure: false,
		secrets: [SECRET],
		sameSite: "lax",
		path: "/",
		httpOnly: true,
		maxAge: TEN_YEARS_IN_SECONDS,
	},
});
const discordRefreshCookie = createCookie("discord_refresh", {
	sameSite: "lax",
	path: "/auth",
	httpOnly: true,
	secrets: [SECRET],
	secure: true,
	maxAge: 600,
});
const languageCookie = createCookie("i18n-site", {
	sameSite: "lax",
	path: "/",
	maxAge: TEN_YEARS_IN_SECONDS,
});

describe("createCookieSessionStorage", () => {
	test.each([
		{
			why: "auth",
			storage: authStorage,
			data: { user: 274 },
			expected: REACT_ROUTER_SET_COOKIES.authUser,
		},
		{
			why: "auth while impersonating",
			storage: authStorage,
			data: { user: 274, impersonated_user: 2 },
			expected: REACT_ROUTER_SET_COOKIES.authImpersonating,
		},
		{
			why: "auth with unicode",
			storage: authStorage,
			data: { user: 1, note: UNICODE_NOTE },
			expected: REACT_ROUTER_SET_COOKIES.authUnicode,
		},
		{
			why: "dev server port",
			storage: devStorage,
			data: { user: 5 },
			expected: REACT_ROUTER_SET_COOKIES.devSession,
		},
		{
			why: "legacy domain cookie",
			storage: legacyStorage,
			data: { user: 1, impersonated_user: 2 },
			expected: REACT_ROUTER_SET_COOKIES.legacy,
		},
		{
			why: "sidenav",
			storage: sidenavStorage,
			data: { collapsed: true },
			expected: REACT_ROUTER_SET_COOKIES.sidenavCollapsed,
		},
		{
			why: "theme",
			storage: themeStorage,
			data: { theme: "dark" },
			expected: REACT_ROUTER_SET_COOKIES.themeDark,
		},
	])(
		"commits the same Set-Cookie as React Router ($why)",
		async ({ storage, data, expected }) => {
			const session = await storage.getSession();
			for (const [key, value] of Object.entries(data)) {
				session.set(key, value);
			}

			expect(await storage.commitSession(session)).toBe(expected);
		},
	);

	test.each([
		{
			why: "auth",
			storage: authStorage,
			options: undefined,
			expected: REACT_ROUTER_SET_COOKIES.authDestroy,
		},
		{
			why: "legacy domain cookie",
			storage: legacyStorage,
			options: undefined,
			expected: REACT_ROUTER_SET_COOKIES.legacyDestroy,
		},
		{
			why: "theme with maxAge 0",
			storage: themeStorage,
			options: { maxAge: 0 },
			expected: REACT_ROUTER_SET_COOKIES.themeDestroy,
		},
	])(
		"destroys with the same Set-Cookie as React Router ($why)",
		async ({ storage, options, expected }) => {
			expect(
				await storage.destroySession(await storage.getSession(), options),
			).toBe(expected);
		},
	);

	test.each([
		{
			why: "auth",
			storage: authStorage,
			setCookie: REACT_ROUTER_SET_COOKIES.authUser,
			data: { user: 274 },
		},
		{
			why: "auth while impersonating",
			storage: authStorage,
			setCookie: REACT_ROUTER_SET_COOKIES.authImpersonating,
			data: { user: 274, impersonated_user: 2 },
		},
		{
			why: "auth with unicode",
			storage: authStorage,
			setCookie: REACT_ROUTER_SET_COOKIES.authUnicode,
			data: { user: 1, note: UNICODE_NOTE },
		},
		{
			why: "legacy domain cookie",
			storage: legacyStorage,
			setCookie: REACT_ROUTER_SET_COOKIES.legacy,
			data: { user: 1, impersonated_user: 2 },
		},
		{
			why: "sidenav",
			storage: sidenavStorage,
			setCookie: REACT_ROUTER_SET_COOKIES.sidenavCollapsed,
			data: { collapsed: true },
		},
		{
			why: "theme",
			storage: themeStorage,
			setCookie: REACT_ROUTER_SET_COOKIES.themeDark,
			data: { theme: "dark" },
		},
	])(
		"reads a session React Router wrote ($why)",
		async ({ storage, setCookie, data }) => {
			const session = await storage.getSession(
				`other=1; ${toCookieHeader(setCookie)}; trailing=x`,
			);

			expect(session.data).toEqual(data);
		},
	);

	test("reads a cookie signed with an older secret", async () => {
		const rotatedStorage = createCookieSessionStorage({
			cookie: authOptions([SECRET, OLD_SECRET]),
		});

		const session = await rotatedStorage.getSession(
			toCookieHeader(REACT_ROUTER_SET_COOKIES.signedWithOldSecret),
		);

		expect(session.data).toEqual({ user: 42 });
	});

	test("signs with the first secret", async () => {
		const rotatedStorage = createCookieSessionStorage({
			cookie: authOptions([SECRET, OLD_SECRET]),
		});
		const session = await rotatedStorage.getSession();
		session.set("user", 274);

		expect(await rotatedStorage.commitSession(session)).toBe(
			REACT_ROUTER_SET_COOKIES.authUser,
		);
	});

	test.each([
		{
			why: "tampered value",
			header: toCookieHeader(REACT_ROUTER_SET_COOKIES.authUser).replace(
				"eyJ",
				"eyK",
			),
		},
		{
			why: "unknown secret",
			header: toCookieHeader(REACT_ROUTER_SET_COOKIES.signedWithOldSecret),
		},
		{ why: "no signature", header: "__Host-session=eyJ1c2VyIjoyNzR9" },
		{ why: "no cookie", header: "other=1" },
		{ why: "empty value", header: "__Host-session=" },
	])(
		"gives an empty session for an unreadable cookie ($why)",
		async ({ header }) => {
			const session = await authStorage.getSession(header);

			expect(session.data).toEqual({});
		},
	);

	test("reads the first of a repeated cookie", async () => {
		const session = await authStorage.getSession(
			`${toCookieHeader(REACT_ROUTER_SET_COOKIES.authUser)}; ${toCookieHeader(REACT_ROUTER_SET_COOKIES.authImpersonating)}`,
		);

		expect(session.data).toEqual({ user: 274 });
	});

	test("refuses to commit a session past the browser's cookie size limit", async () => {
		const session = await authStorage.getSession();
		session.set("blob", "x".repeat(5000));

		await expect(authStorage.commitSession(session)).rejects.toThrow(
			"Cookie length will exceed browser maximum. Length: 6809",
		);
	});

	test("a flashed value is gone once read", async () => {
		const session = await authStorage.getSession();
		session.flash("message", "hi");

		expect(session.get("message")).toBe("hi");
		expect(session.has("message")).toBe(false);
	});
});

describe("createCookie", () => {
	test.each([
		{
			why: "signed object",
			cookie: discordRefreshCookie,
			value: { userId: 274, returnTo: "/u/sendou?tab=ä" },
			options: undefined,
			expected: REACT_ROUTER_SET_COOKIES.discordRefreshFlag,
		},
		{
			why: "cleared",
			cookie: discordRefreshCookie,
			value: "",
			options: { maxAge: 0 },
			expected: REACT_ROUTER_SET_COOKIES.discordRefreshFlagClear,
		},
		{
			why: "unsigned",
			cookie: languageCookie,
			value: "fi",
			options: undefined,
			expected: REACT_ROUTER_SET_COOKIES.languageFi,
		},
		{
			why: "unsigned with dash",
			cookie: languageCookie,
			value: "zh-TW",
			options: undefined,
			expected: REACT_ROUTER_SET_COOKIES.languageZh,
		},
	])(
		"serializes the same Set-Cookie as React Router ($why)",
		async ({ cookie, value, options, expected }) => {
			expect(await cookie.serialize(value, options)).toBe(expected);
		},
	);

	test.each([
		{
			why: "signed object",
			cookie: discordRefreshCookie,
			header: toCookieHeader(REACT_ROUTER_SET_COOKIES.discordRefreshFlag),
			expected: { userId: 274, returnTo: "/u/sendou?tab=ä" },
		},
		{
			why: "cleared",
			cookie: discordRefreshCookie,
			header: toCookieHeader(REACT_ROUTER_SET_COOKIES.discordRefreshFlagClear),
			expected: "",
		},
		{
			why: "unsigned",
			cookie: languageCookie,
			header: "i18n-site=ImZpIg%3D%3D",
			expected: "fi",
		},
		{
			why: "not base64 JSON",
			cookie: languageCookie,
			header: "i18n-site=notbase64!!",
			expected: {},
		},
		{
			why: "absent",
			cookie: discordRefreshCookie,
			header: "a=b",
			expected: null,
		},
		{
			why: "no header",
			cookie: discordRefreshCookie,
			header: null,
			expected: null,
		},
	])(
		"parses as React Router did ($why)",
		async ({ cookie, header, expected }) => {
			expect(await cookie.parse(header)).toEqual(expected);
		},
	);
});

function toCookieHeader(setCookie: string) {
	return setCookie.split(";")[0];
}
