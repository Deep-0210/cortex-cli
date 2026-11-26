#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════
 *  ● Cortex CLI (Autonomous Coding & Machine Assistant)
 *  Autonomous AI Software Engineering Agent — Built for FreeLLMAPI
 * ══════════════════════════════════════════════════════════════
 *  - Native Machine Tools: read_file, write_file, edit_file,
 *    append_file, list_directory, search_files, run_command, delete_file
 *  - Automatic Project Memory: reads & respects cortex.md / information.md
 *  - Interactive TUI: Warm amber palette, rounded cards,
 *    visual diffs, collapsible thinking traces, live markdown streaming
 *  - Interactive Tool Confirmation & Auto-Approve Modes
 *  - Slash Commands: /help, /init, /in, /compact, /memory, /doctor,
 *    /tokens, /model, /effort, /git, /permissions, /clear, /exit
 *  - Intelligent Paste & Multiline Input Buffering
 * ══════════════════════════════════════════════════════════════
 */

const fs = require("fs");
const os = require("node:os");
const path = require("path");
const readline = require("readline");
const { execFile, execFileSync } = require("child_process");
const { randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const { analyzeProjectForInit, generateProjectGuide, isPrivateFile } = require("./project-init");
const { version: VERSION } = require("./package.json");

// ─────────────────────────────────────────────────────────────
// 1. Brand Styling & Theme (Cortex CLI Aesthetic)
// ─────────────────────────────────────────────────────────────
const THEME = {
  // Cortex signature warm terracotta / coral / amber
  brand: "\x1b[38;2;217;119;87m",
  brandBright: "\x1b[38;2;240;143;110m",
  brandBg: "\x1b[48;2;217;119;87m\x1b[38;2;20;20;20m",
  dim: "\x1b[38;2;130;130;130m",
  dimmer: "\x1b[38;2;85;85;85m",
  success: "\x1b[38;2;76;175;80m",
  green: "\x1b[38;2;76;175;80m",
  error: "\x1b[38;2;244;67;54m",
  warning: "\x1b[38;2;255;167;38m",
  cyan: "\x1b[38;2;77;208;225m",
  magenta: "\x1b[38;2;186;104;200m",
  blue: "\x1b[38;2;100;181;246m",
  white: "\x1b[38;2;240;240;240m",
  bold: "\x1b[1m",
  italic: "\x1b[3m",
  underline: "\x1b[4m",
  reset: "\x1b[0m"
};

function getTermWidth() {
  return Math.min(process.stdout.columns || 80, 100);
}

function truncateText(str, max = 500) {
  if (!str) return "";
  if (str.length <= max) return str;
  return str.slice(0, max) + `\n... [Truncated ${str.length - max} characters]`;
}

// ─────────────────────────────────────────────────────────────
// 2. Environment & Configuration Loader
// ─────────────────────────────────────────────────────────────
function loadEnvironmentConfig() {
  const config = {
    apiKey: process.env.OPENAI_API_KEY || null,
    baseUrl: process.env.OPENAI_BASE_URL || null,
    model: process.env.OPENAI_MODEL || null,
    effort: process.env.OPENAI_EFFORT || process.env.REASONING_EFFORT || null,
    maxTurns: process.env.MAX_TURNS || process.env.MAX_TOOL_ITERATIONS || null,
    maxRetries: process.env.MAX_RETRIES ?? null,
    requestTimeout: process.env.OPENAI_TIMEOUT_MS ?? null,
    workingDir: process.env.WORKING_DIR || process.env.PROJECT_DIR || null
  };

  if (config.workingDir) {
    config.workingDir = path.resolve(process.cwd(), config.workingDir);
  }

  // Search for .env file in current directory or ancestors
  let currentDir = process.cwd();
  let envFile = null;
  while (currentDir) {
    const candidate = path.join(currentDir, ".env");
    if (fs.existsSync(candidate)) {
      envFile = candidate;
      break;
    }
    const parent = path.dirname(currentDir);
    if (parent === currentDir) break;
    currentDir = parent;
  }

  if (!envFile && fs.existsSync(path.join(__dirname, ".env"))) {
    envFile = path.join(__dirname, ".env");
  }

  if (envFile) {
    try {
      const content = fs.readFileSync(envFile, "utf8");
      const lines = content.split(/\r?\n/);
      const values = new Map();
      for (const line of lines) {
        const match = line.trim().match(/^(?:\$env:|export\s+)?([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/i);
        if (!match) continue;
        const quoted = match[2].match(/^(["'])(.*?)\1\s*(?:#.*)?$/);
        const value = quoted ? quoted[2] : match[2].replace(/\s+#.*$/, "").trim();
        values.set(match[1].toUpperCase(), value);
      }
      config.apiKey ||= values.get("OPENAI_API_KEY");
      config.baseUrl ||= values.get("OPENAI_BASE_URL");
      const port = values.get("PORT");
      if (!config.baseUrl && port) config.baseUrl = `http://localhost:${port}/v1`;
      config.model ||= values.get("OPENAI_MODEL");
      config.effort ||= values.get("OPENAI_EFFORT") || values.get("REASONING_EFFORT");
      config.maxTurns ||= values.get("MAX_TURNS") || values.get("MAX_TOOL_ITERATIONS");
      config.maxRetries ??= values.get("MAX_RETRIES");
      config.requestTimeout ??= values.get("OPENAI_TIMEOUT_MS");
      const project = values.get("WORKING_DIR") || values.get("PROJECT_DIR");
      if (!config.workingDir && project) config.workingDir = path.resolve(path.dirname(envFile), project);
    } catch {}
  }

  // Fallback defaults
  if (!config.baseUrl) config.baseUrl = "http://localhost:3001/v1";
  if (!config.model) config.model = "gemini-3.8-flash";
  if (!config.effort) config.effort = "high";
  const maxTurns = Number(config.maxTurns);
  config.maxTurns = Number.isSafeInteger(maxTurns) && maxTurns > 0 ? maxTurns : 100;
  const maxRetries = Number(config.maxRetries ?? 10);
  config.maxRetries = Number.isSafeInteger(maxRetries) && maxRetries >= 0 ? maxRetries : 10;
  const timeout = Number(config.requestTimeout ?? 120000);
  config.requestTimeout = Number.isSafeInteger(timeout) && timeout > 0 && timeout <= 2147483647 ? timeout : 120000;

  return config;
}

// ─────────────────────────────────────────────────────────────
// 3. CLI Configuration, Setup & Flags
// ─────────────────────────────────────────────────────────────
const userConfigBase = process.platform === "win32"
  ? process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming")
  : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
const CLI_CONFIG_DIR = path.join(userConfigBase, "cortex-cli");
const SETUP_FILE = path.join(CLI_CONFIG_DIR, "setup.json");
const LEGACY_SETUP_FILES = [path.join(__dirname, ".config", "setup.json"), path.join(__dirname, ".sessions", "setup.json")];

function getSessionsDir(projectDir) {
  const base = projectDir || (typeof WORKING_DIR !== "undefined" && WORKING_DIR) || process.cwd();
  // Create and use .session inside the user's working project
  return path.join(base, ".session");
}

function ensureSessionsDir(dir) {
  const target = dir || getSessionsDir();
  if (!fs.existsSync(target)) {
    try {
      fs.mkdirSync(target, { recursive: true });
    } catch {}
  }
  return target;
}

function loadSetupConfig() {
  for (const file of [SETUP_FILE, ...LEGACY_SETUP_FILES]) {
    try {
      const config = JSON.parse(fs.readFileSync(file, "utf8"));
      if (typeof config?.projectDir === "string") return config;
    } catch {}
  }
  return null;
}

function saveSetupConfig(config) {
  try {
    if (!fs.existsSync(CLI_CONFIG_DIR)) {
      fs.mkdirSync(CLI_CONFIG_DIR, { recursive: true });
    }
    replaceTextFile(SETUP_FILE, JSON.stringify(config, null, 2));

    // Also persist setup into the project's .session folder
    if (config && config.projectDir && fs.existsSync(config.projectDir)) {
      const projSessionDir = getSessionsDir(config.projectDir);
      ensureSessionsDir(projSessionDir);
      replaceTextFile(path.join(projSessionDir, "setup.json"), JSON.stringify(config, null, 2));
    }
  } catch (err) {
    console.error(`Could not save setup preferences: ${err.message}`);
  }
}

const envConfig = loadEnvironmentConfig();
const setupConfig = loadSetupConfig();

let BASE_URL = envConfig.baseUrl;
let API_KEY = envConfig.apiKey;
let MODEL = envConfig.model;
let REASONING_EFFORT = envConfig.effort;
let MAX_TURNS = Number(envConfig.maxTurns) || 100;
let WORKING_DIR = (envConfig.workingDir && fs.existsSync(envConfig.workingDir))
  ? envConfig.workingDir
  : (setupConfig && setupConfig.projectDir && fs.existsSync(setupConfig.projectDir))
    ? setupConfig.projectDir
    : process.cwd();
let AUTO_APPROVE = false;
let SHOW_DIFFS = true;

function migrateLegacySessionsIfNeeded() {
  try {
    const legacyDirs = [path.join(WORKING_DIR, ".sessions")];
    const targetDir = getSessionsDir(WORKING_DIR);

    for (const legacy of legacyDirs) {
      if (path.resolve(legacy) === path.resolve(targetDir) || !fs.existsSync(legacy)) continue;
      ensureSessionsDir(targetDir);
      const files = fs.readdirSync(legacy);
      for (const f of files) {
        if ((f.startsWith("session_") || f === "latest.json" || f === "setup.json") && f.endsWith(".json")) {
          const src = path.join(legacy, f);
          const dst = path.join(targetDir, f);
          if (!fs.existsSync(dst)) {
            fs.copyFileSync(src, dst);
          }
        }
      }
    }
  } catch {}
}

const args = process.argv.slice(2);
let singleShotPrompt = null;
let runDoctorFlag = false;
let initProjectFlag = false;
let initMemoryFlag = false;
let initForceFlag = false;
let scanProjectFlag = false;
let infoProjectFlag = false;
let RESUME_FLAG = false;
let RESUME_SESSION_ID = null;
let NEW_SESSION_FLAG = false;
let projectDirectoryFlag = false;

for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === "--model" && args[i + 1]) {
    MODEL = args[++i];
  } else if (arg.startsWith("--model=")) {
    MODEL = arg.slice("--model=".length);
  } else if (arg === "--effort" && args[i + 1]) {
    REASONING_EFFORT = args[++i];
  } else if (arg.startsWith("--effort=")) {
    REASONING_EFFORT = arg.slice("--effort=".length);
  } else if ((arg === "--max-turns" || arg === "--max-iterations" || arg === "-m") && args[i + 1]) {
    const val = parseInt(args[++i], 10);
    if (!isNaN(val) && val > 0) {
      MAX_TURNS = val;
    }
  } else if (arg.startsWith("--max-turns=") || arg.startsWith("--max-iterations=")) {
    const val = parseInt(arg.split("=")[1], 10);
    if (!isNaN(val) && val > 0) {
      MAX_TURNS = val;
    }
  } else if ((arg === "--session" || arg === "-s") && args[i + 1]) {
    RESUME_SESSION_ID = args[++i];
    RESUME_FLAG = true;
  } else if (arg.startsWith("--session=")) {
    RESUME_SESSION_ID = arg.slice("--session=".length);
    RESUME_FLAG = true;
  } else if (arg === "--session-id" || arg === "--sessionid" || arg === "--session_id") {
    RESUME_FLAG = true;
    if (args[i + 1] && !args[i + 1].startsWith("-")) {
      RESUME_SESSION_ID = args[++i];
    }
  } else if (arg.startsWith("--session-id=") || arg.startsWith("--sessionid=") || arg.startsWith("--session_id=")) {
    RESUME_FLAG = true;
    RESUME_SESSION_ID = arg.split("=")[1];
  } else if (arg === "--session-name") {
    RESUME_FLAG = true;
    if (args[i + 1] && !args[i + 1].startsWith("-")) {
      RESUME_SESSION_ID = args[++i];
    }
  } else if (arg.startsWith("--session-name=")) {
    RESUME_FLAG = true;
    RESUME_SESSION_ID = arg.split("=")[1];
  } else if (arg === "--resume" || arg === "-r" || arg === "--continue") {
    RESUME_FLAG = true;
  } else if (arg === "--new") {
    NEW_SESSION_FLAG = true;
  } else if (arg === "--url" && args[i + 1]) {
    BASE_URL = args[++i];
  } else if (arg.startsWith("--url=")) {
    BASE_URL = arg.slice("--url=".length);
  } else if (arg === "--dir" && args[i + 1]) {
    WORKING_DIR = path.resolve(args[++i]);
    projectDirectoryFlag = true;
  } else if (arg.startsWith("--dir=")) {
    WORKING_DIR = path.resolve(arg.slice("--dir=".length));
    projectDirectoryFlag = true;
  } else if (arg === "--init-project" || arg === "--setup") {
    initProjectFlag = true;
  } else if (arg === "--init" || arg === "--in") {
    initMemoryFlag = true;
  } else if (arg === "--force" || arg === "-f") {
    initForceFlag = true;
  } else if (arg === "--scan") {
    scanProjectFlag = true;
  } else if (arg === "--info") {
    infoProjectFlag = true;
  } else if (arg === "--confirm" || arg === "-c") {
    AUTO_APPROVE = false;
  } else if (arg === "--auto-approve" || arg === "-y") {
    AUTO_APPROVE = true;
  } else if (arg === "--doctor") {
    runDoctorFlag = true;
  } else if (arg === "--version" || arg === "-v") {
    console.log(`Cortex CLI v${VERSION}`);
    process.exit(0);
  } else if (arg === "--help" || arg === "-h") {
    printHelpAndExit();
  } else if (arg.startsWith("freellmapi-") || arg.startsWith("sk-")) {
    API_KEY = arg;
  } else if (arg === "--") {
    singleShotPrompt = args.slice(i + 1).join(" ");
    break;
  } else if (arg.startsWith("--") && arg.length > 2) {
    const candidate = arg.slice(2);
    RESUME_SESSION_ID = candidate;
    RESUME_FLAG = true;
  } else if (!arg.startsWith("-") && !singleShotPrompt) {
    singleShotPrompt = args.slice(i).join(" ");
    break;
  }
}

BASE_URL = BASE_URL.replace(/\/+$/, "");

function printHelpAndExit() {
  console.log(`
${THEME.brand}${THEME.bold}● Cortex CLI (Autonomous Coding & Machine Assistant)${THEME.reset}
${THEME.dim}Interactive AI engineering CLI powered by FreeLLMAPI / OpenAI${THEME.reset}

${THEME.bold}Usage:${THEME.reset}
  cortex                               Start interactive Cortex REPL session
  node cli.js                          Start interactive Cortex REPL session
  node cli.js --session-id [id]        Resume session by ID (or resume current/latest session)
  node cli.js --<renamed-session-name> Resume session directly by name (e.g. node cli.js --my-task)
  node cli.js --session <name|id>      Resume a specific session by name or ID
  node cli.js --resume                 Resume your previous conversation session
  node cli.js --new                    Start a brand-new session
  node cli.js --init-project           Configure project folder & generate information.md
  node cli.js --init [--force]         Inspect project and create cortex.md
  node cli.js --scan                   Deeply inspect project files, update information.md & exit
  node cli.js --info                   View current project context and architecture summary
  node cli.js "task description"       Run single-shot task and exit
  node cli.js --doctor                 Run diagnostic health check
  node cli.js [options]

${THEME.bold}Options:${THEME.reset}
  --session-id [id]    Resume session by ID (or resume latest if ID omitted)
  --<session-name>     Directly launch a renamed session (e.g. --portfolio-setup)
  --session <name|id>, -s  Resume specific session by name or ID
  --resume, -r         Resume previous conversation session
  --new                Force start a new conversation session
  --model <name>       LLM model (e.g. gemini-3.8-flash, auto, gpt-4o)
  --effort <level>     Reasoning effort (high, medium, low, none, off)
  --max-turns <n>, -m  Max autonomous tool iterations per prompt (default: 100)
  --init-project       Run first-time project setup & environment check
  --init, --in         Inspect project workspace & create cortex.md (use --force to replace)
  --scan               Scan project files, generate information.md, and exit
  --info               Inspect current project context and architecture
  --url <endpoint>     Custom base URL (default: http://localhost:3001/v1)
  --dir <path>         Target working directory (default: current directory)
  --confirm, -c        Confirm file changes, shell commands, and sensitive reads (default)
  --auto-approve, -y   Auto-execute tools without prompting
  --doctor             Check FreeLLMAPI connection, model, & local environment
  -h, --help           Show this help message

${THEME.bold}In-Session Slash Commands:${THEME.reset}
  /help                View all slash commands
  /session-id          Display active session ID and direct restart commands
  /sessions            List all saved conversation sessions
  /rename <name>       Rename active session (spaces auto-convert to hyphens)
  /resume [name|id]    Resume or switch to a session by name or ID
  /new                 Start a fresh session (auto-saves current)
  /save [title]        Save or rename the current session
  /turns [n]           View or set max tool iterations per prompt (default: 100)
  /scan                Deeply inspect project files and regenerate information.md
  /info                View foundational project context loaded from information.md
  /project             Re-run project setup wizard and switch target project folder
  /init, /in [path]    Inspect project and create cortex.md (add --force to replace)
  /memory              View active project memory loaded from cortex.md
  /compact             Compact and summarize conversation context
  /tokens              Show conversation turn count and token usage estimate
  /doctor              Test API endpoint, credentials, and model health
  /model [name]        Switch or view the active LLM model
  /effort [level]      Set reasoning effort (high | medium | low | none | off)
  /permissions [mode]  Toggle auto-approval (auto | confirm)
  /diff [on|off]       Toggle visual git-style diffs
  /git                 Show current git status and recent commit history
  /cd <path>           Change working directory
  /pwd                 Display current working directory
  /ls [path]           List directory files
  /read <file>         Quickly inspect a file
  /clear               Clear chat history and refresh context
  /exit, /quit         Exit the CLI session
  !<command>           Run shell command directly (e.g. !npm test)
`);
  process.exit(0);
}

// ─────────────────────────────────────────────────────────────
// 4. Git Helper, Codebase Scanner & Project Memory
// ─────────────────────────────────────────────────────────────
function getGitBranch(cwd = WORKING_DIR) {
  const options = { cwd, stdio: ["ignore", "pipe", "ignore"], timeout: 1000 };
  try {
    return execFileSync("git", ["symbolic-ref", "--quiet", "--short", "HEAD"], options).toString().trim() || null;
  } catch {
    try {
      const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], options).toString().trim();
      return commit ? `detached at ${commit}` : null;
    } catch {
      return null;
    }
  }
}

function getProjectName(cwd = WORKING_DIR) {
  try {
    const pkgPath = path.join(cwd, "package.json");
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      if (pkg && pkg.name && typeof pkg.name === "string" && pkg.name.trim()) {
        return pkg.name.trim();
      }
    }
  } catch {}

  try {
    const cargoPath = path.join(cwd, "Cargo.toml");
    if (fs.existsSync(cargoPath)) {
      const cargo = fs.readFileSync(cargoPath, "utf8");
      const match = cargo.match(/^name\s*=\s*["']([^"']+)["']/m);
      if (match && match[1]) return match[1].trim();
    }
  } catch {}

  try {
    const pyprojectPath = path.join(cwd, "pyproject.toml");
    if (fs.existsSync(pyprojectPath)) {
      const py = fs.readFileSync(pyprojectPath, "utf8");
      const match = py.match(/^name\s*=\s*["']([^"']+)["']/m);
      if (match && match[1]) return match[1].trim();
    }
  } catch {}

  return path.basename(path.resolve(cwd)) || cwd;
}

let interactiveReadline = null;
let cancelConsoleQuestion = null;

function askConsoleQuestion(query) {
  if (!process.stdin.isTTY || interactiveReadline?.closed) return Promise.resolve(null);
  const ownsInterface = !interactiveReadline;
  const rl = interactiveReadline || readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    const controller = new AbortController();
    const finish = (answer = "") => {
      cancelConsoleQuestion = null;
      rl.removeListener("close", cancel);
      if (ownsInterface) {
        rl.removeListener("SIGINT", cancel);
        rl.close();
      }
      resolve(answer);
    };
    const cancel = () => {
      controller.abort();
      finish(null);
    };
    cancelConsoleQuestion = cancel;
    rl.once("close", cancel);
    if (ownsInterface) rl.once("SIGINT", cancel);
    rl.question(query, { signal: controller.signal }, finish);
  });
}

