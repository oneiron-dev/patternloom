import { join } from "node:path";

const dir = import.meta.dir;
const file = (name: string) => Bun.file(join(dir, name));

// One self-contained artifact. A phone browser or a WebView can load the
// same file, including all four skies and the Latin font subsets, offline.
async function studio() {
  const result = await Bun.build({
    entrypoints: [join(dir, "studio.ts")],
    format: "iife",
    target: "browser",
    minify: true,
  });
  if (!result.success) throw new AggregateError(result.logs, "Studio build failed");
  const script = await result.outputs[0].text();
  let html = (await file("index.html").text())
    .replace("/* stylesheet */", () => fileCSS)
    .replace("/* application */", () => script.replaceAll("</script", "<\\/script"));
  for (const path of new Set(html.match(/assets\/[\w./-]+\.(?:webp|woff2)/g))) {
    const asset = file(path);
    const mime = path.endsWith(".webp") ? "image/webp" : "font/woff2";
    html = html.replaceAll(
      path,
      `data:${mime};base64,${Buffer.from(await asset.arrayBuffer()).toString("base64")}`,
    );
  }
  const notices = await Promise.all(
    [
      "../../LICENSE",
      "assets/fonts/klee-one-OFL.txt",
      "assets/fonts/shippori-mincho-b1-OFL.txt",
      "assets/fonts/zen-kaku-gothic-new-OFL.txt",
    ].map((name) => file(name).text()),
  );
  // The same licensing information travels with downloads of the single file.
  return html.replace(
    "</body>",
    () =>
      `<template id="licenses"><pre>${notices.join("\n").replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</pre></template>\n</body>`,
  );
}

const fileCSS = await file("studio.css").text();
const html = await studio();
if (process.argv.includes("--build")) {
  await Bun.write("build/studio/index.html", html);
  console.log("Wrote build/studio/index.html");
} else {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: Number(process.env.PORT ?? 4173),
    fetch(req) {
      if (new URL(req.url).pathname !== "/") return new Response(null, { status: 404 });
      return new Response(html, {
        headers: { "content-type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      });
    },
  });
  console.log(`Patternloom Studio at ${server.url}`);
}
