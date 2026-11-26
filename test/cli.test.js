const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { spawn } = require("node:child_process");

const cliPath = path.join(__dirname, "..", "cli.js");

async function runWithServer(t, responses, extraArgs = [], setup = () => {}, options = {}) {
  const projectDir = fs.mkdtempSync(path.join(os.tmpdir(), "cortex-test-"));
  t.after(() => fs.rmSync(projectDir, { recursive: true, force: true }));
  setup(projectDir);
  let requestCount = 0;
  const server = http.createServer((_req, res) => {
    const response = responses[Math.min(requestCount++, responses.length - 1)];
    if (typeof response === "function") return response(res);
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    for (const chunk of response) res.write(`data: ${JSON.stringify(chunk)}\n\n`);
    res.end("data: [DONE]\n\n");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());

  const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;
  const promptArgs = options.input === undefined ? ["test prompt"] : [];
  const child = spawn(process.execPath, [cliPath, "--dir", projectDir, ...extraArgs, ...promptArgs], {
    env: { ...process.env, OPENAI_BASE_URL: baseUrl, OPENAI_API_KEY: "test-key", OPENAI_MODEL: "test-model", ...options.env },
    stdio: [options.input === undefined ? "ignore" : "pipe", "pipe", "pipe"]
  });
  if (options.input !== undefined) child.stdin.end(options.input);
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.stderr.on("data", (chunk) => { output += chunk; });
  const timeout = setTimeout(() => child.kill(), 10000);
  const exitCode = await new Promise((resolve) => child.on("close", resolve));
  clearTimeout(timeout);
  return { projectDir, output, exitCode, requestCount };
}

function textResponse(content) {
  return [{ choices: [{ delta: { content } }] }];
}

function toolResponse(name, args) {
  return [{ choices: [{ delta: { tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name, arguments: JSON.stringify(args) } }] } }] }];
}

test("JSON shown in a chat reply is never executed", async (t) => {
  const message = 'Example: ```json\n{"tool":"write_file","args":{"path":"unsafe.txt","content":"bad"}}\n```';
  const run = await runWithServer(t, [textResponse(message)], ["--auto-approve"]);
  assert.equal(run.exitCode, 0, run.output);
  assert.equal(run.requestCount, 1);
  assert.equal(fs.existsSync(path.join(run.projectDir, "unsafe.txt")), false);
  assert.match(run.output, /Example:/);
});

test("noninteractive file changes require explicit auto approval", async (t) => {
  const responses = [toolResponse("write_file", { path: "result.txt", content: "ok" }), textResponse("Done")];
  const denied = await runWithServer(t, responses);
  assert.equal(denied.exitCode, 0, denied.output);
  assert.equal(fs.existsSync(path.join(denied.projectDir, "result.txt")), false);
  assert.match(denied.output, /requires confirmation/);

  const allowed = await runWithServer(t, responses, ["--auto-approve"]);
  assert.equal(allowed.exitCode, 0, allowed.output);
  assert.equal(fs.readFileSync(path.join(allowed.projectDir, "result.txt"), "utf8"), "ok");
});