function loadProjectMemory(cwd = WORKING_DIR) {
  let cortex = null;
  let info = null;

  // 1. Primary Project Memory & Guidelines (cortex.md / CORTEX.md)
  const cortexCandidates = [
    path.join(cwd, "cortex.md"),
    path.join(cwd, "CORTEX.md"),
    path.join(cwd, ".cortex", "cortex.md"),
    path.join(cwd, "AGENT.md")
  ];
  for (const candidate of cortexCandidates) {
    if (fs.existsSync(candidate)) {
      try {
        const content = fs.readFileSync(candidate, "utf8").trim();
        cortex = {
          file: path.relative(cwd, candidate) || path.basename(candidate),
          path: candidate,
          content
        };
        break;
      } catch {}
    }
  }

  // 2. Foundational Project Knowledge Base (information.md)
  const infoCandidates = [
    path.join(cwd, "information.md"),
    path.join(cwd, "INFORMATION.md"),
    path.join(cwd, ".cortex", "information.md")
  ];
  for (const candidate of infoCandidates) {
    if (fs.existsSync(candidate)) {
      try {
        const content = fs.readFileSync(candidate, "utf8").trim();
        info = {
          file: path.relative(cwd, candidate) || path.basename(candidate),
          path: candidate,
          content
        };
        break;
      } catch {}
    }
  }

  if (!info && !cortex) return null;

  const combinedContent = [
    cortex ? `### Project Memory & Guidelines (${cortex.file})\n${cortex.content}` : "",
    info ? `### Foundational Project Context (${info.file})\n${info.content}` : ""
  ].filter(Boolean).join("\n\n");

  return {
    cortex,
    info,
    claude: cortex,
    file: cortex ? cortex.file : info ? info.file : "cortex.md",
    content: combinedContent
  };
}

