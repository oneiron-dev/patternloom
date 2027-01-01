import { expect, test } from "bun:test";

async function run(args: string[], input = "") {
  const child = Bun.spawn(
    [process.execPath, "run", `${import.meta.dir}/../bin/patternloom.ts`, ...args],
    {
      stdin: new TextEncoder().encode(input),
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { code, stdout, stderr };
}

test("lint reads multi-line stdin and reports structured errors without stacks", async () => {
  const good = await run(["lint"], "a b\nc d");
  expect(good.code).toBe(0);
  expect(JSON.parse(good.stdout)).toEqual({ ok: true, issues: [] });
  const bad = await run(["lint"], "bd\nsd@0");
  expect(bad.code).toBe(1);
  expect(bad.stderr).toBe("");
  expect(JSON.parse(bad.stdout)).toMatchObject({
    ok: false,
    issues: [{ code: "E_WEIGHT_POSITIVE", position: { line: 2, column: 4 } }],
  });
});

test("warnings are successful unless strict mode promotes them", async () => {
  const result = await run(["lint", "[]"]);
  expect(result.code).toBe(0);
  expect(JSON.parse(result.stdout).issues[0].severity).toBe("warning");
  const strict = await run(["events", "--strict", "[]"]);
  expect(strict.code).toBe(1);
  expect(JSON.parse(strict.stdout).issues[0].severity).toBe("error");
});

test("events emits exact onsets and elapsed seconds for a selected window", async () => {
  const result = await run([
    "events",
    "--begin",
    "-.5",
    "-2 4",
    "--end",
    ".5",
    "--bpm",
    "90",
    "--beats-per-cycle",
    "3",
  ]);
  expect(result.code).toBe(0);
  expect(result.stderr).toBe("");
  expect(JSON.parse(result.stdout)).toEqual({
    ok: true,
    issues: [],
    events: [
      { value: 4, begin: "-1/2", end: "0/1", time: 0, duration: 1 },
      { value: -2, begin: "0/1", end: "1/2", time: 1, duration: 1 },
    ],
  });
  const rest = await run(["events", "-"], "bd");
  expect(JSON.parse(rest.stdout).events).toEqual([]);
  const piped = await run(["events"], "bd:3 ~\n");
  expect(JSON.parse(piped.stdout).events[0].value).toEqual({ name: "bd", index: 3 });
});

test("agents can query exact thirds and pass leading dashes literally", async () => {
  const cuts = await run(["events", "a b c", "--begin", "1/3", "--end", "2/3"]);
  expect(JSON.parse(cuts.stdout).events).toEqual([
    { value: "b", begin: "1/3", end: "2/3", time: 0, duration: 2 / 3 },
  ]);
  const dashes = await run(["events", "--", "--1"]);
  expect(JSON.parse(dashes.stdout).events[0].value).toBe(-1);
});

test("misuse produces JSON on stderr and help is discoverable", async () => {
  for (const args of [
    ["bad"],
    ["events", "a", "b"],
    ["events", "--unknown"],
    ["events", "--bpm"],
    ["events", "a", "--bpm", "0"],
    ["events", "a", "--begin", "oops"],
    ["events", "a", "--end", "1/0"],
    ["events", "a", "--begin", "0", "--begin", "1"],
  ]) {
    const result = await run(args);
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(JSON.parse(result.stderr)).toEqual({ ok: false, error: expect.any(String) });
  }
  const help = await run(["--help"]);
  expect(help.code).toBe(0);
  expect(help.stdout).toContain("patternloom events");
});
