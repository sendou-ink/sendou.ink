const config = {
	tags: ["-lintignore"],
	ignoreBinaries: ["ffmpeg", "ffprobe", "yt-dlp", "diff", "openssl"],
	ignoreDependencies: [
		// the dev server's diagnostics endpoint, picked up by the Solid Vite plugin
		"@solidjs/diagnostics",
	],
	astro: {
		config: ["docs/site/astro.config.ts"],
		entry: [
			"docs/site/src/content.config.ts",
			"docs/site/src/pages/**/*.astro",
			"docs/site/src/content/**/*.mdx",
			// referenced by path from astro.config.ts
			"docs/site/src/components/MarkdownContent.astro",
			"docs/site/src/components/SocialIcons.astro",
			"docs/site/src/styles/theme.css",
		],
	},
	// a `!` suffix marks the pattern as production, see https://knip.dev/features/production-mode
	entry: [
		"app/features/*/routes/**/*.{ts,tsx}!",
		// the app's entries, named in vite.config.ts
		"app/{App,Document,client-setup,middleware.server,server-setup.server,server-render-setup.server}.{ts,tsx}!",
		"app/modules/server-functions/server-functions-setup.server.ts!",
		"migrations/**/*.ts!",
		"scripts/**/*.{js,cjs,mjs,jsx,ts,cts,mts,tsx}!",
		// runs the e2e suite (also excluded from the production project below)
		"!scripts/living-docs/capture.ts!",
		// measures repository reads, which shouldn't count as their production use
		"!scripts/benchmark-db.ts!",
		"!scripts/benchmark-db/**!",
		".claude/skills/*/scripts/*.mjs",
		"public/sw-2.js!",
		// swapped in by vite.config.ts for production builds
		"app/features/dev-tools/dev-tools-server-hooks.stub.ts!",
	],
	project: [
		"**/*.{js,mjs,cjs,jsx,ts,tsx,mts,cts,css,astro,mdx}!",
		// test code, test & dev data and build tooling
		"!e2e/**!",
		"!.claude/**!",
		"!**/tests/**!",
		"!**/*test-utils.ts!",
		"!app/{test-setup,browser-test-setup}.ts!",
		"!app/utils/Test.ts!",
		"!app/db/seed/**!",
		"!app/db/reset.ts!",
		"!scripts/living-docs/capture.ts!",
		"!scripts/benchmark-db.ts!",
		"!scripts/benchmark-db/**!",
		"!vite-css-plugins.ts!",
		"!vite-file-routes.ts!",
		"!vite-i18n-plugin.ts!",
		"!vite-temporal-polyfill-plugin.ts!",
		"!app/utils/test-render.tsx!",
		"!docs/site/src/plugins/**!",
		// linked from html fixtures, which knip doesn't read
		"!.claude/skills/*/selftest/**",
	],
	compilers: {
		// finds classes without a use, as unused members of an enum (the type check finds uses without a class)
		css: (text: string, path: string) => {
			if (!path.endsWith(".module.css")) {
				return "";
			}
			// Match classes that start a selector (not compound classes like .foo.bar)
			// Negative lookbehind ensures . is not preceded by word chars or ]
			const classNames = [
				...text.matchAll(/(?<![a-zA-Z\d_\]])\.([a-zA-Z_][\w]*)(?=\s*[,{:])/g),
			];
			const uniqueClasses = [...new Set(classNames.map((match) => match[1]))];
			const enumMembers = uniqueClasses.map((name) => `  ${name} = '',`);
			return `enum styles {\n${enumMembers.join("\n")}\n}\nexport default styles;`;
		},
	},
};

export default config;
