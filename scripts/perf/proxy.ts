/**
 * HTTP/2 + TLS reverse proxy that compresses like Cloudflare in front of each app, so client metrics see
 * production-like delivery: brotli 11 for `/assets/*` (compressed once, then served from memory) and
 * streamed brotli 4 for documents, data and other text. Upstreams are asked for identity encoding, so
 * both apps' bytes go through the same compressor whatever their own server does.
 *
 * node scripts/perf/proxy.ts <certDir> <listenPort>:<upstreamPort> [...]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import http2 from "node:http2";
import path from "node:path";
import zlib from "node:zlib";

const HOP_BY_HOP_HEADERS = new Set([
	"connection",
	"keep-alive",
	"transfer-encoding",
	"upgrade",
	"proxy-connection",
	"content-length",
	"content-encoding",
]);
const COMPRESSIBLE_TYPE = /text|javascript|json|svg|xml|x-component|seroval/;

const [certDir, ...pairs] = process.argv.slice(2);
const { key, cert } = ensureCertificate(certDir);
const upstreamAgent = new http.Agent({ keepAlive: true, maxSockets: 64 });

for (const pair of pairs) {
	const [listenPort, upstreamPort] = pair.split(":").map(Number);
	const assetCache = new Map<
		string,
		{ status: number; headers: http.OutgoingHttpHeaders; body: Buffer }
	>();
	const server = http2.createSecureServer({ key, cert, allowHTTP1: true });
	server.on("request", (req, res) =>
		proxy(req, res, listenPort, upstreamPort, assetCache),
	);
	server.listen(listenPort, "127.0.0.1");
}
// biome-ignore lint/suspicious/noConsole: readiness line read by the harness
console.log("proxy ready");

function proxy(
	req: http2.Http2ServerRequest,
	res: http2.Http2ServerResponse,
	listenPort: number,
	upstreamPort: number,
	assetCache: Map<
		string,
		{ status: number; headers: http.OutgoingHttpHeaders; body: Buffer }
	>,
) {
	const url = req.url;
	const acceptsBrotli = String(req.headers["accept-encoding"] ?? "").includes(
		"br",
	);
	const cached = assetCache.get(url);
	if (cached && acceptsBrotli) {
		res.writeHead(cached.status, cached.headers);
		res.end(cached.body);
		return;
	}

	const headers: http.OutgoingHttpHeaders = {};
	for (const [name, value] of Object.entries(req.headers)) {
		if (name.startsWith(":") || name === "accept-encoding") continue;
		headers[name] = value;
	}
	headers.host = `localhost:${listenPort}`;
	headers["x-forwarded-proto"] = "https";
	headers["accept-encoding"] = "identity";

	const upstream = http.request(
		{
			host: "127.0.0.1",
			port: upstreamPort,
			method: req.method,
			path: url,
			headers,
			agent: upstreamAgent,
		},
		(upstreamRes) => {
			const outHeaders: http.OutgoingHttpHeaders = {};
			for (const [name, value] of Object.entries(upstreamRes.headers)) {
				if (!HOP_BY_HOP_HEADERS.has(name)) outHeaders[name] = value;
			}
			const type = String(upstreamRes.headers["content-type"] ?? "");
			const compressible =
				acceptsBrotli &&
				COMPRESSIBLE_TYPE.test(type) &&
				!type.includes("event-stream") &&
				!upstreamRes.headers["content-encoding"];
			const status = upstreamRes.statusCode ?? 502;

			if (!compressible) {
				if (upstreamRes.headers["content-encoding"]) {
					outHeaders["content-encoding"] =
						upstreamRes.headers["content-encoding"];
				}
				res.writeHead(status, outHeaders);
				upstreamRes.pipe(res);
				return;
			}

			outHeaders["content-encoding"] = "br";
			if (url.startsWith("/assets/") && status === 200) {
				const chunks: Buffer[] = [];
				upstreamRes.on("data", (chunk: Buffer) => chunks.push(chunk));
				upstreamRes.on("end", () => {
					zlib.brotliCompress(
						Buffer.concat(chunks),
						{ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } },
						(error, body) => {
							if (error) {
								res.destroy(error);
								return;
							}
							assetCache.set(url, { status, headers: outHeaders, body });
							res.writeHead(status, outHeaders);
							res.end(body);
						},
					);
				});
				return;
			}

			res.writeHead(status, outHeaders);
			upstreamRes
				.pipe(
					zlib.createBrotliCompress({
						flush: zlib.constants.BROTLI_OPERATION_FLUSH,
						params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
					}),
				)
				.pipe(res);
		},
	);
	upstream.on("error", () => res.destroy());
	res.on("close", () => upstream.destroy());
	req.pipe(upstream);
}

function ensureCertificate(dir: string) {
	const keyFile = path.join(dir, "key.pem");
	const certFile = path.join(dir, "cert.pem");
	if (!fs.existsSync(keyFile) || !fs.existsSync(certFile)) {
		fs.mkdirSync(dir, { recursive: true });
		execFileSync(
			"openssl",
			[
				"req",
				"-x509",
				"-newkey",
				"rsa:2048",
				"-nodes",
				"-keyout",
				keyFile,
				"-out",
				certFile,
				"-days",
				"365",
				"-subj",
				"/CN=localhost",
			],
			{ stdio: "ignore" },
		);
	}

	return { key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) };
}
