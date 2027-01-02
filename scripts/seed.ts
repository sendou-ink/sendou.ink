import { seed } from "~/db/seed";

const startedAt = performance.now();

await seed();

// biome-ignore lint/suspicious/noConsole: CLI script output
console.log(
	`Seeded in ${((performance.now() - startedAt) / 1000).toFixed(1)}s`,
);