function replaceTextFile(output, content) {
  const temp = path.join(path.dirname(output), `.cortex-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temp, content, { encoding: "utf8", flag: "wx", mode: 0o600 });
    fs.renameSync(temp, output);
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
}

function writeProjectGuide(projectDir, filename, replace) {
  const analysis = analyzeProjectForInit(projectDir);
  const title = filename.toLowerCase() === "cortex.md" ? "project guide" : "project scan";
  const content = generateProjectGuide(analysis, title);
  const output = path.join(projectDir, filename);
  if (replace) replaceTextFile(output, content);
  else fs.writeFileSync(output, content, { encoding: "utf8", flag: "wx" });
  return { analysis, output };
}

function scanProject({ replace = true, quiet = false } = {}) {
  if (!replace && loadProjectMemory(WORKING_DIR)?.info) return true;
  try {
    const { analysis, output } = writeProjectGuide(WORKING_DIR, "information.md", replace);
    refreshProjectContext();
    if (!quiet) {
      console.log(`\n${THEME.success}✔ Wrote ${output} from ${analysis.files.length} inspected text files.${THEME.reset}`);
      if (loadProjectMemory(WORKING_DIR)?.cortex) {
        console.log(`${THEME.dim}View the scan with /info. Project memory comes from /memory.${THEME.reset}\n`);
      }
    }
    return true;
  } catch (err) {
    if (!quiet) console.error(`\n${THEME.error}Project scan failed: ${err.message}${THEME.reset}\n`);
    return false;
  }
}

async function runFirstTimeOnboardingIfNeeded(force = false) {
  const setup = loadSetupConfig();
  const hasEnvDir = !!(envConfig.workingDir && fs.existsSync(envConfig.workingDir));
  const isFirstTime = (!setup || !setup.configured) && !hasEnvDir && !projectDirectoryFlag;

  if (!isFirstTime && !force) {
    scanProject({ replace: false, quiet: true });
    return;
  }

  if (!process.stdin.isTTY) {
    if (scanProject({ replace: false, quiet: !force })) {
      saveSetupConfig({
        configured: true,
        projectDir: WORKING_DIR,
        configuredAt: Date.now(),
        lastScanAt: Date.now()
      });
    }
    return;
  }

  // Interactive Onboarding Wizard
  const width = Math.min(getTermWidth() - 2, 74);
  console.log(`\n${THEME.brand}╭${"─".repeat(width)}╮${THEME.reset}`);
  printBoxLine(`${THEME.brand}${THEME.bold}● Cortex CLI — Initial Project Setup & Environment Check${THEME.reset}`, width);
  printBoxLine(`Configuring your engineering workspace and AI context`, width);
  console.log(`${THEME.brand}╰${"─".repeat(width)}╯${THEME.reset}\n`);

  // Step 1: Environment Check
  console.log(`${THEME.brand}Step 1: Environment Check${THEME.reset}`);
  console.log(`  ${THEME.cyan}Node.js:${THEME.reset}      ${process.version} (${process.platform}-${process.arch})`);
  console.log(`  ${THEME.cyan}Shell:${THEME.reset}        ${process.platform === "win32" ? "PowerShell" : "bash / sh"}`);
  console.log(`  ${THEME.cyan}API Endpoint:${THEME.reset} ${BASE_URL}`);
  console.log(`  ${THEME.cyan}Active Model:${THEME.reset} ${MODEL} ${THEME.dim}(effort: ${REASONING_EFFORT})${THEME.reset}`);

  if (API_KEY) {
    console.log(`  ${THEME.cyan}API Key:${THEME.reset}      ${THEME.success}✔ Configured${THEME.reset}\n`);
  } else {
    console.log(`  ${THEME.cyan}API Key:${THEME.reset}      ${THEME.warning}⚠️ Missing OPENAI_API_KEY${THEME.reset}`);
    const enteredKey = await askConsoleQuestion(`  ${THEME.bold}Enter your FreeLLMAPI / OpenAI API key${THEME.reset} (or press Enter to skip): `);
    if (enteredKey && enteredKey.trim()) {
      API_KEY = enteredKey.trim();
      console.log(`  ${THEME.success}✔ API key set for this session.${THEME.reset}\n`);
    } else {
      console.log(`  ${THEME.dim}Skipped. Ensure OPENAI_API_KEY is configured before executing prompts.${THEME.reset}\n`);
    }
  }

  // Step 2: Project Folder Selection
  console.log(`${THEME.brand}Step 2: Project Workspace Selection${THEME.reset}`);
  console.log(`${THEME.dim}Specify the project folder where you want Cortex CLI to read, build, and edit code.${THEME.reset}`);

  // Find candidate project directories in process.cwd()
  const candidates = [];
  try {
    const entries = fs.readdirSync(process.cwd(), { withFileTypes: true });
    for (const ent of entries) {
      if (ent.isDirectory() && !ent.name.startsWith(".") && ent.name !== "node_modules" && ent.name !== ".git") {
        const full = path.join(process.cwd(), ent.name);
        const hasPkg = fs.existsSync(path.join(full, "package.json"));
        const hasGit = fs.existsSync(path.join(full, ".git"));
        if (hasPkg || hasGit) {
          candidates.push({ name: ent.name, path: full, hasPkg });
        }
      }
    }
  } catch {}

  let chosenTargetDir = WORKING_DIR;
  if (candidates.length > 0) {
    console.log(`\n  ${THEME.dim}Detected local projects in current directory:${THEME.reset}`);
    candidates.forEach((cand, idx) => {
      console.log(`    ${THEME.cyan}[${idx + 1}]${THEME.reset} ./${cand.name} ${THEME.dim}${cand.hasPkg ? "(Node/JS Project)" : ""}${THEME.reset}`);
    });
    console.log(`    ${THEME.cyan}[${candidates.length + 1}]${THEME.reset} . ${THEME.dim}(Current directory: ${process.cwd()})${THEME.reset}`);

    const folderAnswer = await askConsoleQuestion(`\n  ${THEME.bold}Choose an option (1-${candidates.length + 1}) or enter a path [default: ${WORKING_DIR}]: ${THEME.reset}`);
    if (folderAnswer === null) return;
    const trimmedAns = folderAnswer.trim();

    if (trimmedAns) {
      const num = Number(trimmedAns);
      if (Number.isInteger(num) && num >= 1 && num <= candidates.length) {
        chosenTargetDir = candidates[num - 1].path;
      } else if (num === candidates.length + 1) {
        chosenTargetDir = process.cwd();
      } else {
        chosenTargetDir = path.resolve(process.cwd(), trimmedAns);
      }
    }
  } else {
    const folderAnswer = await askConsoleQuestion(`\n  ${THEME.bold}Enter project folder path [default: ${WORKING_DIR}]: ${THEME.reset}`);
    if (folderAnswer === null) return;
    if (folderAnswer.trim()) {
      chosenTargetDir = path.resolve(process.cwd(), folderAnswer.trim());
    }
  }

  // Ensure directory exists
  if (!fs.existsSync(chosenTargetDir)) {
    const createAns = await askConsoleQuestion(`  Directory "${chosenTargetDir}" does not exist. Create it? [Y/n]: `);
    const shouldCreate = createAns !== null && (createAns || "y").trim().toLowerCase() !== "n";
    if (shouldCreate) {
      try {
        fs.mkdirSync(chosenTargetDir, { recursive: true });
        console.log(`  ${THEME.success}✔ Created directory:${THEME.reset} ${chosenTargetDir}`);
      } catch (err) {
        console.log(`  ${THEME.error}❌ Could not create directory: ${err.message}${THEME.reset}`);
        return;
      }
    } else {
      return;
    }
  }
  if (!fs.statSync(chosenTargetDir).isDirectory()) {
    console.error(`Project path is not a directory: ${chosenTargetDir}`);
    return;
  }

  WORKING_DIR = chosenTargetDir;
  console.log(`  ${THEME.success}✔ Active project folder set to:${THEME.reset} ${THEME.bold}${WORKING_DIR}${THEME.reset}\n`);

  const scanned = scanProject({ replace: false });

  // Save Setup Configuration
  saveSetupConfig({
    configured: true,
    projectDir: WORKING_DIR,
    configuredAt: Date.now(),
    lastScanAt: scanned ? Date.now() : null
  });

  refreshProjectContext();

  console.log(`${THEME.success}${THEME.bold}✨ Project setup complete! Starting Cortex CLI session...${THEME.reset}\n`);
}

// ─────────────────────────────────────────────────────────────
// 5. Machine Tools Implementation
// ─────────────────────────────────────────────────────────────
function resolvePath(filePath, base = WORKING_DIR) {
  return path.isAbsolute(filePath) ? path.normalize(filePath) : path.resolve(base, filePath);
}

function isWithinDirectory(filePath, directory) {
  const relative = path.relative(directory, filePath);
  return relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function needsReadConfirmation(filePath) {
  const root = fs.realpathSync(WORKING_DIR);
  const resolved = fs.existsSync(filePath) ? fs.realpathSync(filePath) : filePath;
  const privatePath = (target) => isPrivateFile(path.basename(target)) ||
    path.relative(root, target).split(path.sep).some((part) =>
      [".ssh", ".aws", ".config", ".session", ".sessions", ".git"].includes(part.toLowerCase()));
  return !isWithinDirectory(resolved, root) || privatePath(resolved) || privatePath(filePath);
}

function toolReadFile(params) {
  try {
    const fullPath = resolvePath(params.path);
    if (!fs.existsSync(fullPath)) {
      return { success: false, error: `File not found: ${params.path}` };
    }
    const stat = fs.statSync(fullPath);
    if (!stat.isFile() || stat.size > 4 * 1024 * 1024) {
      return { success: false, error: `Expected a regular text file of at most 4 MiB: ${params.path}` };
    }

    const raw = fs.readFileSync(fullPath, "utf8");
    if (raw.includes("\0")) return { success: false, error: `Cannot read binary file as text: ${params.path}` };
    const allLines = raw.split(/\r?\n/);
    const totalLines = allLines.length;

    const start = params.start_line === undefined ? 1 : Number(params.start_line);
    const end = params.end_line === undefined ? totalLines : Number(params.end_line);
    if (!Number.isInteger(start) || start < 1 || !Number.isInteger(end) || end < 1) {
      return { success: false, error: "start_line and end_line must be positive integers." };
    }

    if (start > end || start > totalLines) {
      return { success: false, error: `Invalid line range: start_line ${start}, end_line ${end}, file has ${totalLines} lines.` };
    }

    const MAX_LINES = 600;
    const effectiveEnd = Math.min(end, totalLines, start + MAX_LINES - 1);
    const selected = allLines.slice(start - 1, effectiveEnd);

    const formatted = selected.map((line, idx) => {
      const lineNum = String(start + idx).padStart(5, " ");
      return `${lineNum} | ${line}`;
    }).join("\n");

    const relPath = path.relative(WORKING_DIR, fullPath) || path.basename(fullPath);
    let summary = `Read ${effectiveEnd - start + 1} lines from ${relPath} (${formatBytes(stat.size)})`;
    if (effectiveEnd < end) {
      summary += ` [Truncated at line ${effectiveEnd} of ${totalLines}]`;
    }

    return {
      success: true,
      path: relPath,
      total_lines: totalLines,
      start_line: start,
      end_line: effectiveEnd,
      content: truncateText(formatted, 48000),
      bytes: stat.size,
      summary
    };
  } catch (err) {
    return { success: false, error: `Error reading file: ${err.message}` };
  }
}

function toolWriteFile(params) {
  try {
    const fullPath = resolvePath(params.path);
    const dir = path.dirname(fullPath);
    fs.mkdirSync(dir, { recursive: true });

    const content = params.content ?? "";
    fs.writeFileSync(fullPath, content, "utf8");

    const lines = content.split(/\r?\n/).length;
    const bytes = Buffer.byteLength(content, "utf8");
    const relPath = path.relative(WORKING_DIR, fullPath) || path.basename(fullPath);

    return {
      success: true,
      path: relPath,
      lines,
      bytes,
      message: `Wrote ${bytes} bytes (${lines} lines) to ${relPath}`
    };
  } catch (err) {
    return { success: false, error: `Error writing file: ${err.message}` };
  }
}

function toolEditFile(params) {
  try {
    const fullPath = resolvePath(params.path);
    if (!fs.existsSync(fullPath)) {
      return { success: false, error: `File not found: ${params.path}` };
    }
    const content = fs.readFileSync(fullPath, "utf8");
    const target = params.target;
    const replacement = params.replacement ?? "";

    if (!target) {
      return { success: false, error: "Target string cannot be empty." };
    }

    const targetPattern = new RegExp(target.split(/\r?\n/).map(escapeRegex).join("\\r?\\n"), "g");
    const match = targetPattern.exec(content);
    if (!match) {
      return { success: false, error: `Target text not found in ${params.path}. Verify indentation and whitespace.` };
    }
    targetPattern.lastIndex = match.index + 1;
    if (targetPattern.test(content)) {
      return { success: false, error: `Target text occurs more than once in ${params.path}. Provide a larger unique block.` };
    }
    const lineEnding = match[0].match(/\r?\n/)?.[0] ?? content.match(/\r?\n/)?.[0];
    const updated = lineEnding ? replacement.replace(/\r?\n/g, lineEnding) : replacement;
    const finalContent = content.slice(0, match.index) + updated + content.slice(match.index + match[0].length);

    fs.writeFileSync(fullPath, finalContent, "utf8");
    const relPath = path.relative(WORKING_DIR, fullPath) || path.basename(fullPath);

    return {
      success: true,
      path: relPath,
      diff: { oldText: target, newText: replacement },
      message: `Successfully updated ${relPath}`
    };
  } catch (err) {
    return { success: false, error: `Error editing file: ${err.message}` };
  }
}

function toolAppendFile(params) {
  try {
    const fullPath = resolvePath(params.path);
    const dir = path.dirname(fullPath);
    fs.mkdirSync(dir, { recursive: true });

    const content = params.content ?? "";
    fs.appendFileSync(fullPath, content, "utf8");

    const relPath = path.relative(WORKING_DIR, fullPath) || path.basename(fullPath);
    const bytesAppended = Buffer.byteLength(content, "utf8");
    return {
      success: true,
      path: relPath,
      bytes_appended: bytesAppended,
      message: `Appended ${bytesAppended} bytes to ${relPath}`
    };
  } catch (err) {
    return { success: false, error: `Error appending to file: ${err.message}` };
  }
}

function toolListDirectory(params) {
  try {
    const targetDir = params.path ? resolvePath(params.path) : WORKING_DIR;
    if (!fs.existsSync(targetDir)) {
      return { success: false, error: `Directory not found: ${params.path}` };
    }

    const recursive = Boolean(params.recursive);
    const maxDepth = params.max_depth ?? 2;
    if (!Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 20) {
      return { success: false, error: "max_depth must be an integer from 1 to 20." };
    }
    const ignoreList = new Set([
      "node_modules", ".git", ".next", "dist", "build", ".cache",
      ".gemini", "coverage", "__pycache__", "venv", ".idea", ".vscode",
      ".session", ".sessions"
    ]);

    const results = [];

    function scan(dir, depth) {
      if (depth > maxDepth) return;
      const entries = fs.readdirSync(dir, { withFileTypes: true });

      for (const entry of entries) {
        if (ignoreList.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        const rel = path.relative(WORKING_DIR, full) || entry.name;

        if (entry.isDirectory()) {
          results.push(`[DIR]  ${rel}/`);
          if (recursive && depth < maxDepth) {
            scan(full, depth + 1);
          }
        } else if (entry.isFile()) {
          let sizeStr = "";
          try {
            const stat = fs.statSync(full);
            sizeStr = formatBytes(stat.size);
          } catch {}
          results.push(`[FILE] ${rel} ${sizeStr ? `(${sizeStr})` : ""}`);
        } else if (entry.isSymbolicLink()) {
          results.push(`[LINK] ${rel}`);
        }
      }
    }

    scan(targetDir, 1);

    return {
      success: true,
      directory: path.relative(WORKING_DIR, targetDir) || ".",
      total_items: results.length,
      items: results.slice(0, 200).join("\n") + (results.length > 200 ? `\n... (${results.length - 200} more items)` : "")
    };
  } catch (err) {
    return { success: false, error: `Error listing directory: ${err.message}` };
  }
}

function toolSearchFiles(params) {
  try {
    const searchRoot = params.path ? resolvePath(params.path) : WORKING_DIR;
    const pattern = params.pattern;
    const escapedFilter = params.file_pattern && escapeRegex(params.file_pattern);
    const fileFilter = escapedFilter ? new RegExp(`^${escapedFilter.replace(/\\\*/g, ".*").replace(/\\\?/g, ".")}$`) : null;

    if (!pattern) return { success: false, error: "Search pattern is required." };
    if (!fs.statSync(searchRoot, { throwIfNoEntry: false })?.isDirectory()) {
      return { success: false, error: `Search directory does not exist: ${params.path || "."}` };
    }

    const regex = new RegExp(pattern, "i");
    const matches = [];
    const ignoreList = new Set([
      "node_modules", ".git", ".next", "dist", "build", ".cache", ".config", ".aws", ".ssh",
      ".gemini", "coverage", "__pycache__", "venv", ".session", ".sessions"
    ]);

    function searchDir(dir, depth = 0) {
      if (depth > 5 || matches.length >= 50) return;
      let entries = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }

      for (const entry of entries) {
        if (matches.length >= 50) break;
        if (ignoreList.has(entry.name.toLowerCase())) continue;
        const full = path.join(dir, entry.name);

        if (entry.isDirectory()) {
          searchDir(full, depth + 1);
        } else if (entry.isFile()) {
          if (isPrivateFile(entry.name)) continue;
          if (fileFilter && !fileFilter.test(entry.name)) continue;
          try {
            if (fs.statSync(full).size > 1024 * 1024) continue;
            const content = fs.readFileSync(full, "utf8");
            if (content.includes("\0")) continue;
            const lines = content.split(/\r?\n/);
            for (let i = 0; i < lines.length; i++) {
              if (regex.test(lines[i])) {
                const rel = path.relative(WORKING_DIR, full);
                matches.push(`${rel}:${i + 1}: ${truncateText(lines[i].trim(), 500)}`);
                if (matches.length >= 50) break;
              }
            }
          } catch {}
        }
      }
    }

    searchDir(searchRoot);

    return {
      success: true,
      pattern,
      total_matches: matches.length,
      matches: matches.length > 0 ? matches.join("\n") : "No matches found."
    };
  } catch (err) {
    return { success: false, error: `Error searching files: ${err.message}` };
  }
}

let activeChildProcess = null;

function toolRunCommand(params) {
  return new Promise((resolve) => {
    const cmd = params.command;
    const cwd = params.cwd ? resolvePath(params.cwd) : WORKING_DIR;
    const timeout = params.timeout_ms ?? 120000;
    if (typeof cmd !== "string" || !cmd.trim() || !Number.isInteger(timeout) || timeout < 1 || timeout > 600000) {
      resolve({ success: false, error: "Provide a command and a timeout between 1 and 600000 milliseconds." });
      return;
    }

    const isWin = process.platform === "win32";
    const shell = isWin ? "powershell.exe" : "/bin/bash";
    let shellArgs = ["-c", cmd];
    if (isWin) {
      const script = `[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new(\$false)
\$global:LASTEXITCODE = \$null
${cmd}
if (\$?) { exit 0 }
if (\$null -ne \$LASTEXITCODE) { exit \$LASTEXITCODE }
exit 1`;
      shellArgs = ["-NoLogo", "-NoProfile", "-NonInteractive", "-OutputFormat", "Text",
        "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")];
    }

    const startTime = Date.now();

    try {
      activeChildProcess = execFile(shell, shellArgs, {
        cwd,
        timeout,
        maxBuffer: 1024 * 1024,
        windowsHide: true
      }, (error, stdout, stderr) => {
        activeChildProcess = null;
        const elapsedMs = Date.now() - startTime;
        const out = stdout || "";
        const err = stderr || "";
        const exitCode = error ? (error.code ?? 1) : 0;

        const MAX_OUTPUT = 6000;
        let finalOut = out.length > MAX_OUTPUT ? out.slice(0, MAX_OUTPUT) + `\n... [Truncated ${out.length - MAX_OUTPUT} chars]` : out;
        let finalErr = err.length > MAX_OUTPUT ? err.slice(0, MAX_OUTPUT) + `\n... [Truncated ${err.length - MAX_OUTPUT} chars]` : err;

        resolve({
          success: exitCode === 0,
          command: cmd,
          exit_code: exitCode,
          elapsed_ms: elapsedMs,
          stdout: finalOut,
          stderr: finalErr,
          ...(error?.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" ? { error: "Command exceeded the output buffer." } : {}),
          timed_out: error ? !!error.killed : false
        });
      });
    } catch (err) {
      activeChildProcess = null;
      resolve({ success: false, error: `Failed to execute command: ${err.message}` });
    }
  });
}

function toolDeleteFile(params) {
  try {
    const fullPath = resolvePath(params.path);
    if (!fs.existsSync(fullPath)) {
      return { success: false, error: `File not found: ${params.path}` };
    }

    const root = path.parse(fullPath).root;
    if (fullPath === root || fullPath === path.resolve(root, "Windows") || fullPath === path.resolve(root, "System32")) {
      return { success: false, error: "Refusing to delete critical system directory." };
    }
    if (isWithinDirectory(WORKING_DIR, fullPath)) {
      return { success: false, error: "Refusing to delete the active project directory or one of its parent directories." };
    }

    const stat = fs.lstatSync(fullPath);
    if (stat.isDirectory()) {
      const resolvedProject = fs.realpathSync(WORKING_DIR);
      const resolvedTarget = fs.realpathSync(fullPath);
      if (!isWithinDirectory(resolvedTarget, resolvedProject) || isWithinDirectory(resolvedProject, resolvedTarget)) {
        return { success: false, error: "Recursive deletion requires a directory inside the active project." };
      }
      fs.rmSync(fullPath, { recursive: true, force: true });
    } else {
      fs.unlinkSync(fullPath);
    }

    const relPath = path.relative(WORKING_DIR, fullPath) || path.basename(fullPath);
    return {
      success: true,
      path: relPath,
      message: `Deleted ${relPath}`
    };
  } catch (err) {
    return { success: false, error: `Error deleting file: ${err.message}` };
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ─────────────────────────────────────────────────────────────
// 6. OpenAI Function Calling Schemas
// ─────────────────────────────────────────────────────────────
const TOOLS_DEFINITIONS = [
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read the contents of a file with line numbers. Supports start_line and end_line for large files.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "The path of the file to read" },
          start_line: { type: "integer", description: "1-indexed starting line number (optional)" },
          end_line: { type: "integer", description: "1-indexed ending line number (optional)" }
        },
        required: ["path"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Create a new file or completely overwrite an existing file with the provided content. Automatically creates parent directories.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "The path of the file to write" },
          content: { type: "string", description: "The full content to write to the file" }
        },
        required: ["path", "content"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "edit_file",
      description: "Perform surgical replacement of a specific target text block in an existing file. Target must match exact file content.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "The path of the file to edit" },
          target: { type: "string", description: "The exact existing text block to replace" },
          replacement: { type: "string", description: "The new text that will replace the target" }
        },
        required: ["path", "target", "replacement"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "append_file",
      description: "Append content to the end of a file.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "The path of the file to append to" },
          content: { type: "string", description: "The content to append" }
        },
        required: ["path", "content"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "list_directory",
      description: "List files and subdirectories in a directory with sizes and types.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Directory to list (defaults to working directory)" },
          recursive: { type: "boolean", description: "Whether to recursively list subdirectories" },
          max_depth: { type: "integer", description: "Maximum recursion depth (default 2)" }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "search_files",
      description: "Search for a text or regex pattern across files in the project.",
      parameters: {
        type: "object",
        properties: {
          pattern: { type: "string", description: "Text or regex pattern to search for" },
          path: { type: "string", description: "Directory to search in" },
          file_pattern: { type: "string", description: "Optional filter for file name (e.g. *.js)" }
        },
        required: ["pattern"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "run_command",
      description: "Execute a shell command on the machine (PowerShell on Windows, bash on Unix) and return stdout, stderr, and exit code.",
      parameters: {
        type: "object",
        properties: {
          command: { type: "string", description: "The shell command to execute" },
          cwd: { type: "string", description: "Working directory (optional)" },
          timeout_ms: { type: "integer", description: "Execution timeout in milliseconds (default 120000)" }
        },
        required: ["command"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "delete_file",
      description: "Delete a file or directory from the machine.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "The path of the file or directory to delete" }
        },
        required: ["path"]
      }
    }
  }
];

// ─────────────────────────────────────────────────────────────
// 7. Visual Cards & Tool Execution
// ─────────────────────────────────────────────────────────────
function renderVisualDiff(filePath, oldText, newText) {
  const width = Math.min(getTermWidth() - 4, 80);
  const oldLines = (oldText || "").split(/\r?\n/);
  const newLines = (newText || "").split(/\r?\n/);

  console.log(`  ${THEME.dim}╭── Diff: ${filePath} ${"─".repeat(Math.max(0, width - filePath.length - 14))}╮${THEME.reset}`);
  const maxDisplay = 12;
  for (let i = 0; i < Math.min(oldLines.length, maxDisplay); i++) {
    console.log(`  ${THEME.dim}│${THEME.reset} ${THEME.error}- ${oldLines[i]}${THEME.reset}`);
  }
  if (oldLines.length > maxDisplay) {
    console.log(`  ${THEME.dim}│${THEME.reset} ${THEME.dim}... (${oldLines.length - maxDisplay} more lines removed)${THEME.reset}`);
  }
  for (let i = 0; i < Math.min(newLines.length, maxDisplay); i++) {
    console.log(`  ${THEME.dim}│${THEME.reset} ${THEME.success}+ ${newLines[i]}${THEME.reset}`);
  }
  if (newLines.length > maxDisplay) {
    console.log(`  ${THEME.dim}│${THEME.reset} ${THEME.dim}... (${newLines.length - maxDisplay} more lines added)${THEME.reset}`);
  }
  console.log(`  ${THEME.dim}╰${"─".repeat(width)}╯${THEME.reset}`);
}

async function promptToolConfirmation(toolName, summary) {
  if (AUTO_APPROVE) return true;
  if (!process.stdin.isTTY) {
    console.log(`\n${THEME.warning}Tool action requires confirmation: ${toolName} (${summary}). Use --auto-approve for unattended runs.${THEME.reset}`);
    return false;
  }

  const answer = await askConsoleQuestion(
    `\n${THEME.warning}● Confirm Tool Action:${THEME.reset} ${THEME.bold}${toolName}${THEME.reset} ${THEME.dim}(${summary})${THEME.reset}\n  ${THEME.brand}Execute?${THEME.reset} [y]es / [n]o / [a]lways: `
  );
  const choice = answer?.trim().toLowerCase();
  if (choice === "a" || choice === "always") {
    AUTO_APPROVE = true;
    console.log(`  ${THEME.cyan}✔ Auto-approve enabled for this session.${THEME.reset}`);
    return true;
  }
  if (choice === "y" || choice === "yes") return true;
  console.log(`  ${THEME.error}✖ Tool action rejected by user.${THEME.reset}`);
  return false;
}

async function executeTool(name, params) {
  const schema = TOOLS_DEFINITIONS.find((tool) => tool.function.name === name)?.function.parameters;
  if (!schema) return { success: false, error: `Unknown tool: ${name}` };
  for (const key of schema.required || []) {
    if (!Object.hasOwn(params, key)) return { success: false, error: `Missing required argument: ${key}` };
  }
  for (const [key, { type }] of Object.entries(schema.properties)) {
    if (!Object.hasOwn(params, key)) continue;
    const valid = type === "integer" ? Number.isSafeInteger(params[key]) : typeof params[key] === type;
    if (!valid) return { success: false, error: `Argument "${key}" must be of type ${type}.` };
  }
  switch (name) {
    case "read_file": {
      const fullPath = resolvePath(params.path);
      if (needsReadConfirmation(fullPath)) {
        const isConfirmed = await promptToolConfirmation("read_file", `Sensitive or external path: ${params.path}`);
        if (!isConfirmed) return { success: false, error: "Sensitive file read cancelled by user." };
      }
      console.log(`\n${THEME.brand}● Read file${THEME.reset} ${THEME.bold}${params.path}${THEME.reset}`);
      const res = toolReadFile(params);
      if (res.success) {
        console.log(`  ${THEME.dim}└─ ${THEME.success}✔${THEME.reset} ${res.summary}${THEME.reset}`);
      } else {
        console.log(`  ${THEME.dim}└─ ${THEME.error}✖ ${res.error}${THEME.reset}`);
      }
      return res;
    }

    case "write_file": {
      const isConfirmed = await promptToolConfirmation("write_file", params.path);
      if (!isConfirmed) {
        return { success: false, error: "Action cancelled by user." };
      }
      console.log(`\n${THEME.brand}● Write file${THEME.reset} ${THEME.bold}${params.path}${THEME.reset}`);
      const res = toolWriteFile(params);
      if (res.success) {
        console.log(`  ${THEME.dim}└─ ${THEME.success}✔${THEME.reset} ${res.message}${THEME.reset}`);
      } else {
        console.log(`  ${THEME.dim}└─ ${THEME.error}✖ ${res.error}${THEME.reset}`);
      }
      return res;
    }

    case "edit_file": {
      const isConfirmed = await promptToolConfirmation("edit_file", params.path);
      if (!isConfirmed) {
        return { success: false, error: "Action cancelled by user." };
      }
      console.log(`\n${THEME.brand}● Edit file${THEME.reset} ${THEME.bold}${params.path}${THEME.reset}`);
      const res = toolEditFile(params);
      if (res.success) {
        if (SHOW_DIFFS && res.diff) {
          renderVisualDiff(params.path, res.diff.oldText, res.diff.newText);
        }
        console.log(`  ${THEME.dim}└─ ${THEME.success}✔${THEME.reset} ${res.message}${THEME.reset}`);
      } else {
        console.log(`  ${THEME.dim}└─ ${THEME.error}✖ ${res.error}${THEME.reset}`);
      }
      return res;
    }

    case "append_file": {
      const isConfirmed = await promptToolConfirmation("append_file", params.path);
      if (!isConfirmed) {
        return { success: false, error: "Action cancelled by user." };
      }
      console.log(`\n${THEME.brand}● Append file${THEME.reset} ${THEME.bold}${params.path}${THEME.reset}`);
      const res = toolAppendFile(params);
      if (res.success) {
        console.log(`  ${THEME.dim}└─ ${THEME.success}✔${THEME.reset} ${res.message}${THEME.reset}`);
      } else {
        console.log(`  ${THEME.dim}└─ ${THEME.error}✖ ${res.error}${THEME.reset}`);
      }
      return res;
    }

    case "list_directory": {
      const displayPath = params.path || ".";
      console.log(`\n${THEME.brand}● List directory${THEME.reset} ${THEME.bold}${displayPath}${THEME.reset}`);
      const res = toolListDirectory(params);
      if (res.success) {
        console.log(`  ${THEME.dim}└─ ${THEME.success}✔${THEME.reset} Found ${res.total_items} items in ${displayPath}${THEME.reset}`);
      } else {
        console.log(`  ${THEME.dim}└─ ${THEME.error}✖ ${res.error}${THEME.reset}`);
      }
      return res;
    }

    case "search_files": {
      const root = resolvePath(params.path || ".");
      if (needsReadConfirmation(root) && !await promptToolConfirmation(name, `Sensitive or external path: ${root}`)) {
        return { success: false, error: "Sensitive directory search cancelled by user." };
      }
      console.log(`\n${THEME.brand}● Search files${THEME.reset} ${THEME.cyan}"${params.pattern}"${THEME.reset}`);
      const res = toolSearchFiles(params);
      if (res.success) {
        console.log(`  ${THEME.dim}└─ ${THEME.success}✔${THEME.reset} Found ${res.total_matches} matches${THEME.reset}`);
      } else {
        console.log(`  ${THEME.dim}└─ ${THEME.error}✖ ${res.error}${THEME.reset}`);
      }
      return res;
    }

    case "run_command": {
      const isConfirmed = await promptToolConfirmation("run_command", params.command);
      if (!isConfirmed) {
        return { success: false, error: "Command execution cancelled by user." };
      }
      console.log(`\n${THEME.brand}● Bash / Shell${THEME.reset} ${THEME.bold}$ ${params.command}${THEME.reset}`);
      const res = await toolRunCommand(params);
      if (res.success) {
        if (res.stdout.trim()) {
          const lines = res.stdout.trim().split("\n");
          const preview = lines.slice(0, 6).map(l => `  ${THEME.dim}│${THEME.reset} ${l}`).join("\n");
          console.log(preview + (lines.length > 6 ? `\n  ${THEME.dim}│ ... (${lines.length - 6} more lines)${THEME.reset}` : ""));
        }
        console.log(`  ${THEME.dim}└─ ${THEME.success}✔${THEME.reset} Completed in ${res.elapsed_ms}ms (exit code 0)${THEME.reset}`);
      } else {
        if (res.stderr?.trim()) {
          const lines = res.stderr.trim().split("\n");
          const preview = lines.slice(0, 6).map(l => `  ${THEME.dim}│${THEME.reset} ${THEME.error}${l}${THEME.reset}`).join("\n");
          console.log(preview);
        }
        console.log(`  ${THEME.dim}└─ ${THEME.error}✖ ${res.error || `Failed with exit code ${res.exit_code}`}${THEME.reset}`);
      }
      return res;
    }

    case "delete_file": {
      const isConfirmed = await promptToolConfirmation("delete_file", params.path);
      if (!isConfirmed) {
        return { success: false, error: "Deletion cancelled by user." };
      }
      console.log(`\n${THEME.brand}● Delete file${THEME.reset} ${THEME.error}${params.path}${THEME.reset}`);
      const res = toolDeleteFile(params);
      if (res.success) {
        console.log(`  ${THEME.dim}└─ ${THEME.success}✔${THEME.reset} ${res.message}${THEME.reset}`);
      } else {
        console.log(`  ${THEME.dim}└─ ${THEME.error}✖ ${res.error}${THEME.reset}`);
      }
      return res;
    }

    default:
      return { success: false, error: `Unknown tool: ${name}` };
  }
}

// ─────────────────────────────────────────────────────────────
// 8. System Prompt & Context Initialization
// ─────────────────────────────────────────────────────────────
function buildSystemPrompt() {
  const isWin = process.platform === "win32";
  const projectMemory = loadProjectMemory(WORKING_DIR);

  let prompt = `You are Cortex CLI, an autonomous senior AI engineer and machine coding assistant operating directly on the user's computer.
You have direct access to tools that can read files, write files, edit files, append to files, list directories, search files, execute shell commands, and delete files.

System Environment:
- Working Directory: ${WORKING_DIR}
- Operating System: ${process.platform} (${process.arch})
- Shell: ${isWin ? "PowerShell (powershell.exe)" : "bash / sh"}
- Node.js Version: ${process.version}

Core Operational Principles:
1. ALWAYS ACT DIRECTLY: Execute machine tools to inspect, modify, test, and verify code. Never instruct the user to do what you have tools to accomplish directly.
2. CONTEXT FIRST: Read relevant source files and check directory structure before writing code. Understand existing architecture, patterns, imports, and styling.
3. SURGICAL EDITS: Use 'edit_file' for surgical replacements. The target text must match the file content exactly. Use 'write_file' for new files or complete overwrites.
4. VERIFY WITH COMMANDS: After writing or updating code, run relevant build, test, or lint scripts using 'run_command' to ensure everything compiles and passes cleanly.
5. CONCISE REPORTING: Keep explanations focused, clear, and direct. Summarize exactly what changes were made.
`;

  if (projectMemory) {
    if (projectMemory.cortex) {
      prompt += `\n══════════════════════════════════════════════════════════════
PROJECT MEMORY & GUIDELINES (${projectMemory.cortex.file}):
══════════════════════════════════════════════════════════════
${projectMemory.cortex.content}\n`;
    }
    if (projectMemory.info && !projectMemory.cortex) {
      prompt += `\n══════════════════════════════════════════════════════════════
FOUNDATIONAL PROJECT CONTEXT (${projectMemory.info.file}):
══════════════════════════════════════════════════════════════
${projectMemory.info.content}\n`;
    }
  }

  return prompt;
}

const history = [
  {
    role: "system",
    content: buildSystemPrompt()
  }
];

function refreshProjectContext() {
  history[0] = { role: "system", content: buildSystemPrompt() };
}

function resetHistory() {
  history.length = 1;
  refreshProjectContext();
}

// ─────────────────────────────────────────────────────────────
// 8b. Session Persistence & Continuity
// ─────────────────────────────────────────────────────────────
function createSessionId() {
  return `session_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function isSessionId(id) {
  return typeof id === "string" && /^session_[a-zA-Z0-9_-]+$/.test(id);
}

function readSavedSession(directory, filename) {
  try {
    const file = path.join(directory, filename);
    if (!fs.lstatSync(file).isFile()) return null;
    const session = JSON.parse(fs.readFileSync(file, "utf8"));
    if (isSessionId(session?.id) && filename === `${session.id}.json` && Array.isArray(session.history)) {
      if (typeof session.title !== "string") session.title = session.id;
      session.history = session.history.filter((message) => ["system", "user", "assistant", "tool"].includes(message?.role));
      return session;
    }
  } catch {}
  return null;
}

let currentSessionId = createSessionId();
let currentSessionTitle = "New Session";
let currentSessionCreatedAt = Date.now();
let isCustomNamed = false;
let usage = { reportedTokens: 0, reportedRequests: 0, requests: 0 };

function recordUsage(providerUsage) {
  usage.requests++;
  const total = providerUsage?.total_tokens;
  if (Number.isSafeInteger(total) && total >= 0) {
    usage.reportedRequests++;
    usage.reportedTokens += total;
  }
}

function beginNewSession() {
  currentSessionId = createSessionId();
  currentSessionTitle = "New Session";
  currentSessionCreatedAt = Date.now();
  isCustomNamed = false;
  usage = { reportedTokens: 0, reportedRequests: 0, requests: 0 };
  resetHistory();
}

function formatTimeAgo(timestamp) {
  if (!timestamp) return "recently";
  const sec = Math.floor((Date.now() - timestamp) / 1000);
  if (sec < 60) return "just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  return `${days}d ago`;
}

function saveCurrentSession(allowEmpty = false) {
  try {
    const userOrAssistantMessages = history.filter((m) => m && m.role !== "system");
    if (!allowEmpty && !isCustomNamed && userOrAssistantMessages.length === 0) return true;

    if (!isCustomNamed && (!currentSessionTitle || currentSessionTitle === "New Session")) {
      const firstUser = userOrAssistantMessages.find((m) => m.role === "user");
      if (typeof firstUser?.content === "string" && firstUser.content) {
        currentSessionTitle = firstUser.content.replace(/\r?\n/g, " ").trim().slice(0, 45);
        if (firstUser.content.length > 45) currentSessionTitle += "...";
      }
    }

    const sessionData = {
      id: currentSessionId,
      title: currentSessionTitle,
      customNamed: isCustomNamed,
      createdAt: currentSessionCreatedAt,
      updatedAt: Date.now(),
      workingDir: WORKING_DIR,
      model: MODEL,
      usage,
      history
    };

    const sessionsDir = getSessionsDir(WORKING_DIR);
    ensureSessionsDir(sessionsDir);
    const filePath = path.join(sessionsDir, `${currentSessionId}.json`);
    replaceTextFile(filePath, JSON.stringify(sessionData, null, 2));

    const latestPath = path.join(sessionsDir, "latest.json");
    replaceTextFile(latestPath, JSON.stringify({ id: currentSessionId, title: currentSessionTitle, updatedAt: sessionData.updatedAt }, null, 2));
    return true;
  } catch (err) {
    console.error(`Could not save session: ${err.message}`);
    return false;
  }
}

function getSavedSessionsList(targetDir = WORKING_DIR) {
  const sessionsDir = getSessionsDir(targetDir);
  try {
    const files = fs.readdirSync(sessionsDir).filter((f) => f.startsWith("session_") && f.endsWith(".json"));
    const list = [];
    for (const file of files) {
      const session = readSavedSession(sessionsDir, file);
      if (session) list.push(session);
    }
    list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return list;
  } catch {
    return [];
  }
}

function getLatestSession(targetDir = WORKING_DIR) {
  const sessionsDir = getSessionsDir(targetDir);
  const latestPath = path.join(sessionsDir, "latest.json");
  if (fs.existsSync(latestPath)) {
    try {
      const info = JSON.parse(fs.readFileSync(latestPath, "utf8"));
      if (isSessionId(info?.id)) {
        const session = readSavedSession(sessionsDir, `${info.id}.json`);
        if (session) return session;
      }
    } catch {}
  }
  const list = getSavedSessionsList(targetDir);
  return list.length > 0 ? list[0] : null;
}

function sanitizeSessionName(name) {
  if (!name) return "";
  return name
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim()
    .replace(/^--/, "")
    .replace(/\s+/g, "-");
}

function findSessionByNameOrId(identifier, targetDir = WORKING_DIR) {
  if (!identifier) return null;
  const list = getSavedSessionsList(targetDir);
  const raw = identifier.trim().replace(/^["']|["']$/g, "").trim().replace(/^--/, "");
  const query = raw.toLowerCase();
  if (!query) return null;
  const exactId = list.find((session) => session.id.toLowerCase() === query);
  if (exactId) return exactId;
  const queryHyphenated = query.replace(/\s+/g, "-");
  const querySpaced = query.replace(/-/g, " ");

  // 1. Exact match on title (case-insensitive, matching with hyphens or spaces)
  let found = list.find((s) => {
    if (!s.title) return false;
    const t = s.title.trim().toLowerCase();
    return t === query || t === queryHyphenated || t === querySpaced;
  });
  if (found) return found;

  // 3. Title starts with or contains query
  found = list.find((s) => {
    if (!s.title) return false;
    const t = s.title.toLowerCase();
    return (
      t.startsWith(query) ||
      t.startsWith(queryHyphenated) ||
      t.startsWith(querySpaced) ||
      t.includes(query) ||
      t.includes(queryHyphenated) ||
      t.includes(querySpaced)
    );
  });
  if (found) return found;

  // 4. ID contains query
  found = list.find((s) => s.id && s.id.toLowerCase().includes(query));
  return found || null;
}

function renameSession(newName, targetId = null) {
  if (!newName || !newName.trim()) {
    return { success: false, error: "Session name cannot be empty." };
  }
  const cleanName = sanitizeSessionName(newName);
  if (!cleanName) {
    return { success: false, error: "Session name cannot be empty." };
  }

  // Renaming active session
  if (!targetId || targetId === currentSessionId || targetId === currentSessionTitle) {
    currentSessionTitle = cleanName;
    isCustomNamed = true;
    if (!saveCurrentSession()) return { success: false, error: "Session name could not be saved to disk." };
    return { success: true, title: cleanName, id: currentSessionId };
  }

  // Renaming a different saved session by ID or name
  const target = findSessionByNameOrId(targetId);
  if (!target) {
    return { success: false, error: `Session "${targetId}" not found.` };
  }

  target.title = cleanName;
  target.customNamed = true;
  target.updatedAt = Date.now();

  try {
    const sessionsDir = getSessionsDir(WORKING_DIR);
    ensureSessionsDir(sessionsDir);
    const filePath = path.join(sessionsDir, `${target.id}.json`);
    replaceTextFile(filePath, JSON.stringify(target, null, 2));
    return { success: true, title: cleanName, id: target.id };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

function loadSession(targetSession) {
  if (!targetSession || !Array.isArray(targetSession.history)) return false;

  currentSessionId = targetSession.id;
  currentSessionTitle = targetSession.title || "Resumed Session";
  currentSessionCreatedAt = targetSession.createdAt || Date.now();
  isCustomNamed = Boolean(targetSession.customNamed || (targetSession.title && targetSession.title !== "New Session"));
  usage = { reportedTokens: 0, reportedRequests: 0, requests: 0, ...targetSession.usage };

  history.length = 0;
  history.push({
    role: "system",
    content: buildSystemPrompt()
  });

  for (const msg of targetSession.history) {
    if (msg && msg.role !== "system") {
      history.push(msg);
    }
  }

  return true;
}

function printSessionResumed(session) {
  const msgCount = session.history.filter((m) => m && m.role !== "system").length;
  const timeAgo = formatTimeAgo(session.updatedAt);
  const slug = sanitizeSessionName(session.title || session.id);
  console.log(`\n${THEME.success}✔ Resumed session:${THEME.reset} ${THEME.bold}"${session.title || session.id}"${THEME.reset} ${THEME.dim}[${session.id} | ${msgCount} msgs, ${timeAgo}]${THEME.reset}`);
  console.log(`  ${THEME.dim}Commands to resume again:${THEME.reset} ${THEME.cyan}node cli.js --${slug}${THEME.reset} ${THEME.dim}or${THEME.reset} ${THEME.cyan}node cli.js --session-id ${session.id}${THEME.reset}`);

  const lastAssistant = [...session.history].reverse().find((m) => m.role === "assistant" && m.content);
  if (lastAssistant && lastAssistant.content) {
    const lines = lastAssistant.content.trim().split("\n");
    const preview = lines.slice(0, 3).join("\n");
    console.log(`${THEME.dim}Last reply preview:${THEME.reset}\n  ${THEME.dim}${preview.replace(/\n/g, "\n  ")}${lines.length > 3 ? "\n  ..." : ""}${THEME.reset}`);
  }
  console.log("");
}

// ─────────────────────────────────────────────────────────────
// 9. Autonomous Agent Loop (Streaming + Multi-Step Tool Calls)
// ─────────────────────────────────────────────────────────────
let activeAbortController = null;

async function promptContinueTurns(currentTurn, limit) {
  const answer = await askConsoleQuestion(
    `\nReached tool iteration limit (${currentTurn}). Continue for another ${limit} turns? [Y/n]: `
  );
  return answer !== null && ["", "y", "yes"].includes(answer.trim().toLowerCase());
}

async function* completionChunks(response) {
  const contentType = response.headers.get("content-type") || "";
  if (/\b(?:json|\w+\+json)\b/i.test(contentType)) {
    const body = await response.json();
    if (!body?.choices?.[0]?.message) throw new Error("API response did not contain a chat message.");
    yield body;
    return;
  }
  if (!response.body) throw new Error("API response did not contain a body.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let data = [];
  let finished = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += done ? decoder.decode() + "\n\n" : decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const rawLine of lines) {
        const line = rawLine.trimEnd();
        if (line.startsWith("data:")) {
          data.push(line.slice(5).trimStart());
          continue;
        }
        if (line || !data.length) continue;
        const event = data.join("\n");
        data = [];
        if (event === "[DONE]") return;
        const chunk = JSON.parse(event);
        if (chunk?.error) throw new Error(chunk.error.message || "The provider returned a stream error.");
        if (chunk?.choices?.[0]?.finish_reason) finished = true;
        yield chunk;
      }
      if (done) break;
    }
    if (!finished) throw new Error("The provider closed the stream before finishing the reply.");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function runSynthesisPass(hist, model) {
  const payload = {
    model,
    stream: true,
    messages: [
      ...hist,
      {
        role: "user",
        content: "You have reached the tool iteration limit for this prompt. Please synthesize and summarize your findings, all changes made to files or commands executed, and any remaining recommendations or next steps."
      }
    ]
  };
  if (REASONING_EFFORT && REASONING_EFFORT !== "off" && REASONING_EFFORT !== "none") {
    payload.reasoning_effort = REASONING_EFFORT;
  }

  try {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${API_KEY}`
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(120000)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    let summaryText = "";
    let reportedUsage;
    for await (const chunk of completionChunks(res)) {
      reportedUsage = chunk?.usage ?? reportedUsage;
      const choice = chunk?.choices?.[0];
      const content = (choice?.delta || choice?.message)?.content;
      if (typeof content === "string") {
        process.stdout.write(content);
        summaryText += content;
      }
    }
    recordUsage(reportedUsage);
    process.stdout.write("\n");
    if (summaryText) {
      hist.push({ role: "assistant", content: summaryText });
    }
    return Boolean(summaryText.trim());
  } catch (err) {
    console.log(`\n${THEME.dim}(Summary stream ended: ${err.message})${THEME.reset}\n`);
    return false;
  }
}

function chatRequestSignal(userSignal) {
  const timeoutSignal = AbortSignal.timeout(envConfig.requestTimeout);
  if (typeof AbortSignal.any === "function") return AbortSignal.any([userSignal, timeoutSignal]);
  const controller = new AbortController();
  const signals = [userSignal, timeoutSignal];
  const abort = (event) => {
    for (const signal of signals) signal.removeEventListener("abort", abort);
    controller.abort(event.target.reason);
  };
  for (const signal of signals) signal.addEventListener("abort", abort, { once: true });
  return controller.signal;
}

async function runAgentLoop(userInstruction) {
  if (!API_KEY) {
    console.error(`\n${THEME.error}Set OPENAI_API_KEY to send a chat message. Use /doctor to check your configuration.${THEME.reset}\n`);
    return false;
  }
  history.push({ role: "user", content: userInstruction });

  let activeMaxTurns = MAX_TURNS || 100;
  let turn = 0;
  let requestModel = MODEL;

  while (turn < activeMaxTurns) {
    if (process.stdin.isTTY && interactiveReadline?.closed) return false;
    turn++;
    activeAbortController = new AbortController();
    const userSignal = activeAbortController.signal;
    const requestSignal = chatRequestSignal(userSignal);

    const payload = {
      model: requestModel,
      stream: true,
      messages: history,
      tools: TOOLS_DEFINITIONS
    };
    if (REASONING_EFFORT && REASONING_EFFORT !== "off" && REASONING_EFFORT !== "none") {
      payload.reasoning_effort = REASONING_EFFORT;
    }

    let res = null;
    let retries = 0;
    const MAX_RETRIES = envConfig.maxRetries;
    let lastNetworkError = null;

    while (retries <= MAX_RETRIES) {
      if (requestSignal.aborted) {
        activeAbortController = null;
        readline.clearLine(process.stdout, 0);
        readline.cursorTo(process.stdout, 0);
        console.log(userSignal.aborted ? "\nRequest interrupted by user.\n" : "\nChat request timed out.\n");
        if (history.length > 0 && history[history.length - 1].role === "user") {
          history.pop();
        }
        return false;
      }

      process.stdout.write(
        retries > 0
          ? `${THEME.warning}⏳ Retrying connection (${retries}/${MAX_RETRIES}) to ${requestModel}...${THEME.reset}\r`
          : `${THEME.dim}● Contacting ${requestModel}...${THEME.reset}\r`
      );

      try {
        res = await fetch(`${BASE_URL}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${API_KEY}`
          },
          body: JSON.stringify(payload),
          signal: requestSignal
        });
        lastNetworkError = null;
      } catch (err) {
        readline.clearLine(process.stdout, 0);
        readline.cursorTo(process.stdout, 0);
        if (requestSignal.aborted) continue;

        retries++;
        lastNetworkError = err;

        if (retries <= MAX_RETRIES) {
          const waitMs = Math.min(1000 + retries * 500, 5000);
          process.stdout.write(
            `${THEME.warning}⏳ Connection dropped (${err.message || "network error"}). Retrying (${retries}/${MAX_RETRIES}) in ${(waitMs / 1000).toFixed(1)}s...${THEME.reset}\r`
          );
          await delay(waitMs, undefined, { signal: requestSignal }).catch(() => {});
          continue;
        }
        break;
      }

      // Check for transient server errors (429, 500, 502, 503, 504, 520-524)
      const isTransient = [429, 500, 502, 503, 504, 520, 521, 522, 524].includes(res.status);
      if (isTransient) {
        retries++;
        if (retries <= MAX_RETRIES) {
          await res.body?.cancel().catch(() => {});
          if (retries >= 3 && requestModel !== "auto") {
            readline.clearLine(process.stdout, 0);
            readline.cursorTo(process.stdout, 0);
            console.log(`\n${THEME.warning}⚠️ Model '${requestModel}' reported busy (${res.status}). Trying 'auto' for this reply...${THEME.reset}`);
            requestModel = "auto";
            payload.model = "auto";
          }
          const waitMs = Math.min(1000 + retries * 500, 5000);
          process.stdout.write(
            `${THEME.warning}⏳ Upstream busy (HTTP ${res.status}). Retrying (${retries}/${MAX_RETRIES}) in ${(waitMs / 1000).toFixed(1)}s...${THEME.reset}\r`
          );
          await delay(waitMs, undefined, { signal: requestSignal }).catch(() => {});
          continue;
        }
        break;
      }

      break;
    }

    readline.clearLine(process.stdout, 0);
    readline.cursorTo(process.stdout, 0);

    if (!res || lastNetworkError) {
      activeAbortController = null;
      console.log(`\n${THEME.error}❌ Network Error:${THEME.reset} Could not reach ${BASE_URL} after ${retries} attempt(s).`);
      console.log(`${THEME.dim}Details: ${lastNetworkError ? lastNetworkError.message : "Connection failed"}${THEME.reset}`);
      console.log(`${THEME.dim}Tip: Run /doctor to check your endpoint and credentials, or verify your network connection.${THEME.reset}\n`);
      if (history.length > 0 && history[history.length - 1].role === "user") {
        history.pop();
      }
      return false;
    }

    if (!res.ok) {
      const errText = truncateText(await res.text().catch(() => ""), 600);
      console.log(`\n${THEME.error}❌ API Error (${res.status}):${THEME.reset} ${errText}\n`);
      activeAbortController = null;
      if (history.length > 0 && history[history.length - 1].role === "user") {
        history.pop();
      }
      return false;
    }

    let fullReply = "";
    let isThinking = false;
    let thinkingStartTime = null;
    let reportedUsage;
    let finishReason;
    const toolCallsMap = new Map();

    try {
      for await (const chunk of completionChunks(res)) {
        reportedUsage = chunk?.usage ?? reportedUsage;
        const choice = chunk?.choices?.[0];
        finishReason = choice?.finish_reason ?? finishReason;
        const delta = choice?.delta || choice?.message;
        if (!delta) continue;

        // Streaming Reasoning / Thinking trace
        if (typeof delta.reasoning_content === "string" && delta.reasoning_content) {
          if (!isThinking) {
            thinkingStartTime = Date.now();
            console.log(`${THEME.dim}╭─ Thinking ──────────────────────────────────────────╮${THEME.reset}`);
            process.stdout.write(`  ${THEME.dim}`);
            isThinking = true;
          }
          process.stdout.write(delta.reasoning_content);
        }

        // Streaming Assistant Content
        if (typeof delta.content === "string" && delta.content) {
          if (isThinking) {
            const elapsed = ((Date.now() - (thinkingStartTime || Date.now())) / 1000).toFixed(1);
            process.stdout.write(`${THEME.reset}\n${THEME.dim}╰── (${elapsed}s) ──────────────────────────────────────╯${THEME.reset}\n\n`);
            isThinking = false;
          }
          process.stdout.write(delta.content);
          fullReply += delta.content;
        }

        // Streaming Tool Calls
        if (Array.isArray(delta.tool_calls)) {
          for (const [position, tc] of delta.tool_calls.entries()) {
            const idx = tc.index ?? position;
            if (!toolCallsMap.has(idx)) {
              toolCallsMap.set(idx, {
                id: tc.id || `call_${Date.now()}_${idx}`,
                type: tc.type || "function",
                function: {
                  name: tc.function?.name || "",
                  arguments: tc.function?.arguments || ""
                },
                ...(tc.thought_signature ? { thought_signature: tc.thought_signature } : {})
              });
            } else {
              const existing = toolCallsMap.get(idx);
              if (tc.id) existing.id = tc.id;
              if (tc.type) existing.type = tc.type;
              if (tc.function?.name) existing.function.name += tc.function.name;
              if (tc.function?.arguments) existing.function.arguments += tc.function.arguments;
              if (tc.thought_signature) existing.thought_signature = tc.thought_signature;
            }
          }
        }
      }
      if ([...toolCallsMap.values()].some((call) => !call.function.name)) {
        throw new Error("The provider returned an incomplete tool call.");
      }
      if (toolCallsMap.size && ["length", "content_filter"].includes(finishReason)) {
        throw new Error(`The provider stopped before completing the tool calls (${finishReason}).`);
      }
      if (!fullReply.trim() && !toolCallsMap.size) throw new Error("The provider returned an empty reply.");
      recordUsage(reportedUsage);
    } catch (streamErr) {
      activeAbortController = null;
      if (isThinking) process.stdout.write(THEME.reset + "\n");
      if (userSignal.aborted) {
        console.log(`\n${THEME.warning}⚠️ Stream interrupted by user.${THEME.reset}\n`);
        if (fullReply) {
          history.push({ role: "assistant", content: fullReply });
        } else if (history.length > 0 && history[history.length - 1].role === "user") {
          history.pop();
        }
        saveCurrentSession();
        return false;
      }
      const message = requestSignal.aborted ? "Chat request timed out." : streamErr.message;
      console.log(`\n${THEME.error}❌ Stream Error: ${message}${THEME.reset}\n`);
      if (fullReply) {
        history.push({ role: "assistant", content: fullReply });
      } else if (history.length > 0 && history[history.length - 1].role === "user") {
        history.pop();
      }
      saveCurrentSession();
      return false;
    }
    activeAbortController = null;

    if (isThinking) {
      const elapsed = ((Date.now() - (thinkingStartTime || Date.now())) / 1000).toFixed(1);
      process.stdout.write(`${THEME.reset}\n${THEME.dim}╰── (${elapsed}s) ──────────────────────────────────────╯${THEME.reset}\n`);
    }

    process.stdout.write("\n");
    if (finishReason === "length") console.log("The reply reached the provider's output limit.");

    const toolCalls = [...toolCallsMap.entries()].sort(([a], [b]) => a - b)
      .map(([, call]) => call).filter((call) => call.function?.name);

    if (toolCalls.length > 0) {
      // Record assistant message with tool calls
      history.push({
        role: "assistant",
        content: fullReply || null,
        tool_calls: toolCalls
      });

      // Execute each tool sequentially
      for (const tc of toolCalls) {
        let result;
        let argsObj;
        try {
          argsObj = JSON.parse(tc.function.arguments || "{}");
          if (!argsObj || typeof argsObj !== "object" || Array.isArray(argsObj)) {
            throw new Error("Tool arguments must be a JSON object.");
          }
        } catch {
          result = { success: false, error: `Invalid arguments for ${tc.function.name}: expected a JSON object.` };
        }
        if (!result) {
          try {
            result = process.stdin.isTTY && interactiveReadline?.closed
              ? { success: false, error: "Terminal session closed." }
              : await executeTool(tc.function.name, argsObj);
          } catch (err) {
            result = { success: false, error: `Tool ${tc.function.name} failed: ${err.message}` };
          }
        }

        history.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify(result)
        });
      }
      saveCurrentSession();

      // Check if turn limit is reached after tool executions
      if (turn >= activeMaxTurns) {
        let shouldContinue = false;
        if (process.stdin.isTTY && !singleShotPrompt) {
          shouldContinue = await promptContinueTurns(turn, MAX_TURNS);
        }

        if (shouldContinue) {
          activeMaxTurns += MAX_TURNS;
          console.log(`\n${THEME.cyan}✔ Extended tool iteration limit (+${MAX_TURNS} turns, max: ${activeMaxTurns}). Continuing...${THEME.reset}\n`);
          continue;
        } else {
          console.log(`\n${THEME.warning}⚠️ Maximum tool iterations reached (${activeMaxTurns} turns). Synthesizing response...${THEME.reset}\n`);
          const summarized = await runSynthesisPass(history, requestModel);
          saveCurrentSession();
          if (!summarized) console.log("Tool results are saved in the session. The provider did not return a summary.");
          return summarized;
        }
      }

      // Continue turn loop so model synthesizes tool results
      continue;
    } else {
      // Turn complete
      history.push({ role: "assistant", content: fullReply });
      break;
    }
  }

  // Auto-save session after every turn
  saveCurrentSession();
  return true;
}

// ─────────────────────────────────────────────────────────────
// 10. Slash Commands Implementation
// ─────────────────────────────────────────────────────────────
async function handleInitCommand(args = "") {
  const tokens = args.match(/"[^"]*"|'[^']*'|\S+/g) || [];
  const forceFlags = new Set(["--force", "-f"]);
  const isForce = tokens.some((token) => forceFlags.has(token));
  const requestedPath = tokens.filter((token) => !forceFlags.has(token)).join(" ").replace(/^["']|["']$/g, "");
  const projectDir = requestedPath ? path.resolve(WORKING_DIR, requestedPath) : WORKING_DIR;
  const cortexCandidates = [
    path.join(projectDir, "cortex.md"),
    path.join(projectDir, "CORTEX.md")
  ];
  const existingGuide = cortexCandidates.find((candidate) => fs.existsSync(candidate));
  for (const c of cortexCandidates) {
    if (fs.existsSync(c) && !isForce) {
      console.log(`\n${THEME.warning}● ${path.basename(c)} already exists in ${projectDir}.${THEME.reset}`);
      console.log(`${THEME.dim}Use /memory to view its contents, or /init --force to re-analyze and overwrite.${THEME.reset}\n`);
      return false;
    }
  }

  process.stdout.write(`\n${THEME.brand}● Inspecting ${projectDir} to generate cortex.md...${THEME.reset} `);
  try {
    const filename = existingGuide ? path.basename(existingGuide) : "cortex.md";
    const { analysis, output } = writeProjectGuide(projectDir, filename, isForce);
    if (path.resolve(projectDir) === path.resolve(WORKING_DIR)) {
      refreshProjectContext();
      saveCurrentSession();
    }

    console.log(`${THEME.success}✔ Done!${THEME.reset}\n`);
    console.log(`  ${THEME.success}✔ Wrote ${output} from ${analysis.files.length} inspected text files.${THEME.reset}`);
    console.log(`  ${THEME.dim}Run /memory in that project to inspect the guide.${THEME.reset}\n`);
    return true;
  } catch (err) {
    console.log(`\n${THEME.error}❌ Could not create cortex.md:${THEME.reset} ${err.message}\n`);
    return false;
  }
}

async function handleCompactCommand() {
  if (!API_KEY) {
    console.error("\nSet OPENAI_API_KEY to summarize the conversation.\n");
    return;
  }
  if (history.length <= 3) {
    console.log(`\n${THEME.dim}History is already compact (${history.length} messages).${THEME.reset}\n`);
    return;
  }

  console.log(`\n${THEME.brand}● Compacting conversation history...${THEME.reset}`);
  const messagesToSummarize = history.slice(1);
  const prompt = `Summarize the key decisions, code changes, tool outputs, and context from the following conversation history into a concise engineering summary that can serve as the new starting context:\n\n${JSON.stringify(messagesToSummarize)}`;

  try {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${API_KEY}`
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: "user", content: prompt }]
      }),
      signal: AbortSignal.timeout(120000)
    });

    if (res.ok) {
      const data = await res.json();
      const summary = data?.choices?.[0]?.message?.content;
      recordUsage(data?.usage);
      if (typeof summary !== "string" || !summary.trim()) {
        console.log(`  ${THEME.error}✖ Model returned an empty summary; history was preserved.${THEME.reset}\n`);
        return;
      }
      history.splice(1, history.length - 1, {
        role: "user",
        content: `[Context Compacted]: Summary of earlier session context:\n${summary}`
      });
      saveCurrentSession();
      console.log(`  ${THEME.success}✔ Context compacted successfully.${THEME.reset} (${messagesToSummarize.length} messages -> 1 summary)\n`);
    } else {
      console.log(`  ${THEME.error}✖ Could not summarize history (HTTP ${res.status}).${THEME.reset}\n`);
      await res.body?.cancel();
    }
  } catch (err) {
    console.log(`  ${THEME.error}✖ Error compacting history: ${err.message}${THEME.reset}\n`);
  }
}

async function handleDoctorCommand() {
  console.log(`\n${THEME.brand}${THEME.bold}● Cortex CLI Health Check & Diagnostics${THEME.reset}\n`);

  // 1. Endpoint Check
  process.stdout.write(`  Checking model list (${BASE_URL}/models)... `);
  let modelIds = null;
  try {
    const res = await fetch(`${BASE_URL}/models`, {
      headers: API_KEY ? { "Authorization": `Bearer ${API_KEY}` } : {},
      signal: AbortSignal.timeout(3000)
    });
    if (res.ok) {
      const body = await res.json();
      if (!Array.isArray(body?.data)) throw new Error("Response did not contain a model list");
      modelIds = body.data.map((model) => model?.id).filter((id) => typeof id === "string");
      console.log(`${THEME.success}✔ Received ${modelIds.length} model IDs${THEME.reset}`);
    } else {
      console.log(`${THEME.warning}⚠ HTTP ${res.status}${THEME.reset}`);
      await res.body?.cancel();
    }
  } catch (e) {
    console.log(`${THEME.error}✖ Could not read the model list (${e.message})${THEME.reset}`);
  }

  // 2. API Key Check
  process.stdout.write(`  Checking API Key... `);
  if (API_KEY) {
    console.log(`${THEME.success}✔ Configured${THEME.reset}`);
  } else {
    console.log(`${THEME.error}✖ Missing OPENAI_API_KEY${THEME.reset}`);
  }

  // 3. Model & Effort
  console.log(`  Project Name: ${THEME.bold}${THEME.green}${getProjectName(WORKING_DIR)}${THEME.reset}`);
  console.log(`  Active Model: ${THEME.cyan}${MODEL}${THEME.reset}`);
  console.log(`  Reasoning Effort: ${THEME.cyan}${REASONING_EFFORT || "default"}${THEME.reset}`);
  console.log(`  Working Directory: ${THEME.dim}${WORKING_DIR}${THEME.reset}`);

  // 4. Project Information & Memory
  const memory = loadProjectMemory(WORKING_DIR);
  console.log(
    `  Project Memory (cortex.md): ${
      memory && memory.cortex ? `${THEME.success}✔ Loaded (${memory.cortex.file})${THEME.reset}` : `${THEME.dim}None (run /init to create)${THEME.reset}`
    }`
  );
  console.log(
    `  Project Context (information.md): ${
      memory && memory.info ? `${THEME.success}✔ Loaded (${memory.info.file})${THEME.reset}` : `${THEME.dim}None (run /scan to create)${THEME.reset}`
    }`
  );

  // 5. Git Status
  const branch = getGitBranch();
  console.log(`  Git Repository: ${branch ? `${THEME.success}✔ Branch: ${branch}${THEME.reset}` : `${THEME.dim}Not a git repo${THEME.reset}`}`);

  console.log(`\n${THEME.brand}● Summary:${THEME.reset}`);
  if (!modelIds) {
    console.log("  Check the endpoint URL, service status, and credentials.\n");
  } else if (!modelIds.includes(MODEL)) {
    console.log(`  The endpoint did not list "${MODEL}". Check the model ID with your provider.`);
    if (modelIds.length) console.log(`  Listed models include ${modelIds.slice(0, 8).join(", ")}.`);
  } else {
    console.log(`  The model list includes "${MODEL}".\n`);
  }
  return Boolean(modelIds && API_KEY);
}

function handleGitCommand() {
  const branch = getGitBranch();
  if (!branch) {
    console.log(`\n${THEME.dim}Working directory is not inside a git repository.${THEME.reset}\n`);
    return;
  }

  console.log(`\n${THEME.brand}● Git Status [Branch: ${branch}]${THEME.reset}`);
  try {
    const options = { cwd: WORKING_DIR, stdio: ["ignore", "pipe", "ignore"], timeout: 5000 };
    const status = execFileSync("git", ["status", "--short", "--branch"], options).toString().trimEnd();
    const entries = status.split(/\r?\n/).filter((line) => !line.startsWith("##") && line);
    if (entries.length) {
      console.log(entries.map((line) => `  ${line}`).join("\n"));
    } else {
      console.log(`  ${THEME.success}Working tree clean.${THEME.reset}`);
    }

    console.log(`\n${THEME.dim}Recent Commits:${THEME.reset}`);
    if (status.startsWith("## No commits yet")) {
      console.log("  No commits yet.");
    } else {
      const log = execFileSync("git", ["log", "-n", "3", "--oneline"], options).toString().trim();
      console.log(log.split("\n").map(l => `  ${THEME.dim}${l}${THEME.reset}`).join("\n"));
    }
  } catch (err) {
    console.log(`  ${THEME.error}Error querying git: ${err.message}${THEME.reset}`);
  }
  console.log("");
}

// ─────────────────────────────────────────────────────────────
// 11. Interactive Cortex TUI & REPL
// ─────────────────────────────────────────────────────────────
function deleteWordLeft(line, cursor) {
  if (cursor <= 0) return { line, cursor };
  let i = cursor;
  while (i > 0 && /\s/.test(line[i - 1])) {
    i--;
  }
  while (i > 0 && !/\s/.test(line[i - 1])) {
    i--;
  }
  const newLine = line.slice(0, i) + line.slice(cursor);
  return { line: newLine, cursor: i };
}

function getPromptHeaderString() {
  const project = getProjectName(WORKING_DIR);
  const branch = getGitBranch();
  const gitPart = branch ? ` ${THEME.dim}[${branch}]${THEME.reset}` : "";
  const sessionPart = (currentSessionTitle && currentSessionTitle !== "New Session")
    ? ` ${THEME.dim}|${THEME.reset} ${THEME.cyan}"${currentSessionTitle}"${THEME.reset}`
    : "";
  return `${THEME.brand}╭─ ${THEME.bold}${project}${THEME.reset}${gitPart}${sessionPart} ${THEME.dim}(${MODEL})${THEME.reset}`;
}

const PROMPT_PRIMARY = `${THEME.brand}╰─❯${THEME.reset} `;
const PROMPT_CONTINUATION = `${THEME.brand}  │${THEME.reset} `;

function getPromptString() {
  return PROMPT_PRIMARY;
}

function printPromptHeader() {
  console.log(getPromptHeaderString());
}

function stripAnsi(str) {
  return (str || "").replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "");
}

