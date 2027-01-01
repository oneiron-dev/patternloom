import { strict as assert } from "node:assert";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";

// Exercise exactly what a consuming game or app installs, without access to src.
const app = await mkdtemp(join(tmpdir(), "patternloom-"));
try {
  await $`bun pm pack --ignore-scripts --quiet --filename ${join(app, "local.tgz")}`;
  await Bun.write(
    join(app, "package.json"),
    JSON.stringify({
      type: "module",
      dependencies: { patternloom: "file:./local.tgz" },
    }),
  );
  await $`bun install --offline --ignore-scripts --silent`.cwd(app);

  const mobile = `
    import { parse, MiniParseError } from "patternloom";
    import { createTransport, renderEvents } from "patternloom/events";
    import { parseProject, presets, stringifyProject, score } from "patternloom/project";

    const p = parse("jump ~ land ~");
    if (createTransport(p).advanceTo(2)[1].time !== 1) throw Error("Timing mismatch");
    const song = parseProject(stringifyProject(presets[0]));
    if (!score(song.tracks[0], 0).length) throw Error("Empty score");
    let handled = false;
    try { renderEvents("["); } catch (e) { handled = e instanceof MiniParseError; }
    if (!handled) throw Error("Shared error type lost");
  `;
  await Bun.write(join(app, "mobile.ts"), mobile);
  await Bun.write(
    join(app, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        module: "NodeNext",
        target: "ES2022",
        strict: true,
        noEmit: true,
        types: [],
        lib: ["ES2022"],
      },
    }),
  );
  await $`tsc -p ${app}`;
  await $`node --input-type=module -e ${mobile}`.cwd(app);
  const schema =
    await $`node -e 'console.log(JSON.stringify(require("patternloom/project/v1.schema.json")))' `
      .cwd(app)
      .json();
  assert.equal(schema.properties.version.const, 1);
  const browser = `
    import { Engine, synths } from "patternloom/audio";
    if (new Engine().position() !== 0 || typeof synths.Bells !== "function") throw Error("Audio import");
  `;
  await Bun.write(join(app, "browser.ts"), browser);
  await $`tsc -p ${app} --lib ES2022,DOM`;
  await $`node --input-type=module -e ${browser}`.cwd(app);
  const result = await $`node node_modules/.bin/patternloom events 'jump ~ land ~'`.cwd(app).json();
  assert.equal(result.events[1].value, "land");
  console.log("Packed ESM imports, mobile and browser types, and JSON CLI passed.");
} finally {
  await rm(app, { recursive: true, force: true });
}