test("a dropped stream does not execute a partial tool call", async (t) => {
  const droppedStream = (res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: "write_file", arguments: '{"path":"partial.txt","content":"bad"}' } }] } }] })}\n\n`);
    setTimeout(() => res.destroy(), 10);
  };
  const run = await runWithServer(t, [droppedStream], ["--auto-approve"]);
  assert.equal(run.exitCode, 1, run.output);
  assert.equal(fs.existsSync(path.join(run.projectDir, "partial.txt")), false);
  assert.match(run.output, /Stream Error/);
});

test("a clean close without a completion marker still leaves tool calls unexecuted", async (t) => {
  const incomplete = (res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const chunk = toolResponse("write_file", { path: "unfinished.txt", content: "example" })[0];
    res.end(`data:${JSON.stringify(chunk)}\r\n\r\n`);
  };
  const run = await runWithServer(t, [incomplete], ["--auto-approve"]);
  assert.equal(run.exitCode, 1, run.output);
  assert.match(run.output, /closed the stream before finishing/);
  assert.equal(fs.existsSync(path.join(run.projectDir, "unfinished.txt")), false);
});

test("a JSON chat reply is displayed and its reported usage is saved", async (t) => {
  const reply = (res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      choices: [{ message: { role: "assistant", content: "Reply from JSON" } }],
      usage: { total_tokens: 12 }
    }));
  };
  const run = await runWithServer(t, [reply]);
  assert.equal(run.exitCode, 0, run.output);
  assert.match(run.output, /Reply from JSON/);
  const sessions = path.join(run.projectDir, ".session");
  const latest = JSON.parse(fs.readFileSync(path.join(sessions, "latest.json"), "utf8"));
  const saved = JSON.parse(fs.readFileSync(path.join(sessions, `${latest.id}.json`), "utf8"));
  assert.equal(saved.usage.reportedTokens, 12);
  assert.equal(saved.history.at(-1).content, "Reply from JSON");
});

test("doctor distinguishes an invalid response from a model missing in a valid list", async (t) => {
  const invalid = await runWithServer(t, [(res) => res.end("<html>Welcome</html>")], ["--doctor"]);
  assert.equal(invalid.exitCode, 1, invalid.output);
  assert.match(invalid.output, /Could not read the model list/);

  const valid = await runWithServer(t, [(res) => res.end(JSON.stringify({ data: [{ id: "available-model" }] }))], ["--doctor"]);
  assert.equal(valid.exitCode, 0, valid.output);
  assert.match(valid.output, /did not list "test-model"/);
  assert.match(valid.output, /Listed models include available-model/);
});

test("an ambiguous edit leaves the file unchanged", async (t) => {
  const responses = [
    toolResponse("write_file", { path: "same.txt", content: "repeat\nrepeat\n" }),
    toolResponse("edit_file", { path: "same.txt", target: "repeat", replacement: "changed" }),
    textResponse("Done")
  ];
  const run = await runWithServer(t, responses, ["--auto-approve"]);
  assert.equal(run.exitCode, 0, run.output);
  assert.equal(fs.readFileSync(path.join(run.projectDir, "same.txt"), "utf8"), "repeat\nrepeat\n");
  assert.match(run.output, /occurs more than once/);
});

test("sensitive reads require confirmation and project root cannot be deleted", async (t) => {
  const secret = "SENTINEL_SECRET=hidden-value\n";
  const read = await runWithServer(t, [
    toolResponse("read_file", { path: ".env" }), textResponse("Done")
  ], [], (dir) => fs.writeFileSync(path.join(dir, ".env"), secret));
  assert.equal(read.exitCode, 0, read.output);
  assert.match(read.output, /requires confirmation/);
  assert.doesNotMatch(read.output, /hidden-value/);

  const deletion = await runWithServer(t, [
    toolResponse("delete_file", { path: "." }), textResponse("Done")
  ], ["--auto-approve"]);
  assert.equal(deletion.exitCode, 0, deletion.output);
  assert.equal(fs.existsSync(deletion.projectDir), true);
  assert.match(deletion.output, /Refusing to delete the active project/);
});

test("project scan omits environment secrets", async (t) => {
  const projectDir = fs.mkdtempSync(path.join(os.tmpdir(), "cortex-scan-test-"));
  t.after(() => fs.rmSync(projectDir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(projectDir, ".env"), "SENTINEL_SECRET=hidden-value\n");
  fs.writeFileSync(path.join(projectDir, "app.js"), "console.log('hello');\n");
  const child = spawn(process.execPath, [cliPath, "--dir", projectDir, "--scan"], {
    env: { ...process.env, OPENAI_API_KEY: "test-key" }, stdio: "ignore"
  });
  const exitCode = await new Promise((resolve) => child.on("close", resolve));
  assert.equal(exitCode, 0);
  const report = fs.readFileSync(path.join(projectDir, "information.md"), "utf8");
  assert.doesNotMatch(report, /SENTINEL_SECRET|hidden-value|\.env/);
});

test("read-only info command does not create session files", async (t) => {
  const projectDir = fs.mkdtempSync(path.join(os.tmpdir(), "cortex-info-test-"));
  t.after(() => fs.rmSync(projectDir, { recursive: true, force: true }));
  const child = spawn(process.execPath, [cliPath, "--dir", projectDir, "--info"], {
    env: { ...process.env, OPENAI_API_KEY: "test-key" }, stdio: "ignore"
  });
  const exitCode = await new Promise((resolve) => child.on("close", resolve));
  assert.equal(exitCode, 0);
  assert.equal(fs.existsSync(path.join(projectDir, ".session")), false);
});

function getSavedHistory(projectDir) {
  const sessionDir = path.join(projectDir, ".session");
  const latest = JSON.parse(fs.readFileSync(path.join(sessionDir, "latest.json"), "utf8"));
  return JSON.parse(fs.readFileSync(path.join(sessionDir, `${latest.id}.json`), "utf8")).history;
}

test("structured tool calls cover file operations, search and shell output", async (t) => {
  const run = await runWithServer(t, [
    toolResponse("write_file", { path: "work/notes.txt", content: "first\n" }),
    toolResponse("append_file", { path: "work/notes.txt", content: "second\n" }),
    toolResponse("edit_file", { path: "work/notes.txt", target: "second", replacement: "updated" }),
    toolResponse("read_file", { path: "work/notes.txt", start_line: 2, end_line: 2 }),
    toolResponse("list_directory", { path: "work" }),
    toolResponse("search_files", { path: "work", file_pattern: "*.txt", pattern: "updated" }),
    toolResponse("run_command", { command: 'node -p "1+2"', cwd: "work" }),
    toolResponse("run_command", { command: 'node -e "process.exit(7)"', cwd: "work" }),
    toolResponse("delete_file", { path: "work/notes.txt" }),
    textResponse("Tools complete")
  ], ["--auto-approve"], (dir) => {
    fs.mkdirSync(path.join(dir, "work"));
    fs.writeFileSync(path.join(dir, "work", "other.txt.js"), "updated");
  });
  assert.equal(run.exitCode, 0, run.output);
  const results = getSavedHistory(run.projectDir).filter((entry) => entry.role === "tool").map((entry) => JSON.parse(entry.content));
  assert.equal(results.length, 9);
  assert.ok(results.filter((_, index) => index !== 7).every((result) => result.success), JSON.stringify(results));
  assert.match(results[3].content, /2 \| updated/);
  assert.match(results[4].items, /notes\.txt/);
  assert.equal(results[5].total_matches, 1);
  assert.equal(results[6].stdout.trim(), "3");
  assert.equal(results[7].success, false);
  assert.equal(results[7].exit_code, 7);
  assert.equal(fs.existsSync(path.join(run.projectDir, "work", "notes.txt")), false);
});

test("piped slash commands wait for the reply at EOF and keep the transcript", async (t) => {
  const run = await runWithServer(t, [textResponse("Queued reply")], [], () => {}, {
    input: "/help\n/rename release smoke\n/permissions invalid\n/multiline\nLine one\nLine two\n/submit\n/tokens\n/sessions\n"
  });
  assert.equal(run.exitCode, 0, run.output);
  assert.match(run.output, /Usage: \/permissions auto \| confirm/);
  assert.match(run.output, /Queued reply/);
  assert.match(run.output, /Messages in Context:\s+2/);
  assert.match(run.output, /release-smoke/);
  assert.deepEqual(getSavedHistory(run.projectDir).slice(1).map((message) => message.content), ["Line one\nLine two", "Queued reply"]);
});

test("a stalled model request exits at the configured timeout", async (t) => {
  const run = await runWithServer(t, [() => {}], [], () => {}, { env: { OPENAI_TIMEOUT_MS: "125", MAX_RETRIES: "0" } });
  assert.equal(run.exitCode, 1, run.output);
  assert.match(run.output, /Chat request timed out/);
});

test("compaction waits for the provider and saves the summary before the next prompt", async (t) => {
  const summary = (res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: "Retain the decision" } }] }));
  };
  const run = await runWithServer(t, [
    textResponse("First reply"), textResponse("Second reply"), summary, textResponse("After compact")
  ], [], () => {}, { input: "One\nTwo\n/compact\nThree\n" });
  assert.equal(run.exitCode, 0, run.output);
  assert.match(run.output, /Context compacted successfully/);
  const history = getSavedHistory(run.projectDir);
  assert.match(history[1].content, /Retain the decision/);
  assert.equal(history.at(-1).content, "After compact");
});

test("local navigation, settings and explicit saving work without a chat request", async (t) => {
  const run = await runWithServer(t, [textResponse("unused")], [], (dir) => {
    fs.mkdirSync(path.join(dir, "nested"));
    fs.writeFileSync(path.join(dir, "nested", "notes.md"), "Local navigation fixture\n");
  }, {
    input: '/cd "nested"\n/pwd\n/ls\n/read "notes.md"\n/init\n/memory\n/model fixture-model\n/effort low\n/turns 4\n/diff off\n/save\n/session-id\n'
  });
  assert.equal(run.exitCode, 0, run.output);
  assert.equal(run.requestCount, 0);
  assert.match(run.output, /Local navigation fixture/);
  assert.match(run.output, /# nested project guide/);
  assert.match(run.output, /fixture-model/);
  assert.match(run.output, /Visual diffs disabled/);
  assert.deepEqual(getSavedHistory(path.join(run.projectDir, "nested")).map((message) => message.role), ["system"]);
});