function printBoxLine(content, width) {
  const visibleLen = stripAnsi(content).length;
  const padding = Math.max(0, width - visibleLen - 4);
  console.log(`${THEME.brand}│${THEME.reset}  ${content}${" ".repeat(padding)}  ${THEME.brand}│${THEME.reset}`);
}

function printCortexBanner() {
  const width = Math.min(getTermWidth() - 2, 74);
  const branch = getGitBranch();
  const memory = loadProjectMemory(WORKING_DIR);
  const projectName = getProjectName(WORKING_DIR);

  console.log(`\n${THEME.brand}╭${"─".repeat(width)}╮${THEME.reset}`);
  printBoxLine(`${THEME.brand}${THEME.bold}● Cortex CLI${THEME.reset} ${THEME.dim}(v${VERSION})${THEME.reset}`, width);
  printBoxLine(`Project: ${THEME.bold}${THEME.green}${projectName}${THEME.reset}`, width);
  printBoxLine(`Dir: ${THEME.white}${path.basename(WORKING_DIR)}${THEME.reset}${branch ? `  ${THEME.dim}|${THEME.reset}  Git: ${THEME.magenta}${branch}${THEME.reset}` : ""}  ${THEME.dim}|${THEME.reset}  Approvals: ${AUTO_APPROVE ? `${THEME.success}auto${THEME.reset}` : `${THEME.warning}confirm${THEME.reset}`}`, width);
  printBoxLine(`Model: ${THEME.cyan}${MODEL}${THEME.reset}  ${THEME.dim}|${THEME.reset}  Effort: ${THEME.cyan}${REASONING_EFFORT || "high"}${THEME.reset}  ${THEME.dim}|${THEME.reset}  Max Turns: ${THEME.cyan}${MAX_TURNS}${THEME.reset}`, width);
  if (currentSessionTitle && currentSessionTitle !== "New Session") {
    printBoxLine(`Session: ${THEME.cyan}${currentSessionTitle}${THEME.reset} ${THEME.dim}(${currentSessionId})${THEME.reset}`, width);
  }
  if (memory && (memory.cortex || memory.info)) {
    const memFile = memory.cortex ? memory.cortex.file : memory.info.file;
    printBoxLine(`Memory: ${THEME.success}✔ ${memFile}${THEME.reset}`, width);
  } else {
    printBoxLine(`Memory: ${THEME.dim}None (run /init to generate cortex.md)${THEME.reset}`, width);
  }
  console.log(`${THEME.brand}╰${"─".repeat(width)}╯${THEME.reset}`);
  console.log(`${THEME.dim}Prompt: ${THEME.bold}Enter${THEME.dim} to send, ${THEME.brand}${THEME.bold}ctrl+j${THEME.reset} ${THEME.dim}(or Shift+Enter) for new line, ${THEME.brand}/help${THEME.dim} for commands.${THEME.reset}\n`);
}
const printClaudeBanner = printCortexBanner;

async function startREPL() {
  await runFirstTimeOnboardingIfNeeded(initProjectFlag);
  ensureSessionsDir(getSessionsDir(WORKING_DIR));
  migrateLegacySessionsIfNeeded();

  let resumedSession = null;
  if (NEW_SESSION_FLAG) {
    // Force fresh session
  } else if (RESUME_SESSION_ID) {
    const found = findSessionByNameOrId(RESUME_SESSION_ID, WORKING_DIR);
    if (found) {
      loadSession(found);
      resumedSession = found;
    } else {
      console.log(`\n${THEME.warning}⚠️ For selected project "${path.basename(WORKING_DIR)}", no session available with provided session name "${RESUME_SESSION_ID}". Starting new session.${THEME.reset}\n`);
    }
  } else if (RESUME_FLAG) {
    const latest = getLatestSession(WORKING_DIR);
    if (latest) {
      loadSession(latest);
      resumedSession = latest;
    } else {
      console.log(`\n${THEME.warning}⚠️ For selected project "${path.basename(WORKING_DIR)}", no saved session found. Starting new session.${THEME.reset}\n`);
    }
  } else {
    // Default: Plain "node cli.js" starts a brand-new session immediately without asking about previous sessions
  }

  printClaudeBanner();
  if (resumedSession) {
    printSessionResumed(resumedSession);
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: PROMPT_PRIMARY,
    terminal: Boolean(process.stdin.isTTY)
  });
  interactiveReadline = rl;

  let multilineBuffer = [];
  let isExecuting = false;
  let lastReturnAt = 0;
  let lastCtrlJAt = 0;
  let isPasting = false;
  let pasteResetTimer = null;

  // Intercept raw stdin to detect multiline paste streams from clipboard
  if (process.stdin.isTTY) {
    process.stdin.prependListener("data", (chunk) => {
      const chunkStr = chunk ? chunk.toString() : "";
      const trimmedEnd = chunkStr.replace(/[\r\n]+$/, "");
      const hasEmbeddedNewlines = trimmedEnd.includes("\n") || trimmedEnd.includes("\r");

      if (hasEmbeddedNewlines) {
        isPasting = true;
        if (pasteResetTimer) clearTimeout(pasteResetTimer);
        pasteResetTimer = setTimeout(() => {
          isPasting = false;
        }, 150);
      }
    });
  }

  const origTtyWrite = rl._ttyWrite;
  rl._ttyWrite = function (s, key) {
    key = key || {};

    // 1. If a trailing \n from Ctrl+j arrives within 100ms (as in CRLF), swallow it so it never triggers submission!
    if (Date.now() - lastCtrlJAt < 100 && (key.sequence === "\n" || s === "\n" || key.name === "enter")) {
      return;
    }

    // 2. Identify if this key event is a newline request:
    //    - ctrl+j or Ctrl+J (explicit ctrl + small j or capital J)
    //    - ASCII 10 / LineFeed (\n, \x0a) not preceded by un-modified Return (\r)
    //    - Shift+Enter, Ctrl+Enter, or Alt+Enter
    const isExplicitCtrlJ = Boolean(key.ctrl && (key.name === "j" || key.name === "J" || key.sequence === "\x0a" || s === "\n" || s === "\x0a"));
    const isStandaloneLF = Boolean((s === "\n" || s === "\x0a" || key.sequence === "\n" || key.sequence === "\x0a" || (typeof s === "string" && s.charCodeAt(0) === 10)) && (Date.now() - lastReturnAt > 80));
    const isModifiedEnter = Boolean((key.ctrl || key.shift || key.meta) && (key.name === "return" || key.name === "enter"));

    const isCtrlJ = isExplicitCtrlJ || isStandaloneLF || isModifiedEnter;

    // 3. Ctrl+W (word deletion backward)
    const isCtrlW = Boolean(
      key.ctrl && (key.name === "w" || key.name === "W" || key.sequence === "\x17" || s === "\x17")
    );
    if (isCtrlW) {
      if (rl.cursor > 0) {
        const res = deleteWordLeft(rl.line, rl.cursor);
        rl.line = res.line;
        rl.cursor = res.cursor;
        const currentPrompt = multilineBuffer.length > 0 ? PROMPT_CONTINUATION : PROMPT_PRIMARY;
        process.stdout.write(`\r\x1b[2K${currentPrompt}${rl.line}`);
        const backDist = rl.line.length - rl.cursor;
        if (backDist > 0) {
          process.stdout.write(`\x1b[${backDist}D`);
        }
        return;
      } else if (multilineBuffer.length > 0) {
        const prev = multilineBuffer.pop();
        const res = deleteWordLeft(prev || "", (prev || "").length);
        rl.line = res.line;
        rl.cursor = res.cursor;
        const currentPrompt = multilineBuffer.length > 0 ? PROMPT_CONTINUATION : PROMPT_PRIMARY;
        process.stdout.write(`\x1b[1A\x1b[2K\r${currentPrompt}${rl.line}`);
        const backDist = rl.line.length - rl.cursor;
        if (backDist > 0) {
          process.stdout.write(`\x1b[${backDist}D`);
        }
        return;
      }
      return;
    }

    // 4. Up / Down arrow: clear multilineBuffer so history recall is clean and unpolluted
    if (key.name === "up" || key.name === "down") {
      if (multilineBuffer.length > 0) {
        multilineBuffer = [];
        rl.setPrompt(PROMPT_PRIMARY);
      }
    }

    // 5. Handle BackSpace on an empty continuation line to remove the line and return to previous line
    if (key.name === "backspace" && rl.line === "" && multilineBuffer.length > 0) {
      const prev = multilineBuffer.pop();
      rl.line = prev || "";
      rl.cursor = rl.line.length;
      const currentPrompt = multilineBuffer.length === 0 ? PROMPT_PRIMARY : PROMPT_CONTINUATION;
      process.stdout.write(
        "\x1b[1A\x1b[2K\r" +
        currentPrompt +
        rl.line
      );
      if (multilineBuffer.length === 0) {
        rl.setPrompt(PROMPT_PRIMARY);
      }
      return;
    }

    // 6. If newline requested: push current line, visually output continuation line, and do NOT submit
    if (isCtrlJ) {
      lastCtrlJAt = Date.now();
      multilineBuffer.push(rl.line);
      rl.line = "";
      rl.cursor = 0;
      rl.setPrompt(PROMPT_CONTINUATION);
      process.stdout.write("\n" + PROMPT_CONTINUATION);
      return;
    }

    // 7. Track plain Return (\r) timestamp to distinguish standalone LF from CRLF Enter
    if (key.name === "return" || s === "\r" || (typeof s === "string" && s.charCodeAt(0) === 13)) {
      lastReturnAt = Date.now();
    }

    return origTtyWrite.apply(this, arguments);
  };

  printPromptHeader();
  rl.prompt();

  async function processUserPrompt(fullText) {
    const input = fullText.trim();
    if (!input) {
      printPromptHeader();
      rl.prompt();
      return;
    }

    // Direct Shell Command: !<command>
    if (input.startsWith("!")) {
      const shellCmd = input.slice(1).trim();
      if (shellCmd) {
        isExecuting = true;
        try {
          console.log(`\n${THEME.brand}● Executing shell command:${THEME.reset} ${THEME.bold}${shellCmd}${THEME.reset}`);
          const res = await toolRunCommand({ command: shellCmd });
          if (res.stdout) process.stdout.write(res.stdout);
          if (res.stderr) process.stderr.write(`${THEME.error}${res.stderr}${THEME.reset}`);
          if (!res.success) console.error(res.error || `Command failed with exit code ${res.exit_code}.`);
        } finally {
          isExecuting = false;
        }
      }
      console.log("");
      printPromptHeader();
      rl.setPrompt(getPromptString());
      rl.prompt();
      return;
    }

    // Slash Commands
    if (input.startsWith("/")) {
      const cmd = input.split(/\s+/, 1)[0].toLowerCase();
      const val = input.slice(cmd.length).trim();

      switch (cmd) {
        case "/exit":
        case "/quit":
        case "/q":
          saveCurrentSession();
          console.log(`\n${THEME.dim}Session saved. Happy coding! 👋${THEME.reset}\n`);
          process.exit(0);
          break;

        case "/clear":
          saveCurrentSession();
          beginNewSession();
          console.clear();
          printClaudeBanner();
          console.log(`${THEME.success}✔ Conversation history cleared & context refreshed.${THEME.reset}\n`);
          break;

        case "/sessions":
        case "/history": {
          const list = getSavedSessionsList();
          if (list.length === 0) {
            console.log(`\n${THEME.dim}No saved sessions found.${THEME.reset}\n`);
          } else {
            console.log(`\n${THEME.brand}● Saved Conversation Sessions (${list.length}):${THEME.reset}\n`);
            list.slice(0, 15).forEach((s) => {
              const isCurrent = s.id === currentSessionId;
              const marker = isCurrent ? `${THEME.success}● (active)${THEME.reset}` : `${THEME.dim}○${THEME.reset}`;
              const count = s.history.filter((m) => m && m.role !== "system").length;
              const time = formatTimeAgo(s.updatedAt);
              const slug = sanitizeSessionName(s.title || s.id);
              console.log(`  ${marker} ${THEME.bold}"${s.title || "Untitled"}"${THEME.reset} ${THEME.dim}[${s.id} | ${time} | ${count} msgs]${THEME.reset}`);
              console.log(`    ${THEME.dim}↳ Resume:${THEME.reset} ${THEME.cyan}node cli.js --${slug}${THEME.reset} ${THEME.dim}or${THEME.reset} ${THEME.cyan}node cli.js --session-id ${s.id}${THEME.reset}`);
            });
            console.log(`\n${THEME.dim}In CLI:        /session-id | /resume "<name_or_id>" | /rename <new-name> | /new${THEME.reset}\n`);
          }
          break;
        }

        case "/session-id":
        case "/sessionid":
        case "/session_id":
        case "/id": {
          const msgCount = history.filter((m) => m && m.role !== "system").length;
          const cleanSlug = sanitizeSessionName(currentSessionTitle || currentSessionId);
          console.log(`\n${THEME.brand}● Active Session Information:${THEME.reset}`);
          console.log(`  ${THEME.cyan}Session ID:${THEME.reset}          ${THEME.bold}${currentSessionId}${THEME.reset}`);
          console.log(`  ${THEME.cyan}Session Name:${THEME.reset}        ${THEME.bold}"${currentSessionTitle}"${THEME.reset}${isCustomNamed ? "" : ` ${THEME.dim}(default name - use /rename <name> to customize)${THEME.reset}`}`);
          console.log(`  ${THEME.cyan}Messages in Context:${THEME.reset} ${msgCount}`);
          console.log(`  ${THEME.cyan}Project Directory:${THEME.reset}   ${WORKING_DIR}`);
          console.log(`\n${THEME.dim}Use any of these commands from terminal to open this session:${THEME.reset}`);
          console.log(`  ${THEME.brand}node cli.js --session-id ${currentSessionId}${THEME.reset}`);
          console.log(`  ${THEME.brand}node cli.js --session-id${THEME.reset} ${THEME.dim}(resumes current/latest session)${THEME.reset}`);
          if (isCustomNamed && currentSessionTitle && currentSessionTitle !== "New Session") {
            console.log(`  ${THEME.brand}node cli.js --${cleanSlug}${THEME.reset}`);
            console.log(`  ${THEME.cyan}node cli.js --session ${cleanSlug}${THEME.reset}`);
          }
          console.log("");
          break;
        }

        case "/resume":
        case "/load":
        case "/continue": {
          if (val) {
            const found = findSessionByNameOrId(val);
            if (found) {
              saveCurrentSession();
              loadSession(found);
              printSessionResumed(found);
            } else {
              console.log(`\n${THEME.error}❌ Session "${val}" not found. Type /sessions to list available sessions.${THEME.reset}\n`);
            }
          } else {
            const latest = getLatestSession();
            if (latest) {
              saveCurrentSession();
              loadSession(latest);
              printSessionResumed(latest);
            } else {
              console.log(`\n${THEME.dim}No saved sessions available to resume.${THEME.reset}\n`);
            }
          }
          break;
        }

        case "/rename":
        case "/name": {
          let newSessionName = val;
          let targetIdentifier = null;

          if (!newSessionName) {
            const inputName = await askConsoleQuestion(`\n  ${THEME.brand}Enter new session name${THEME.reset} [current: "${currentSessionTitle}"]: `);
            if (inputName && inputName.trim()) {
              newSessionName = inputName.trim();
            } else {
              console.log(`${THEME.dim}Rename cancelled.${THEME.reset}\n`);
              rl.setPrompt(getPromptString());
              break;
            }
          }

          if (newSessionName.includes("->")) {
            const parts = newSessionName.split("->");
            targetIdentifier = parts[0].trim();
            newSessionName = parts.slice(1).join("->").trim();
          }

          const res = renameSession(newSessionName, targetIdentifier);
          if (res.success) {
            rl.setPrompt(getPromptString());
            console.log(`\n${THEME.success}✔ Session renamed to:${THEME.reset} ${THEME.bold}"${res.title}"${THEME.reset} ${THEME.dim}(${res.id})${THEME.reset}`);
            console.log(`\n${THEME.dim}Use any of these commands to start/resume this session:${THEME.reset}`);
            console.log(`  ${THEME.brand}node cli.js --${res.title}${THEME.reset}`);
            console.log(`  ${THEME.cyan}node cli.js --session-id ${res.id}${THEME.reset}`);
            console.log(`  ${THEME.cyan}node cli.js --session ${res.title}${THEME.reset}`);
            console.log(`  ${THEME.dim}(Inside CLI: /resume "${res.title}")${THEME.reset}\n`);
          } else {
            console.log(`\n${THEME.error}❌ ${res.error}${THEME.reset}\n`);
          }
          break;
        }

        case "/new":
        case "/reset": {
          saveCurrentSession();
          beginNewSession();
          console.log(`\n${THEME.success}✔ Started a new conversation session.${THEME.reset} ${THEME.dim}(Previous session saved)${THEME.reset}\n`);
          break;
        }

        case "/save":
        case "/title": {
          if (val) {
            const res = renameSession(val);
            if (res.success) {
              console.log(`\n${THEME.success}✔ Session saved and renamed to:${THEME.reset} ${THEME.bold}"${res.title}"${THEME.reset} ${THEME.dim}(${res.id})${THEME.reset}`);
              console.log(`\n${THEME.dim}Use any of these commands to start/resume this session:${THEME.reset}`);
              console.log(`  ${THEME.brand}node cli.js --${res.title}${THEME.reset}`);
              console.log(`  ${THEME.cyan}node cli.js --session-id ${res.id}${THEME.reset}`);
              console.log(`  ${THEME.cyan}node cli.js --session ${res.title}${THEME.reset}\n`);
            } else {
              console.log(`\n${THEME.error}❌ ${res.error}${THEME.reset}\n`);
            }
          } else {
            if (!saveCurrentSession(true)) break;
            const clean = sanitizeSessionName(currentSessionTitle || currentSessionId);
            console.log(`\n${THEME.success}✔ Active session saved:${THEME.reset} ${THEME.bold}"${currentSessionTitle}"${THEME.reset} ${THEME.dim}(${currentSessionId})${THEME.reset}`);
            console.log(`\n${THEME.dim}Use any of these commands to start/resume this session:${THEME.reset}`);
            console.log(`  ${THEME.brand}node cli.js --session-id ${currentSessionId}${THEME.reset}`);
            console.log(`  ${THEME.brand}node cli.js --session-id${THEME.reset} ${THEME.dim}(resumes current session)${THEME.reset}`);
            if (isCustomNamed && currentSessionTitle && currentSessionTitle !== "New Session") {
              console.log(`  ${THEME.brand}node cli.js --${clean}${THEME.reset}`);
            }
            console.log("");
          }
          break;
        }

        case "/scan":
        case "/reindex":
        case "/analyze":
          scanProject();
          break;
        case "/info":
        case "/context": {
          const memory = loadProjectMemory(WORKING_DIR);
          if (memory && memory.info) {
            console.log(`\n${THEME.brand}● Foundational Project Context (${memory.info.file}):${THEME.reset}\n`);
            console.log(memory.info.content + "\n");
          } else {
            console.log(`\n${THEME.warning}⚠️ No information.md file found in ${WORKING_DIR}.${THEME.reset}`);
            console.log(`${THEME.dim}Type /scan to deeply analyze all project files and generate information.md.${THEME.reset}\n`);
          }
          break;
        }

        case "/init":
        case "/in":
          await handleInitCommand(val);
          break;

        case "/memory":
        case "/rules": {
          const memory = loadProjectMemory(WORKING_DIR);
          if (memory && (memory.cortex || memory.claude)) {
            const activeMem = memory.cortex || memory.claude;
            console.log(`\n${THEME.brand}● Project Memory (${activeMem.file}):${THEME.reset}\n`);
            console.log(activeMem.content);
            console.log("");
          } else if (memory && memory.info) {
            console.log(`\n${THEME.brand}● Project Context (${memory.info.file}):${THEME.reset}\n`);
            console.log(memory.info.content);
            console.log("");
          } else {
            console.log(`\n${THEME.warning}⚠️ No cortex.md found in ${WORKING_DIR}.${THEME.reset}`);
            console.log(`${THEME.dim}Type /init (or /in) to automatically create cortex.md for this project.${THEME.reset}\n`);
          }
          break;
        }

        case "/compact":
        case "/summarize": {
          isExecuting = true;
          try {
            await handleCompactCommand();
          } finally {
            isExecuting = false;
          }
          break;
        }

        case "/project":
        case "/setup": {
          const previousDir = WORKING_DIR;
          saveCurrentSession();
          isExecuting = true;
          try {
            await runFirstTimeOnboardingIfNeeded(true);
            if (WORKING_DIR !== previousDir) beginNewSession();
          } finally {
            isExecuting = false;
          }
          rl.setPrompt(getPromptString());
          break;
        }

        case "/tokens":
        case "/cost":
        case "/stats":
          console.log(`\n${THEME.brand}● Session Statistics:${THEME.reset}`);
          console.log(`  Session ID         : ${currentSessionId}`);
          console.log(`  Session Title      : "${currentSessionTitle}"`);
          console.log(`  Messages in Context: ${history.length - 1} (excluding system prompt)`);
          console.log(`  Estimated Context  : ~${Math.ceil(JSON.stringify(history).length / 4).toLocaleString()} tokens (4 characters per token)`);
          console.log(`  Reported API Usage : ${usage.reportedRequests ? `${usage.reportedTokens.toLocaleString()} tokens across ${usage.reportedRequests}/${usage.requests} completed requests` : "Token counts unavailable from provider"}`);
          console.log(`  Active Model       : ${MODEL}`);
          console.log(`  Reasoning Effort   : ${REASONING_EFFORT}`);
          console.log(`  Max Turns / Prompt : ${MAX_TURNS}`);
          console.log(`  Auto-Approve       : ${AUTO_APPROVE ? "Enabled" : "Disabled (Confirming)"}\n`);
          break;

        case "/doctor":
          await handleDoctorCommand();
          break;

        case "/git":
          handleGitCommand();
          break;

        case "/pwd":
        case "/cwd":
          console.log(`\n📂 Current Directory: ${THEME.bold}${WORKING_DIR}${THEME.reset}\n`);
          break;

        case "/cd":
          if (val) {
            const newDir = resolvePath(val.replace(/^["']|["']$/g, ""));
            if (fs.existsSync(newDir) && fs.statSync(newDir).isDirectory()) {
              saveCurrentSession();
              WORKING_DIR = newDir;
              beginNewSession();
              rl.setPrompt(getPromptString());
              console.log(`\n📂 Working directory updated to: ${THEME.bold}${WORKING_DIR}${THEME.reset} [Project: ${THEME.bold}${THEME.green}${getProjectName(WORKING_DIR)}${THEME.reset}]\n`);
            } else {
              console.log(`\n${THEME.error}❌ Directory not found: ${val}${THEME.reset}\n`);
            }
          } else {
            console.log(`\nUsage: /cd <directory_path>\n`);
          }
          break;

        case "/ls":
        case "/dir": {
          const res = toolListDirectory({ path: val.replace(/^["']|["']$/g, "") || "." });
          console.log(`\n${res.success ? res.items || "Directory is empty." : res.error}\n`);
          break;
        }

        case "/read":
        case "/cat": {
          if (val) {
            const res = toolReadFile({ path: val.replace(/^["']|["']$/g, "") });
            if (res.success) {
              console.log(`\n${res.content}\n`);
            } else {
              console.log(`\n${THEME.error}❌ ${res.error}${THEME.reset}\n`);
            }
          } else {
            console.log(`\nUsage: /read <file_path>\n`);
          }
          break;
        }

        case "/model":
          if (val) {
            MODEL = val;
            rl.setPrompt(getPromptString());
            console.log(`\n🔄 Switched active model to: ${THEME.cyan}${MODEL}${THEME.reset}\n`);
          } else {
            console.log(`\nActive model: ${THEME.cyan}${MODEL}${THEME.reset}. Usage: /model <name>\n`);
          }
          break;

        case "/effort": {
          const eff = val.toLowerCase();
          if (["high", "medium", "low", "none", "off"].includes(eff)) {
            REASONING_EFFORT = eff === "off" ? "none" : eff;
            console.log(`\n⚙️ Reasoning effort set to: ${THEME.cyan}${REASONING_EFFORT}${THEME.reset}\n`);
          } else {
            console.log(`\nUsage: /effort high | medium | low | none | off\n`);
          }
          break;
        }

        case "/permissions":
        case "/permission": {
          const mode = val.toLowerCase();
          if (mode === "auto" || mode === "auto-approve" || mode === "yes") {
            AUTO_APPROVE = true;
            console.log(`\n✔ Auto-approval enabled. Tools will execute automatically.\n`);
          } else if (mode === "confirm" || mode === "strict" || mode === "ask") {
            AUTO_APPROVE = false;
            console.log(`\n✔ Strict permissions enabled. The CLI will ask before executing tools.\n`);
          } else if (!mode) {
            AUTO_APPROVE = !AUTO_APPROVE;
            console.log(`\nPermissions toggled: Auto-approve is now ${AUTO_APPROVE ? "ON" : "OFF (Confirming)"}.\n`);
          } else {
            console.log("\nUsage: /permissions auto | confirm\n");
          }
          break;
        }

        case "/diff":
          SHOW_DIFFS = val === "off" ? false : true;
          console.log(`\nVisual diffs ${SHOW_DIFFS ? "enabled" : "disabled"}.\n`);
          break;

        case "/turns":
        case "/iterations":
        case "/max-turns": {
          if (val) {
            const parsedTurns = parseInt(val, 10);
            if (!isNaN(parsedTurns) && parsedTurns > 0) {
              MAX_TURNS = parsedTurns;
              console.log(`\n✔ Tool iteration limit updated to ${THEME.bold}${MAX_TURNS}${THEME.reset} turns per prompt.\n`);
            } else {
              console.log(`\n${THEME.error}Please provide a positive integer, e.g. /turns 100${THEME.reset}\n`);
            }
          } else {
            console.log(`\nTool iteration limit: ${THEME.bold}${MAX_TURNS}${THEME.reset} turns per prompt. (To change, use /turns <number>)\n`);
          }
          break;
        }

        case "/multiline":
        case "/paste":
        case "/m":
          inBlockMode = true;
          blockDelimiter = "COMMAND";
          console.log(`\n${THEME.brand}╭─ Multi-line Input Mode ──────────────────────────────╮${THEME.reset}`);
          console.log(`${THEME.dim}│ Type or paste your prompt across multiple lines.     │${THEME.reset}`);
          console.log(`${THEME.dim}│ • Type ${THEME.brand}/submit${THEME.dim} (or /send) on a new line to send.  │${THEME.reset}`);
          console.log(`${THEME.dim}│ • Type ${THEME.warning}/cancel${THEME.dim} to abort.                       │${THEME.reset}`);
          console.log(`${THEME.brand}╰──────────────────────────────────────────────────────╯${THEME.reset}`);
          rl.setPrompt(`${THEME.brand}  │${THEME.reset} `);
          rl.prompt();
          return;

        case "/help":
          console.log(`
${THEME.brand}${THEME.bold}Cortex CLI - Available Commands:${THEME.reset}

${THEME.bold}Multi-Line Prompting (Active by Default):${THEME.reset}
  ${THEME.brand}ctrl+j${THEME.reset} (or ${THEME.brand}Shift+Enter${THEME.reset})  Add new line to prompt (small j, multi-line on by default)
  ${THEME.brand}Enter${THEME.reset}                  Submit and execute active prompt
  ${THEME.brand}BackSpace${THEME.reset}              Pressing backspace on empty line removes it and returns to previous line
  ${THEME.dim}Clipboard Paste${THEME.reset}        Multi-line pasted code is automatically buffered & sent
  ${THEME.brand}"""${THEME.reset} or ${THEME.brand}\`\`\`${THEME.reset}             Optional block wrapper syntax (type """ or \`\`\` to open/close)

${THEME.bold}Session Continuity & History:${THEME.reset}
  ${THEME.brand}/sessions${THEME.reset}              List all saved conversation sessions
  ${THEME.brand}/session-id${THEME.reset}            Display active session ID and direct restart commands
  ${THEME.brand}/rename <name>${THEME.reset}         Rename active session (spaces auto-convert to hyphens)
  ${THEME.brand}/resume [name|id]${THEME.reset}      Resume or switch to a session by name or ID
  ${THEME.brand}/new${THEME.reset}                   Start a fresh conversation session
  ${THEME.brand}/save [title]${THEME.reset}          Save or rename active session

${THEME.bold}Engineering & Context:${THEME.reset}
  ${THEME.brand}/scan${THEME.reset}                 Deeply inspect project files and regenerate information.md
  ${THEME.brand}/info${THEME.reset}                 View foundational project context loaded from information.md
  ${THEME.brand}/project${THEME.reset}              Re-run project setup wizard and switch target project folder
  ${THEME.brand}/init [path] [--force]${THEME.reset}   Inspect a project and write cortex.md
  ${THEME.brand}/memory${THEME.reset}               View active project memory loaded from cortex.md
  ${THEME.brand}/compact${THEME.reset}              Compact conversation history to conserve context
  ${THEME.brand}/tokens${THEME.reset}               Show estimated context and provider-reported token usage
  ${THEME.brand}/clear${THEME.reset}                Clear history and refresh agent context
  ${THEME.brand}/doctor${THEME.reset}               Test endpoint, model, and system health
  ${THEME.brand}/git${THEME.reset}                  Show git branch, working tree status, and recent log

${THEME.bold}Settings & Model Control:${THEME.reset}
  ${THEME.brand}/model <name>${THEME.reset}         Switch active model (e.g. gemini-3.8-flash, auto)
  ${THEME.brand}/effort <level>${THEME.reset}       Set reasoning effort (high | medium | low | off)
  ${THEME.brand}/turns [n]${THEME.reset}            View or set tool iteration limit (default: 100)
  ${THEME.brand}/permissions${THEME.reset}          Toggle tool auto-approval (auto | confirm)
  ${THEME.brand}/diff [on|off]${THEME.reset}        Toggle colored file edit diffs

${THEME.bold}Navigation & Inspection:${THEME.reset}
  ${THEME.brand}/pwd${THEME.reset}                  Print current working directory
  ${THEME.brand}/cd <path>${THEME.reset}            Change working directory
  ${THEME.brand}/ls [path]${THEME.reset}            List files and directories
  ${THEME.brand}/read <file>${THEME.reset}          Display file contents with line numbers
  ${THEME.brand}!${THEME.dim}<cmd>${THEME.reset}                 Run direct shell command (e.g. !npm test)
  ${THEME.brand}/exit${THEME.reset}, ${THEME.brand}/quit${THEME.reset}         Exit the CLI session
`);
          break;

        default:
          console.log(`\n${THEME.dim}Unknown command: ${cmd}. Type /help for available commands.${THEME.reset}\n`);
      }

      printPromptHeader();
      rl.setPrompt(getPromptString());
      rl.prompt();
      return;
    }

    // Run Agent Loop for User Instruction
    isExecuting = true;
    try {
      await runAgentLoop(input);
    } catch (err) {
      console.log(`\n${THEME.error}Fatal execution error:${THEME.reset} ${err.message}\n`);
    } finally {
      isExecuting = false;
      printPromptHeader();
      rl.setPrompt(getPromptString());
      rl.prompt();
    }
  }

  let inBlockMode = false;
  let blockDelimiter = null; // '"""', "'''", '```', or 'COMMAND'

  async function flushBuffer() {
    const fullText = multilineBuffer.join("\n").trim();
    multilineBuffer = [];
    rl.setPrompt(PROMPT_PRIMARY);
    if (fullText) {
      if (rl.history && rl.history.length > 0) {
        rl.history[0] = fullText;
      }
      await processUserPrompt(fullText);
    } else {
      printPromptHeader();
      rl.prompt();
    }
  }

  // Handle multi-line, paste, block delimiters, and continuation lines
  async function handleLine(line) {

    // 1. In active explicit multi-line block mode
    if (inBlockMode) {
      const trimmed = line.trim();

      // Check for cancel
      if (trimmed === "/cancel") {
        inBlockMode = false;
        blockDelimiter = null;
        multilineBuffer = [];
        console.log(`\n${THEME.warning}Multi-line input cancelled.${THEME.reset}\n`);
        printPromptHeader();
        rl.setPrompt(getPromptString());
        rl.prompt();
        return;
      }

      // Check for submit command
      if (trimmed === "/submit" || trimmed === "/send" || trimmed === "/done") {
        inBlockMode = false;
        blockDelimiter = null;
        rl.setPrompt(getPromptString());
        await flushBuffer();
        return;
      }

      // Check for closing delimiter if opened via """ or ```
      if (blockDelimiter && blockDelimiter !== "COMMAND") {
        if (trimmed === blockDelimiter || trimmed.endsWith(blockDelimiter)) {
          const cutIndex = line.lastIndexOf(blockDelimiter);
          const remainingContent = line.slice(0, cutIndex);
          if (remainingContent.trim()) {
            multilineBuffer.push(remainingContent);
          }
          inBlockMode = false;
          blockDelimiter = null;
          rl.setPrompt(getPromptString());
          await flushBuffer();
          return;
        }
      }

      // Regular line inside multi-line block
      multilineBuffer.push(line);
      rl.setPrompt(`${THEME.brand}  │${THEME.reset} `);
      rl.prompt();
      return;
    }

    // 2. Detect opening explicit multi-line block syntax: """ or ``` or '''
    const blockMatch = line.match(/^("""|```|''')/);
    if (blockMatch) {
      const delim = blockMatch[1];
      const afterDelim = line.slice(delim.length);

      // Check if closing delimiter is on the same line (e.g. """ hello world """)
      const closeIdx = afterDelim.lastIndexOf(delim);
      if (closeIdx !== -1) {
        const fullContent = afterDelim.slice(0, closeIdx).trim();
        if (fullContent) {
          await processUserPrompt(fullContent);
        } else {
          printPromptHeader();
          rl.prompt();
        }
        return;
      }

      // Enter multi-line block mode
      inBlockMode = true;
      blockDelimiter = delim;
      multilineBuffer = [];
      if (afterDelim.trim()) {
        multilineBuffer.push(afterDelim.trim());
      }
      console.log(`\n${THEME.brand}╭─ Multi-line Block (${delim}) ────────────────────────╮${THEME.reset}`);
      console.log(`${THEME.dim}│ Type your prompt. Close with ${THEME.brand}${delim}${THEME.dim} to send.   │${THEME.reset}`);
      console.log(`${THEME.dim}│ Type ${THEME.warning}/cancel${THEME.dim} to abort.                             │${THEME.reset}`);
      console.log(`${THEME.brand}╰─────────────────────────────────────────────────────╯${THEME.reset}`);
      rl.setPrompt(`${THEME.brand}  │${THEME.reset} `);
      rl.prompt();
      return;
    }

    // 3. Trailing backslash continuation
    if (line.endsWith("\\")) {
      multilineBuffer.push(line.slice(0, -1));
      rl.setPrompt(`${THEME.dim}... ${THEME.reset}`);
      rl.prompt();
      return;
    }

    // 4. Handle multiline paste stream (do NOT auto-submit, allow user to add more info)
    if (isPasting) {
      multilineBuffer.push(line);
      process.stdout.write(`\n${PROMPT_CONTINUATION}`);
      rl.setPrompt(PROMPT_CONTINUATION);
      return;
    }

    // 5. Normal line submission (Enter pressed)
    multilineBuffer.push(line);

    // Instant execution for single-line slash commands and direct shell commands
    if (multilineBuffer.length === 1 && (line.trim().startsWith("/") || line.trim().startsWith("!"))) {
      const singleCmd = multilineBuffer[0];
      multilineBuffer = [];
      await processUserPrompt(singleCmd);
      return;
    }

    const fullText = multilineBuffer.join("\n").trim();
    multilineBuffer = [];
    rl.setPrompt(PROMPT_PRIMARY);

    if (fullText) {
      if (rl.history && rl.history.length > 0) {
        rl.history[0] = fullText;
      }
      await processUserPrompt(fullText);
    } else {
      printPromptHeader();
      rl.prompt();
    }
  }

  let lineQueue = Promise.resolve();
  rl.on("line", (line) => {
    const reportError = (err) => console.error(`Command failed: ${err.message}`);
    if (!process.stdin.isTTY) {
      lineQueue = lineQueue.then(() => handleLine(line)).catch(reportError);
    } else if (!isExecuting) {
      lineQueue = handleLine(line).catch(reportError);
    }
  });

  // Ctrl+C Handling
  let lastSigint = 0;
  rl.on("SIGINT", () => {
    if (cancelConsoleQuestion) {
      cancelConsoleQuestion();
      return;
    }
    if (activeChildProcess) {
      console.log(`\n${THEME.warning}⚠️ Terminating active child process...${THEME.reset}`);
      activeChildProcess.kill();
      activeChildProcess = null;
      return;
    }

    if (activeAbortController) {
      console.log(`\n${THEME.warning}⚠️ Cancelling LLM query...${THEME.reset}`);
      activeAbortController.abort();
      return;
    }

    if (inBlockMode) {
      inBlockMode = false;
      blockDelimiter = null;
      multilineBuffer = [];
      console.log(`\n${THEME.warning}Multi-line input cancelled.${THEME.reset}\n`);
      printPromptHeader();
      rl.setPrompt(getPromptString());
      rl.prompt();
      return;
    }

    if (multilineBuffer.length > 0) {
      multilineBuffer = [];
      rl.line = "";
      rl.cursor = 0;
      console.log(`\n${THEME.warning}Multi-line input cancelled.${THEME.reset}\n`);
      printPromptHeader();
      rl.setPrompt(getPromptString());
      rl.prompt();
      return;
    }

    const now = Date.now();
    if (now - lastSigint < 1200) {
      saveCurrentSession();
      console.log(`\n${THEME.dim}Goodbye! Session saved. 👋${THEME.reset}\n`);
      process.exit(0);
    } else {
      lastSigint = now;
      console.log(`\n${THEME.dim}(Press Ctrl+C again or type /exit to quit)${THEME.reset}`);
      rl.prompt();
    }
  });

  rl.on("close", () => {
    if (process.stdin.isTTY) activeAbortController?.abort();
    lineQueue.then(() => {
      if (saveCurrentSession()) console.log(`\n${THEME.dim}Session closed.${THEME.reset}\n`);
    });
  });
}

// ─────────────────────────────────────────────────────────────
// 12. Main Entrypoint
// ─────────────────────────────────────────────────────────────
async function main() {
  if (runDoctorFlag) {
    if (!await handleDoctorCommand()) process.exitCode = 1;
    return;
  }

  if (projectDirectoryFlag && !initProjectFlag && !fs.statSync(WORKING_DIR, { throwIfNoEntry: false })?.isDirectory()) {
    console.error(`Project directory does not exist: ${WORKING_DIR}`);
    process.exitCode = 1;
    return;
  }

  if (infoProjectFlag) {
    const memory = loadProjectMemory(WORKING_DIR);
    if (memory && memory.info) {
      console.log(`\n${THEME.brand}● Foundational Project Context (${memory.info.file}):${THEME.reset}\n`);
      console.log(memory.info.content);
    } else {
      console.log(`\n${THEME.warning}⚠️ No information.md found in ${WORKING_DIR}.${THEME.reset}`);
      console.log(`Run ${THEME.cyan}node cli.js --scan${THEME.reset} to deeply inspect project files and generate it.\n`);
    }
    return;
  }

  if (initMemoryFlag) {
    const created = await handleInitCommand(initForceFlag ? "--force" : "");
    if (!created) process.exitCode = 1;
    return;
  }

  if (scanProjectFlag) {
    if (!scanProject()) process.exitCode = 1;
    return;
  }
  if (singleShotPrompt) {
    if (!API_KEY) {
      console.error(`\n${THEME.error}❌ Error: OPENAI_API_KEY environment variable is not set.${THEME.reset}`);
      process.exitCode = 1;
      return;
    }

    scanProject({ replace: false, quiet: true });
    if (!NEW_SESSION_FLAG && (RESUME_FLAG || RESUME_SESSION_ID)) {
      migrateLegacySessionsIfNeeded();
      const target = RESUME_SESSION_ID
        ? findSessionByNameOrId(RESUME_SESSION_ID, WORKING_DIR)
        : getLatestSession(WORKING_DIR);
      if (target) {
        loadSession(target);
        console.log(`${THEME.dim}Resuming session "${target.title}" for this task...${THEME.reset}`);
      } else if (RESUME_SESSION_ID) {
        console.log(`\n${THEME.warning}⚠️ For selected project "${path.basename(WORKING_DIR)}", no session available with provided session name "${RESUME_SESSION_ID}". Starting new session.${THEME.reset}\n`);
      }
    }

    console.log(`\n${THEME.brand}● Cortex CLI Task:${THEME.reset} ${THEME.bold}${singleShotPrompt}${THEME.reset}\n`);
    if (!await runAgentLoop(singleShotPrompt)) process.exitCode = 1;
    return;
  } else {
    await startREPL();
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exitCode = 1;
});
