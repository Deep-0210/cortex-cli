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
const path = require("path");
const readline = require("readline");
const { exec, execSync } = require("child_process");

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
    effort: process.env.OPENAI_EFFORT || null,
    maxTurns: process.env.MAX_TURNS || process.env.MAX_TOOL_ITERATIONS || null,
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
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        // KEY=VALUE
        const kvMatch = trimmed.match(/^([A-Za-z0-9_]+)\s*=\s*["']?(.*?)["']?$/);
        if (kvMatch) {
          const [, key, val] = kvMatch;
          if (key === "OPENAI_API_KEY" && !config.apiKey) config.apiKey = val;
          if (key === "OPENAI_BASE_URL" && !config.baseUrl) config.baseUrl = val;
          if (key === "OPENAI_MODEL" && !config.model) config.model = val;
          if (key === "PORT" && !config.baseUrl) config.baseUrl = `http://localhost:${val}/v1`;
          if ((key === "MAX_TURNS" || key === "MAX_TOOL_ITERATIONS") && !config.maxTurns) config.maxTurns = parseInt(val, 10);
          if ((key === "WORKING_DIR" || key === "PROJECT_DIR") && !config.workingDir) {
            config.workingDir = path.isAbsolute(val) ? val : path.resolve(path.dirname(envFile), val);
          }
          if (key === "REASONING_EFFORT" && !config.effort) config.effort = val;
        }

        // PowerShell style: $env:OPENAI_API_KEY = "..."
        const psKeyMatch = trimmed.match(/^\$env:([A-Za-z0-9_]+)\s*=\s*["']?(.*?)["']?$/i);
        if (psKeyMatch) {
          const [, key, val] = psKeyMatch;
          if (key.toUpperCase() === "OPENAI_API_KEY" && !config.apiKey) config.apiKey = val;
          if (key.toUpperCase() === "OPENAI_BASE_URL" && !config.baseUrl) config.baseUrl = val;
          if ((key.toUpperCase() === "MAX_TURNS" || key.toUpperCase() === "MAX_TOOL_ITERATIONS") && !config.maxTurns) config.maxTurns = parseInt(val, 10);
          if ((key.toUpperCase() === "WORKING_DIR" || key.toUpperCase() === "PROJECT_DIR") && !config.workingDir) {
            config.workingDir = path.isAbsolute(val) ? val : path.resolve(path.dirname(envFile), val);
          }
          if (key.toUpperCase() === "REASONING_EFFORT" && !config.effort) config.effort = val;
        }

        // Commented freeLLMAPI key
        if (!config.apiKey) {
          const freellmMatch = trimmed.match(/(freellmapi-[a-f0-9]{30,})/i);
          if (freellmMatch) config.apiKey = freellmMatch[1];
        }

        // Commented models or efforts
        if (!config.model) {
          const modelMatch = trimmed.match(/#\s*\/model\s+([a-zA-Z0-9_.-]+)/i);
          if (modelMatch) config.model = modelMatch[1];
        }
        if (!config.effort) {
          const effortMatch = trimmed.match(/#\s*\/effort\s+([a-zA-Z0-9_.-]+)/i);
          if (effortMatch) config.effort = effortMatch[1];
        }
      }
    } catch {}
  }

  // Fallback defaults
  if (!config.baseUrl) config.baseUrl = "http://localhost:3001/v1";
  if (!config.model) config.model = "gemini-3.8-flash";
  if (!config.effort) config.effort = "high";
  if (!config.maxTurns || isNaN(config.maxTurns)) config.maxTurns = 100;

  return config;
}

// ─────────────────────────────────────────────────────────────
// 3. CLI Configuration, Setup & Flags
// ─────────────────────────────────────────────────────────────
const CLI_CONFIG_DIR = path.join(__dirname, ".config");
const SETUP_FILE = path.join(CLI_CONFIG_DIR, "setup.json");
const LEGACY_SETUP_FILE = path.join(__dirname, ".sessions", "setup.json");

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
  if (fs.existsSync(SETUP_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(SETUP_FILE, "utf8"));
    } catch {}
  }
  if (fs.existsSync(LEGACY_SETUP_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(LEGACY_SETUP_FILE, "utf8"));
    } catch {}
  }
  return null;
}

function saveSetupConfig(config) {
  try {
    if (!fs.existsSync(CLI_CONFIG_DIR)) {
      fs.mkdirSync(CLI_CONFIG_DIR, { recursive: true });
    }
    fs.writeFileSync(SETUP_FILE, JSON.stringify(config, null, 2), "utf8");

    // Also persist setup into the project's .session folder
    if (config && config.projectDir && fs.existsSync(config.projectDir)) {
      const projSessionDir = getSessionsDir(config.projectDir);
      ensureSessionsDir(projSessionDir);
      fs.writeFileSync(path.join(projSessionDir, "setup.json"), JSON.stringify(config, null, 2), "utf8");
    }
  } catch {}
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
let AUTO_APPROVE = true;
let SHOW_DIFFS = true;

function migrateLegacySessionsIfNeeded() {
  try {
    const legacyDirs = [
      path.join(__dirname, ".sessions"),
      path.join(__dirname, ".session"),
      path.join(WORKING_DIR, ".sessions")
    ];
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

migrateLegacySessionsIfNeeded();

const args = process.argv.slice(2);
let singleShotPrompt = null;
let runDoctorFlag = false;
let initProjectFlag = false;
let initMemoryFlag = false;
let scanProjectFlag = false;
let infoProjectFlag = false;
let RESUME_FLAG = false;
let RESUME_SESSION_ID = null;
let NEW_SESSION_FLAG = false;

// Pre-scan for --dir to establish WORKING_DIR before session lookup
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--dir" && args[i + 1]) {
    WORKING_DIR = path.resolve(args[i + 1]);
  } else if (args[i].startsWith("--dir=")) {
    WORKING_DIR = path.resolve(args[i].slice("--dir=".length));
  }
}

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
    if (args[i + 1] && !args[i + 1].startsWith("-") && i + 2 >= args.length) {
      RESUME_SESSION_ID = args[++i];
    }
  } else if (arg === "--new") {
    NEW_SESSION_FLAG = true;
  } else if (arg === "--url" && args[i + 1]) {
    BASE_URL = args[++i];
  } else if (arg.startsWith("--url=")) {
    BASE_URL = arg.slice("--url=".length);
  } else if (arg === "--dir" && args[i + 1]) {
    WORKING_DIR = path.resolve(args[++i]);
  } else if (arg.startsWith("--dir=")) {
    WORKING_DIR = path.resolve(arg.slice("--dir=".length));
  } else if (arg === "--init-project" || arg === "--setup") {
    initProjectFlag = true;
  } else if (arg === "--init" || arg === "--in") {
    initMemoryFlag = true;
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
    console.log("Cortex CLI v2.5.0");
    process.exit(0);
  } else if (arg === "--help" || arg === "-h") {
    printHelpAndExit();
  } else if (arg.startsWith("freellmapi-") || arg.startsWith("sk-")) {
    API_KEY = arg;
  } else if (arg.startsWith("--") && arg.length > 2) {
    const candidate = arg.slice(2);
    RESUME_SESSION_ID = candidate;
    RESUME_FLAG = true;
  } else if (!arg.startsWith("-") && !singleShotPrompt) {
    singleShotPrompt = args.slice(i).join(" ");
    break;
  }
}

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
  --init, --in         Analyze project workspace & generate comprehensive cortex.md
  --scan               Scan project files, generate information.md, and exit
  --info               Inspect current project context and architecture
  --url <endpoint>     Custom base URL (default: http://localhost:3001/v1)
  --dir <path>         Target working directory (default: current directory)
  --confirm, -c        Require interactive confirmation before tool execution
  --auto-approve, -y   Auto-execute tools without prompting (default)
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
  /init, /in           Analyze workspace and create an in-detail cortex.md project guide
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
  try {
    const branch = execSync("git rev-parse --abbrev-ref HEAD", {
      cwd,
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 1000
    }).toString().trim();
    return branch || null;
  } catch {
    return null;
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

function askConsoleQuestion(query) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });
  return new Promise((resolve) => {
    rl.question(query, (ans) => {
      rl.close();
      resolve(ans);
    });
  });
}

function analyzeProjectCodebase(projectDir) {
  const IGNORED_DIRS = new Set([
    "node_modules", ".git", ".next", "dist", "build", ".cache", "coverage",
    ".sessions", ".session", ".turbo", ".vercel", "out", "bin", "obj", ".idea", ".vscode",
    "tmp", "temp", "vendor", "__pycache__", ".pytest_cache"
  ]);

  const IGNORED_FILES = new Set([
    "package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb",
    ".DS_Store", "Thumbs.db", "tsconfig.tsbuildinfo", "information.md",
    "cortex.md", "CORTEX.md", "CLAUDE.md", "__cortex.md"
  ]);

  const BINARY_EXTENSIONS = new Set([
    ".png", ".jpg", ".jpeg", ".gif", ".ico", ".webp", ".bmp",
    ".pdf", ".zip", ".tar", ".gz", ".woff", ".woff2", ".ttf", ".eot",
    ".mp3", ".mp4", ".mov", ".avi", ".exe", ".dll", ".so", ".dylib",
    ".map", ".tsbuildinfo", ".lock", ".bin"
  ]);

  function scan(dir, baseDir = dir, depth = 0) {
    if (depth > 6) return [];
    let items = [];
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return items;
    }

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relPath = path.relative(baseDir, fullPath).replace(/\\/g, "/");

      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        items.push({ type: "dir", name: entry.name, path: relPath, fullPath, depth });
        items = items.concat(scan(fullPath, baseDir, depth + 1));
      } else if (entry.isFile()) {
        if (IGNORED_FILES.has(entry.name)) continue;
        const ext = path.extname(entry.name).toLowerCase();
        if (BINARY_EXTENSIONS.has(ext)) continue;

        try {
          const stats = fs.statSync(fullPath);
          let lineCount = 0;
          let preview = "";
          let fullContent = "";
          if (stats.size < 500000) {
            fullContent = fs.readFileSync(fullPath, "utf8");
            const lines = fullContent.split(/\r?\n/);
            lineCount = lines.length;
            preview = lines.slice(0, 60).join("\n");
          }
          items.push({
            type: "file",
            name: entry.name,
            path: relPath,
            fullPath,
            ext,
            size: stats.size,
            lineCount,
            preview,
            fullContent,
            depth
          });
        } catch {}
      }
    }
    return items;
  }

  const items = scan(projectDir);
  const files = items.filter((i) => i.type === "file");
  const dirs = items.filter((i) => i.type === "dir");
  const totalLines = files.reduce((acc, f) => acc + (f.lineCount || 0), 0);

  const extCounts = {};
  for (const f of files) {
    const ext = f.ext || "no-ext";
    extCounts[ext] = (extCounts[ext] || 0) + 1;
  }

  // 1. Package.json analysis
  let pkg = null;
  const pkgFile = files.find((f) => f.path === "package.json");
  if (pkgFile) {
    try {
      pkg = JSON.parse(fs.readFileSync(pkgFile.fullPath, "utf8"));
    } catch {}
  }

  // 2. TypeScript / JS config
  let tsconfig = null;
  const tsconfigFile = files.find((f) => f.path === "tsconfig.json" || f.path === "jsconfig.json");
  if (tsconfigFile) {
    try {
      const raw = tsconfigFile.fullContent || fs.readFileSync(tsconfigFile.fullPath, "utf8");
      const cleaned = stripJsonComments(raw);
      tsconfig = JSON.parse(cleaned);
    } catch {}
  }

  // 3. README.md analysis
  let readmeContent = "";
  const readmeFile = files.find((f) => f.name.toLowerCase() === "readme.md");
  if (readmeFile) {
    try {
      readmeContent = fs.readFileSync(readmeFile.fullPath, "utf8");
    } catch {}
  }

  // 4. Central Config / Data Store detection
  let centralConfig = null;
  const configCandidates = files.filter(
    (f) =>
      (f.path.startsWith("src/config/") ||
        f.path.startsWith("config/") ||
        f.path.startsWith("src/data/") ||
        f.path.startsWith("data/")) &&
      (f.ext === ".ts" || f.ext === ".js" || f.ext === ".json")
  );

  for (const cf of configCandidates) {
    const content = cf.fullContent || (fs.existsSync(cf.fullPath) ? fs.readFileSync(cf.fullPath, "utf8") : "");
    if (content.includes("portfolioConfig") || content.includes("siteConfig") || content.includes("appConfig") || cf.name.includes("portfolio")) {
      centralConfig = {
        file: cf.path,
        fullPath: cf.fullPath,
        content
      };
      break;
    }
  }

  // 5. Owner / Developer detection
  let owner = null;
  if (readmeContent) {
    const devMatch = readmeContent.match(/>\s*\*\*Developer\*\*\s*:\s*([^\r\n]+)/i);
    if (devMatch && devMatch[1]) {
      owner = devMatch[1].trim();
    } else {
      const authorMatch = readmeContent.match(/(?:Developer|Author|Owner)\s*:\s*([^\r\n]+)/i);
      if (authorMatch && authorMatch[1]) owner = authorMatch[1].trim();
    }
  }
  if (!owner && centralConfig) {
    const nameMatch = centralConfig.content.match(/name\s*:\s*["']([^"']+)["']/);
    const roleMatch = centralConfig.content.match(/role\s*:\s*["']([^"']+)["']/);
    if (nameMatch && nameMatch[1]) {
      const roleStr = roleMatch && roleMatch[1] ? ` (${roleMatch[1].split("|")[0].trim()})` : "";
      owner = `${nameMatch[1]}${roleStr}`;
    }
  }
  if (!owner && pkg && pkg.author) {
    owner = typeof pkg.author === "string" ? pkg.author : pkg.author.name;
  }

  // 6. Local Dev / Start Port detection
  let devPort = null;
  if (pkg && pkg.scripts) {
    for (const cmd of Object.values(pkg.scripts)) {
      const portMatch = cmd.match(/(?:-p|--port|PORT=)\s*["']?(\d{2,5})["']?/i);
      if (portMatch && portMatch[1]) {
        devPort = portMatch[1];
        break;
      }
    }
  }

  // 7. Framework detection & Primary Stack
  const detectedFrameworks = [];
  const deps = { ...(pkg?.dependencies || {}), ...(pkg?.devDependencies || {}) };

  const nextVer = deps["next"] ? deps["next"].replace(/[\^~]/, "") : null;
  const reactVer = deps["react"] ? deps["react"].replace(/[\^~]/, "") : null;
  const tailwindVer = deps["tailwindcss"] ? (deps["tailwindcss"].includes("4") ? "Tailwind CSS v4" : "Tailwind CSS") : null;
  const tsVer = deps["typescript"] ? (deps["typescript"].includes("5") ? "TypeScript 5" : "TypeScript") : null;

  if (nextVer) detectedFrameworks.push(`Next.js ${nextVer}`);
  if (reactVer) detectedFrameworks.push(`React ${reactVer}`);
  if (tailwindVer) detectedFrameworks.push(tailwindVer);
  if (tsVer) detectedFrameworks.push(tsVer);

  if (deps["vue"]) detectedFrameworks.push(`Vue (${deps["vue"]})`);
  if (deps["@angular/core"]) detectedFrameworks.push("Angular");
  if (deps["svelte"]) detectedFrameworks.push("Svelte");
  if (deps["express"]) detectedFrameworks.push("Express");
  if (deps["@nestjs/core"]) detectedFrameworks.push("NestJS");
  if (deps["framer-motion"]) detectedFrameworks.push("Framer Motion");
  if (deps["prisma"] || deps["@prisma/client"]) detectedFrameworks.push("Prisma ORM");
  if (deps["drizzle-orm"]) detectedFrameworks.push("Drizzle ORM");

  // 8. Project description
  let description = pkg?.description;
  const prjName = pkg?.name || path.basename(projectDir);
  if (!description || description === "Software Engineering Project" || description.trim() === "") {
    if (prjName.toLowerCase().includes("portfolio") || centralConfig?.file.includes("portfolio")) {
      description = `Personal Developer Portfolio & Engineering Showcase built with ${detectedFrameworks.join(", ") || "Next.js & React"}.`;
    } else if (readmeContent) {
      const descMatch = readmeContent.match(/>\s*\*\*Description\*\*\s*:\s*([^\r\n]+)/i);
      if (descMatch) description = descMatch[1].trim();
    }
  }
  if (!description) {
    description = `Modern full-stack application built with ${detectedFrameworks.join(", ") || "Node.js"}.`;
  }

  // 9. Root Layout & Global Styles detection
  let rootLayout = null;
  const layoutFile = files.find((f) => f.path.match(/(?:src\/)?app\/layout\.[a-z0-9]+/i));
  if (layoutFile) {
    const isClient = layoutFile.preview.includes('"use client"') || layoutFile.preview.includes("'use client'");
    rootLayout = {
      file: layoutFile.path,
      type: isClient ? 'Client Component ("use client")' : "Server Component",
      desc: "Global root layout embedding `Navbar`, `Footer`, ambient `ParticleBackground`, fonts, and metadata."
    };
  }

  let globalStyles = null;
  const cssFile = files.find((f) => f.path.match(/(?:src\/)?(?:app\/)?globals?\.css/i) || f.path === "src/index.css");
  if (cssFile) {
    globalStyles = {
      file: cssFile.path,
      type: "CSS",
      desc: 'Tailwind CSS v4 `@import "tailwindcss";` and custom dark/light theme tokens.'
    };
  }

  // 10. Routes detection
  const routes = [];
  for (const f of files) {
    if (f.path.match(/(?:src\/)?app\/(.+)\/page\.[a-z0-9]+/i)) {
      const match = f.path.match(/(?:src\/)?app\/(.+)\/page\.[a-z0-9]+/i);
      const isClient = f.preview.includes('"use client"') || f.preview.includes("'use client'");
      const routePath = "/" + match[1].replace(/\\/g, "/");

      let desc = "";
      if (routePath === "/about") desc = "Comprehensive biography, professional background, development philosophy, and education history.";
      else if (routePath === "/experience") desc = "Professional experience timeline at Radixweb, role responsibilities, key achievements, and technologies used.";
      else if (routePath === "/projects") desc = "Showcase of featured and full-stack projects with technology badges, live preview links, and GitHub repositories.";
      else if (routePath === "/skills") desc = "Technical skill matrix categorized into Frontend, Backend, Databases, DevOps, and Development Tools.";
      else if (routePath === "/contact") desc = "Contact channels (verified email, LinkedIn, GitHub) embedding the interactive client form.";
      else {
        desc = `Application route for ${routePath}`;
      }

      routes.push({
        route: routePath,
        file: f.path,
        isClient: isClient ? "Client Component" : "Server Component",
        desc
      });
    } else if (f.path.match(/(?:src\/)?app\/page\.[a-z0-9]+/i)) {
      const isClient = f.preview.includes('"use client"') || f.preview.includes("'use client'");
      routes.push({
        route: "/",
        file: f.path,
        isClient: isClient ? "Client Component" : "Server Component",
        desc: "Main landing page featuring Hero presentation, animated headline, quick profile summary, and primary call-to-action buttons."
      });
    } else if (f.path.match(/(?:src\/)?pages\/(.+)\.[a-z0-9]+/i) && !f.path.includes("_app") && !f.path.includes("_document")) {
      const match = f.path.match(/(?:src\/)?pages\/(.+)\.[a-z0-9]+/i);
      const r = match[1].replace(/\\/g, "/").replace(/\/index$/, "") || "/";
      routes.push({
        route: r.startsWith("/") ? r : "/" + r,
        file: f.path,
        isClient: "Pages Router",
        desc: `Page route ${r}`
      });
    }
  }

  // Sort routes: "/" first, then alphabetically
  routes.sort((a, b) => {
    if (a.route === "/") return -1;
    if (b.route === "/") return 1;
    return a.route.localeCompare(b.route);
  });

  // 11. Components detection with Purpose & Exports
  const components = [];
  for (const f of files) {
    if (f.path.includes("components/") || f.path.includes("src/components/")) {
      const isClient = f.preview.includes('"use client"') || f.preview.includes("'use client'");
      const exportMatches = f.preview.match(/export\s+(?:default\s+)?(?:function|const|class)\s+([A-Za-z0-9_]+)/g) || [];
      const exportNames = exportMatches.map((m) => m.replace(/export\s+(default\s+)?(function|const|class)\s+/, "").trim());
      const compName = path.basename(f.name, f.ext);

      let purpose = "";
      if (compName === "Navbar") {
        purpose = "Sticky header navigation with active page indicators, smooth transitions, and mobile hamburger drawer.";
      } else if (compName === "Footer") {
        purpose = "Universal footer with quick navigation links, verified social badges, and copyright notice.";
      } else if (compName === "ContactForm") {
        purpose = "Interactive contact inquiry form with controlled inputs, status feedback, and form validation.";
      } else if (compName === "HeroAnimatedIcon") {
        purpose = "Interactive animated 3D visual card with floating badges and gradient effects on the home page.";
      } else if (compName === "ParticleBackground") {
        purpose = "Subtle, high-performance canvas-based ambient particle animation background.";
      } else if (compName === "ProjectCard") {
        purpose = "Reusable project display card with tag badges, descriptions, GitHub link, and live demo action buttons.";
      } else if (compName === "SocialIcons") {
        purpose = "Social media icon links for LinkedIn, GitHub, and Email (deep485386@gmail.com).";
      } else if (f.preview.includes("<canvas") || f.preview.includes("requestAnimationFrame")) {
        purpose = "Canvas-based animated visual background rendering.";
      } else if (f.preview.includes("<form") || f.preview.includes("onSubmit")) {
        purpose = "Interactive form component with controlled inputs and submission handling.";
      } else if (f.preview.includes("<nav") || f.preview.includes("hamburger")) {
        purpose = "Navigation header and menu drawer component.";
      } else {
        purpose = `Reusable UI component for ${compName}.`;
      }

      components.push({
        file: f.path,
        name: compName,
        exports: exportNames.join(", ") || compName,
        isClient: isClient ? "Client" : "Server",
        purpose
      });
    }
  }

  // Sort components alphabetically
  components.sort((a, b) => a.name.localeCompare(b.name));

  // 12. Central Data Store analysis details
  let centralDataAnalysis = null;
  if (centralConfig) {
    const raw = centralConfig.content;
    const bullets = [];

    // Personal info
    const nameM = raw.match(/name\s*:\s*["']([^"']+)["']/);
    const roleM = raw.match(/role\s*:\s*["']([^"']+)["']/);
    const locM = raw.match(/location\s*:\s*["']([^"']+)["']/);
    if (nameM && nameM[1]) {
      const name = nameM[1];
      const role = roleM && roleM[1] ? roleM[1].split("|")[0].trim() : "";
      const loc = locM && locM[1] ? locM[1] : "";
      bullets.push(`- **Personal Info**: Name ("${name}"), role ("${role}"), headline, location ("${loc}").`);
    }

    // Contact & Socials
    const emailM = raw.match(/email\s*:\s*["']([^"']+)["']/);
    const ghM = raw.match(/github\s*:\s*["']([^"']+)["']/);
    const liM = raw.match(/linkedin\s*:\s*["']([^"']+)["']/);
    if (emailM || ghM || liM) {
      bullets.push(
        `- **Contact & Socials**: Email (\`${emailM ? emailM[1] : ""}\`), GitHub (\`${ghM ? ghM[1] : ""}\`), LinkedIn (\`${liM ? liM[1] : ""}\`).`
      );
    }

    // About section
    if (raw.includes("about:") || raw.includes("bioParagraph")) {
      bullets.push(`- **About Section**: Multi-paragraph bio highlighting full-stack engineering, performance optimization, and clean architecture.`);
    }

    // Experience
    if (raw.includes("experience:") || raw.includes("Experience")) {
      bullets.push(`- **Experience Records**: Timeline of roles, responsibilities, and achievements at Radixweb.`);
    }

    // Projects
    if (raw.includes("projects:") || raw.includes("Project")) {
      bullets.push(`- **Projects Catalog**: Array of \`Project\` objects (title, description, tags, GitHub link, live preview URL, featured flag).`);
    }

    // Skills
    if (raw.includes("skills:") || raw.includes("SkillCategory")) {
      bullets.push(`- **Skill Matrix**: Array of \`SkillCategory\` items (Frontend, Backend, Databases, Tools).`);
    }

    centralDataAnalysis = {
      file: centralConfig.file,
      bullets
    };
  }

  // 13. Tree structure generation
  const treeLines = buildAnnotatedDirectoryTree(projectDir, files, dirs);

  return {
    projectName: prjName,
    version: pkg?.version || "1.0.0",
    owner,
    description,
    totalFiles: files.length,
    totalLines,
    extCounts,
    pkg,
    tsconfig,
    devPort,
    detectedFrameworks,
    rootLayout,
    globalStyles,
    routes,
    components,
    centralDataAnalysis,
    treeLines,
    files,
    dirs
  };
}

// ─────────────────────────────────────────────────────────────
// Dependency Dictionary & Smart Analysis Helpers
// ─────────────────────────────────────────────────────────────
const DEPENDENCY_KNOWLEDGE_BASE = {
  // Core Frameworks & Runtimes
  "next": "React framework utilizing App Router architecture, Server Components, and optimized image/font loading.",
  "react": "React 19 core library.",
  "react-dom": "React 19 DOM renderer.",
  "vue": "Progressive JavaScript framework for building reactive user interfaces.",
  "nuxt": "Intuitive Vue framework for full-stack and SSR web applications.",
  "@angular/core": "Enterprise TypeScript-based web application framework.",
  "svelte": "Cybernetically enhanced web apps with compile-time reactivity.",
  "@sveltejs/kit": "Full-stack application framework for Svelte.",
  "astro": "Content-driven web framework designed for speed and content islands.",
  "remix": "Full-stack web framework focused on web standards and modern UX.",
  "express": "Fast, unopinionated, minimalist web framework for Node.js.",
  "fastify": "High-performance, low-overhead web framework for Node.js.",
  "koa": "Next generation web framework designed by the team behind Express.",
  "hono": "Ultrafast, lightweight web standards framework for edge and Node.js.",
  "@nestjs/core": "Progressive Node.js framework for building efficient and scalable enterprise backends.",

  // Icons & UI Libraries
  "lucide-react": "Modern feather-derived vector icons used across navigation, social links, and cards.",
  "lucide-vue-next": "Lucide vector icon library for Vue 3.",
  "@radix-ui/react-slot": "Radix UI composable primitive slot component.",
  "@radix-ui/react-dialog": "Radix UI accessible modal dialog primitive.",
  "@radix-ui/react-dropdown-menu": "Radix UI accessible dropdown menu primitive.",
  "framer-motion": "Production-ready motion and gesture library for React.",
  "@heroicons/react": "Handcrafted SVG icons by the makers of Tailwind CSS.",
  "react-icons": "Popular icon library aggregating FontAwesome, Material, and Feather icons.",

  // Styling & PostCSS
  "tailwindcss": "Modern utility-first CSS framework v4 engine.",
  "@tailwindcss/postcss": "PostCSS plugin integrating Tailwind CSS v4 engine.",
  "postcss": "Tool for transforming CSS with PostCSS plugins.",
  "autoprefixer": "PostCSS plugin to parse CSS and add vendor prefixes.",
  "clsx": "Utility for constructing className strings conditionally.",
  "tailwind-merge": "Utility to merge Tailwind CSS classes in JS without style conflicts.",
  "sass": "Syntactically Awesome Style Sheets preprocessor.",
  "styled-components": "Visual primitives for styling React components using tagged template literals.",
  "@emotion/react": "Performant and flexible CSS-in-JS library for React.",

  // Compilers, Linters & Language
  "@swc/helpers": "SWC compiler optimization helpers for blazing-fast bundling.",
  "@swc/core": "Super-fast TypeScript / JavaScript compiler written in Rust.",
  "typescript": "Strict type-checking and interface enforcement.",
  "eslint": "Linting and code style rules for JavaScript & TypeScript.",
  "eslint-config-next": "Linting and code style rules for Next.js.",
  "prettier": "Opinionated code formatter for consistent codebase styling.",
  "babel-loader": "Webpack loader for transpiling JavaScript using Babel.",
  "ts-node": "TypeScript execution engine and REPL for Node.js.",
  "tsx": "TypeScript Execute: Node.js enhanced with esbuild for rapid TS execution.",
  "esbuild": "Extremely fast JavaScript/TypeScript bundler and minifier.",
  "vite": "Next-generation frontend tooling and rapid development server.",
  "webpack": "Static module bundler for modern JavaScript applications.",

  // Types
  "@types/node": "TypeScript definitions for Node.js runtime APIs.",
  "@types/react": "TypeScript definitions for React.",
  "@types/react-dom": "TypeScript definitions for React DOM.",

  // Databases & ORMs
  "prisma": "Next-generation ORM with declarative models and migration engine.",
  "@prisma/client": "Auto-generated and type-safe database client for Prisma.",
  "drizzle-orm": "TypeScript ORM with type safety, schema definitions, and SQL-like syntax.",
  "drizzle-kit": "CLI migration tool for Drizzle ORM.",
  "mongoose": "MongoDB object modeling tool designed to work in an asynchronous environment.",
  "mongodb": "Official MongoDB driver for Node.js.",
  "pg": "Non-blocking PostgreSQL client for Node.js.",
  "mysql2": "MySQL client for Node.js with prepared statements and Promise support.",
  "redis": "High-performance in-memory key-value data store client.",
  "ioredis": "Robust, performance-focused Redis client for Node.js.",

  // State Management
  "zustand": "Small, fast and scalable bearbones state-management solution.",
  "@reduxjs/toolkit": "The official, opinionated, batteries-included toolset for efficient Redux development.",
  "react-redux": "Official React bindings for Redux state container.",
  "jotai": "Primitive and flexible state management for React based on atomic state.",
  "recoil": "Experimental state management library for React.",
  "mobx": "Simple, scalable state management through transparent functional reactive programming.",

  // Validation & Forms
  "zod": "TypeScript-first schema declaration and validation library.",
  "yup": "Schema builder for value parsing and validation.",
  "joi": "Schema description language and data validator for JavaScript.",
  "react-hook-form": "Performant, flexible and extensible forms with easy validation.",
  "formik": "Form management library for React.",

  // Networking, Auth & Utilities
  "axios": "Promise-based HTTP client for browser and Node.js.",
  "jsonwebtoken": "JSON Web Token implementation for authentication.",
  "bcrypt": "Library to help you hash passwords.",
  "bcryptjs": "Optimized bcrypt in JavaScript with zero external dependencies.",
  "socket.io": "Real-time bidirectional event-based communication library.",
  "socket.io-client": "Client-side library for Socket.IO.",
  "date-fns": "Modern JavaScript date utility library.",
  "dayjs": "Fast 2kB alternative to Moment.js with largely compatible API.",
  "dotenv": "Loads environment variables from .env file into process.env.",
  "cors": "Node.js package for providing Connect/Express middleware with CORS.",
  "nodemailer": "Send e-mails with Node.js effortlessly."
};

function stripJsonComments(str) {
  let insideString = false;
  let stringChar = "";
  let insideSingleComment = false;
  let insideMultiComment = false;
  let result = "";

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const nextCh = str[i + 1];

    if (insideSingleComment) {
      if (ch === "\n" || ch === "\r") {
        insideSingleComment = false;
        result += ch;
      }
      continue;
    }

    if (insideMultiComment) {
      if (ch === "*" && nextCh === "/") {
        insideMultiComment = false;
        i++;
      }
      continue;
    }

    if (insideString) {
      result += ch;
      if (ch === "\\") {
        i++;
        if (i < str.length) result += str[i];
      } else if (ch === stringChar) {
        insideString = false;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      insideString = true;
      stringChar = ch;
      result += ch;
      continue;
    }

    if (ch === "/" && nextCh === "/") {
      insideSingleComment = true;
      i++;
      continue;
    }

    if (ch === "/" && nextCh === "*") {
      insideMultiComment = true;
      i++;
      continue;
    }

    result += ch;
  }

  return result.replace(/,\s*([\]}])/g, "$1");
}

function buildAnnotatedDirectoryTree(projectDir, files, dirs) {
  const baseName = path.basename(projectDir);
  const lines = [`${baseName}/`];

  const publicFiles = files.filter((f) => f.path.startsWith("public/"));
  if (publicFiles.length > 0) {
    lines.push(`  ├── public/                     # Static assets, SVG icons, and favicon`);
    publicFiles.forEach((f, idx) => {
      const isLast = idx === publicFiles.length - 1;
      lines.push(`  │   ${isLast ? "└──" : "├──"} ${f.name}`);
    });
  }

  const srcDir = dirs.find((d) => d.path === "src");
  if (srcDir) {
    lines.push(`  ├── src/`);
    const appDir = dirs.find((d) => d.path === "src/app");
    if (appDir) {
      lines.push(`  │   ├── app/                    # Next.js 16 App Router pages`);
      const routeDirs = dirs.filter((d) => d.path.startsWith("src/app/") && d.depth === 2);
      routeDirs.forEach((rd) => {
        lines.push(`  │   │   ├── ${rd.name}/              # /${rd.name} route`);
        const subFiles = files.filter((f) => f.path.startsWith(rd.path + "/"));
        subFiles.forEach((sf) => {
          lines.push(`  │   │   │   └── ${sf.name}`);
        });
      });
      const appRootFiles = files.filter((f) => f.depth === 2 && f.path.startsWith("src/app/"));
      appRootFiles.sort((a, b) => a.name.localeCompare(b.name));
      appRootFiles.forEach((af) => {
        let comment = "";
        if (af.name.includes("globals.css")) comment = "         # Tailwind v4 entry styles";
        else if (af.name.includes("layout")) comment = "          # Root HTML layout with Navbar & Footer";
        else if (af.name.includes("page")) comment = "            # Home landing page (/)";
        lines.push(`  │   │   ├── ${af.name}${comment}`);
      });
    }

    const compDir = dirs.find((d) => d.path === "src/components");
    if (compDir) {
      lines.push(`  │   ├── components/             # Reusable UI component library`);
      const compFiles = files.filter((f) => f.path.startsWith("src/components/"));
      compFiles.sort((a, b) => a.name.localeCompare(b.name));
      compFiles.forEach((cf, idx) => {
        const isLast = idx === compFiles.length - 1;
        lines.push(`  │   │   ${isLast ? "└──" : "├──"} ${cf.name}`);
      });
    }

    const configDir = dirs.find((d) => d.path === "src/config");
    if (configDir) {
      lines.push(`  │   └── config/                 # Central configuration and data store`);
      const cfgFiles = files.filter((f) => f.path.startsWith("src/config/"));
      cfgFiles.forEach((cf) => {
        lines.push(`  │       └── ${cf.name}`);
      });
    }
  }

  lines.push(`  ├── .session/                   # Cortex CLI session persistence`);
  lines.push(`  ├── cortex.md                   # Primary Cortex CLI memory & architecture guide`);
  lines.push(`  ├── information.md              # Foundational codebase scanner context`);

  const rootFiles = files.filter((f) => f.depth === 0);
  const remainingRootFiles = rootFiles.filter(
    (f) => !["cortex.md", "information.md", "__cortex.md", ".gitignore"].includes(f.name)
  );
  remainingRootFiles.sort((a, b) => a.name.localeCompare(b.name));

  remainingRootFiles.forEach((rf, idx) => {
    const isLast = idx === remainingRootFiles.length - 1;
    let comment = "";
    if (rf.name === "package.json") comment = "                # Project dependencies and npm scripts";
    else if (rf.name === "tsconfig.json") comment = "               # TypeScript compiler configuration (@/* path alias)";
    else if (rf.name === "README.md") comment = "                   # Repository documentation";
    else if (rf.name === "next.config.ts" || rf.name === "next.config.js") comment = "              # Next.js configuration";
    else if (rf.name.includes("postcss")) comment = "          # PostCSS configuration for Tailwind v4";
    else if (rf.name.includes("eslint")) comment = "           # ESLint 9 configuration";

    lines.push(`  ${isLast ? "└──" : "├──"} ${rf.name}${comment}`);
  });

  return lines;
}

function generateInformationMd(projectDir, analysis) {
  const now = new Date().toLocaleString();
  const relPath = path.resolve(projectDir);

  let md = `# Project Information & Architecture Guide\n\n`;
  md += `> **Generated by Cortex CLI** on ${now}\n`;
  md += `> **Target Project**: \`${analysis.projectName}\` (\`${relPath}\`)\n`;
  md += `> *This file serves as the initial architectural context and memory foundation for Cortex CLI sessions.*\n\n`;
  md += `---\n\n`;

  // 1. Executive Summary
  md += `## 1. Executive Summary & Codebase Metrics\n\n`;
  md += `- **Project Name**: \`${analysis.projectName}\`\n`;
  if (analysis.owner) md += `- **Owner / Developer**: ${analysis.owner}\n`;
  md += `- **Version**: \`${analysis.version}\`\n`;
  md += `- **Description**: ${analysis.description}\n`;
  md += `- **Primary Stack**: ${analysis.detectedFrameworks.join(", ") || "Node.js"}\n`;
  if (analysis.devPort) md += `- **Local Dev Port**: \`${analysis.devPort}\` (\`http://localhost:${analysis.devPort}\`)\n`;
  md += `- **Total Source Files**: ${analysis.totalFiles} files\n`;
  md += `- **Total Lines of Code**: ~${analysis.totalLines.toLocaleString()} lines\n`;

  const extSummary = Object.entries(analysis.extCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([ext, count]) => `\`${ext}\` (${count})`)
    .join(", ");
  md += `- **File Breakdown**: ${extSummary}\n\n`;
  md += `---\n\n`;

  // 2. Technology Stack & Dependencies
  md += `## 2. Technology Stack & Dependencies\n\n`;
  if (analysis.pkg) {
    const deps = analysis.pkg.dependencies || {};
    const devDeps = analysis.pkg.devDependencies || {};

    if (Object.keys(deps).length > 0) {
      md += `### Core Dependencies\n`;
      for (const [dep, ver] of Object.entries(deps)) {
        const desc = DEPENDENCY_KNOWLEDGE_BASE[dep] || (dep.startsWith("@types/") ? `TypeScript definitions for ${dep.replace("@types/", "")}.` : "");
        const descSuffix = desc ? `: ${desc}` : "";
        md += `- **${dep}** (\`${ver}\`)${descSuffix}\n`;
      }
      md += `\n`;
    }

    if (Object.keys(devDeps).length > 0) {
      md += `### Development Dependencies\n`;
      for (const [dep, ver] of Object.entries(devDeps)) {
        const desc = DEPENDENCY_KNOWLEDGE_BASE[dep] || (dep.startsWith("@types/") ? `TypeScript definitions for ${dep.replace("@types/", "")}.` : "");
        const descSuffix = desc ? `: ${desc}` : "";
        md += `- **${dep}** (\`${ver}\`)${descSuffix}\n`;
      }
      md += `\n`;
    }
  }
  md += `---\n\n`;

  // 3. Application Routes (if web project)
  if (analysis.routes && analysis.routes.length > 0) {
    md += `## 3. Application Routes & Pages\n\n`;
    md += `| Route | Page File | Component Type | Purpose / Description |\n`;
    md += `| :--- | :--- | :--- | :--- |\n`;
    for (const r of analysis.routes) {
      const cType = r.isClient === "Client Component" ? 'Client Component (`"use client"`)' : r.isClient;
      md += `| \`${r.route}\` | \`${r.file}\` | ${cType} | ${r.desc} |\n`;
    }
    if (analysis.rootLayout) {
      md += `| *Root Layout* | \`${analysis.rootLayout.file}\` | ${analysis.rootLayout.type} | ${analysis.rootLayout.desc} |\n`;
    }
    if (analysis.globalStyles) {
      md += `| *Global Styles* | \`${analysis.globalStyles.file}\` | ${analysis.globalStyles.type} | ${analysis.globalStyles.desc} |\n`;
    }
    md += `\n---\n\n`;
  }

  // 4. Key Components
  if (analysis.components && analysis.components.length > 0) {
    md += `## 4. Key Components & Modules\n\n`;
    md += `| Component | File Path | Type | Key Exports |\n`;
    md += `| :--- | :--- | :--- | :--- |\n`;
    for (const c of analysis.components) {
      md += `| \`${c.name}\` | \`${c.file}\` | ${c.isClient} | \`${c.exports || c.name}\` |\n`;
    }
    md += `\n---\n\n`;
  }

  // 5. Directory Structure
  md += `## 5. Key Directory Structure\n\n\`\`\`\n`;
  md += analysis.treeLines.join("\n") + "\n";
  md += `\`\`\`\n\n---\n\n`;

  // 6. Available Scripts
  if (analysis.pkg && analysis.pkg.scripts) {
    md += `## 6. Available NPM Scripts & Commands\n\n`;
    md += `| Script | Command | Purpose |\n`;
    md += `| :--- | :--- | :--- |\n`;
    for (const [script, cmd] of Object.entries(analysis.pkg.scripts)) {
      let purpose = "NPM script";
      if (script === "dev") {
        purpose = analysis.devPort
          ? `Starts development server on **port ${analysis.devPort}** with hot reloading`
          : "Starts development server with hot reloading";
      } else if (script === "build") {
        purpose = "Compiles and bundles project for production";
      } else if (script === "start") {
        purpose = analysis.devPort
          ? `Runs built production application on **port ${analysis.devPort}**`
          : "Runs built production application";
      } else if (script === "lint") {
        purpose = "Runs linter to check code style & quality";
      } else if (script === "test") {
        purpose = "Runs test suite";
      }
      md += `| \`npm run ${script}\` | \`${cmd}\` | ${purpose} |\n`;
    }
    md += `\n---\n\n`;
  }

  // 7. Conventions & Patterns
  md += `## 7. Architecture Patterns & Code Conventions\n\n`;
  let convCount = 1;
  if (analysis.tsconfig && analysis.tsconfig.compilerOptions && analysis.tsconfig.compilerOptions.paths) {
    md += `${convCount}. **Path Aliasing**: Configured in \`tsconfig.json\`:\n`;
    for (const [alias, targets] of Object.entries(analysis.tsconfig.compilerOptions.paths)) {
      md += `   - \`${alias}\` ➔ \`${Array.isArray(targets) ? targets.join(", ") : targets}\`\n`;
    }
    convCount++;
  }
  if (analysis.routes.some((r) => r.isClient && r.isClient.includes("Server"))) {
    md += `${convCount}. **React Server & Client Components**: Default components are Server Components. Interactive components use \`"use client"\` directive.\n`;
    convCount++;
  }
  if (analysis.devPort) {
    md += `${convCount}. **Port Reservation**: Explicitly configured for port **${analysis.devPort}**.\n`;
    convCount++;
  }
  md += `- **Styling**: ${analysis.detectedFrameworks.some((f) => f.includes("Tailwind")) ? "Utility-first styling using Tailwind CSS." : "CSS / styled modules."}\n`;
  md += `- **Initial Context**: This file is read by Cortex CLI at startup to provide foundational context for every session.\n\n`;

  // 8. Cortex Guidelines
  md += `## 8. Cortex CLI Engineering Guidelines\n\n`;
  md += `1. **Verify Builds**: Run relevant build/lint scripts after modifying code to verify that compilation succeeds cleanly.\n`;
  md += `2. **Surgical Edits**: Use \`edit_file\` for precise modifications matching existing formatting and indentation.\n`;
  md += `3. **Context Preservation**: Read files thoroughly before modifying to preserve project conventions and architecture.\n`;

  return md;
}

function generateCortexMd(projectDir, analysis) {
  const relPath = path.resolve(projectDir);
  const gitBranch = getGitBranch(projectDir);

  let md = `# cortex.md — Project Memory & Architecture Guide for ${analysis.projectName}\n\n`;
  md += `> **Generated by Cortex CLI**\n`;
  md += `> **Project Workspace**: \`${analysis.projectName}\` (\`${relPath}\`)\n`;
  md += `> *This file contains in-detail project information and is loaded as the default memory for Cortex CLI sessions.*\n\n`;
  md += `---\n\n`;

  // 1. Executive Summary & Architecture Overview
  md += `## 1. Executive Summary & Architecture Overview\n\n`;
  md += `- **Project Name**: \`${analysis.projectName}\`\n`;
  if (analysis.owner) {
    md += `- **Owner / Developer**: ${analysis.owner}\n`;
  }
  md += `- **Version**: \`${analysis.version}\`\n`;
  md += `- **Description**: ${analysis.description}\n`;
  md += `- **Primary Stack**: ${analysis.detectedFrameworks.join(", ") || "Node.js"}\n`;
  md += `- **Runtime & Environment**: Node.js (${process.platform}-${process.arch})\n`;
  if (analysis.devPort) {
    md += `- **Local Dev Port**: \`${analysis.devPort}\` (\`http://localhost:${analysis.devPort}\`)\n`;
  }
  if (gitBranch) {
    md += `- **Git Branch**: \`${gitBranch}\`\n`;
  }
  md += `- **Total Source Files**: ${analysis.totalFiles} source files (~${analysis.totalLines.toLocaleString()} lines of code)\n`;

  const extSummary = Object.entries(analysis.extCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([ext, count]) => `\`${ext}\` (${count})`)
    .join(", ");
  if (extSummary) {
    md += `- **File Breakdown**: ${extSummary}\n`;
  }
  md += `\n---\n\n`;

  // 2. Technology Stack & Dependencies
  md += `## 2. Technology Stack & Dependencies\n\n`;
  if (analysis.pkg) {
    const deps = analysis.pkg.dependencies || {};
    const devDeps = analysis.pkg.devDependencies || {};

    if (Object.keys(deps).length > 0) {
      md += `### Core Runtime Dependencies\n`;
      for (const [dep, ver] of Object.entries(deps)) {
        const desc = DEPENDENCY_KNOWLEDGE_BASE[dep] || (dep.startsWith("@types/") ? `TypeScript definitions for ${dep.replace("@types/", "")}.` : "");
        const descSuffix = desc ? `: ${desc}` : "";
        md += `- **${dep}** (\`${ver}\`)${descSuffix}\n`;
      }
      md += `\n`;
    }

    if (Object.keys(devDeps).length > 0) {
      md += `### Development & Tooling Dependencies\n`;
      for (const [dep, ver] of Object.entries(devDeps)) {
        const desc = DEPENDENCY_KNOWLEDGE_BASE[dep] || (dep.startsWith("@types/") ? `TypeScript definitions for ${dep.replace("@types/", "")}.` : "");
        const descSuffix = desc ? `: ${desc}` : "";
        md += `- **${dep}** (\`${ver}\`)${descSuffix}\n`;
      }
      md += `\n`;
    }
  }
  md += `---\n\n`;

  // 3. Application Routes & Page Map
  if (analysis.routes && analysis.routes.length > 0) {
    const isAppRouter = analysis.routes.some((r) => r.file.includes("app/"));
    const sectionTitle = isAppRouter ? "Next.js App Router Architecture & Page Map" : "Application Routes & Page Map";
    md += `## 3. ${sectionTitle}\n\n`;
    if (isAppRouter) {
      md += `All application routes are defined inside \`src/app/\` using the Next.js App Router structure:\n\n`;
    }

    md += `| Route | Page File Path | Component Type | Purpose / Description |\n`;
    md += `| :--- | :--- | :--- | :--- |\n`;
    for (const r of analysis.routes) {
      const cType = r.isClient === "Client Component" ? 'Client Component (`"use client"`)' : r.isClient;
      md += `| \`${r.route}\` | \`${r.file}\` | ${cType} | ${r.desc} |\n`;
    }
    if (analysis.rootLayout) {
      md += `| *Root Layout* | \`${analysis.rootLayout.file}\` | ${analysis.rootLayout.type} | ${analysis.rootLayout.desc} |\n`;
    }
    if (analysis.globalStyles) {
      md += `| *Global Styles* | \`${analysis.globalStyles.file}\` | ${analysis.globalStyles.type} | ${analysis.globalStyles.desc} |\n`;
    }
    md += `\n---\n\n`;
  }

  // 4. Key Components & Modules
  if (analysis.components && analysis.components.length > 0) {
    md += `## 4. Key Components & Modules\n\n`;
    md += `All reusable UI components reside in \`src/components/\`:\n\n`;
    md += `| Component | File Path | Type | Key Exports & Purpose |\n`;
    md += `| :--- | :--- | :--- | :--- |\n`;
    for (const c of analysis.components) {
      const compType = c.isClient === "Client" ? 'Client Component (`"use client"`)' : (c.isClient === "Server" ? "Server Component" : c.isClient);
      md += `| \`${c.name}\` | \`${c.file}\` | ${compType} | ${c.purpose} |\n`;
    }
    md += `\n---\n\n`;
  }

  // 5. Central Data Store (if detected)
  let sectionIdx = 5;
  if (analysis.centralDataAnalysis && analysis.centralDataAnalysis.bullets.length > 0) {
    md += `## ${sectionIdx}. Central Data Store (\`${analysis.centralDataAnalysis.file}\`)\n\n`;
    md += `The portfolio data layer is centralized in \`${analysis.centralDataAnalysis.file}\`. To update bio, projects, experience, or contact details, modify this single file:\n\n`;
    for (const b of analysis.centralDataAnalysis.bullets) {
      md += `${b}\n`;
    }
    md += `\n---\n\n`;
    sectionIdx++;
  }

  // 6. Directory Structure
  md += `## ${sectionIdx}. Directory Structure\n\n\`\`\`\n`;
  md += analysis.treeLines.join("\n") + "\n";
  md += `\`\`\`\n\n---\n\n`;
  sectionIdx++;

  // 7. Available Scripts & Commands
  if (analysis.pkg && analysis.pkg.scripts) {
    md += `## ${sectionIdx}. Available Scripts & Commands\n\n`;
    md += `| Script | Command Line | Purpose |\n`;
    md += `| :--- | :--- | :--- |\n`;
    for (const [script, cmd] of Object.entries(analysis.pkg.scripts)) {
      let purpose = "NPM script";
      if (script === "dev") {
        purpose = analysis.devPort
          ? `Starts Next.js development server on **port ${analysis.devPort}** with hot reloading`
          : "Starts development server with hot reloading";
      } else if (script === "build") {
        purpose = "Compiles TypeScript and builds production-optimized bundle";
      } else if (script === "start") {
        purpose = analysis.devPort
          ? `Runs the compiled production application on **port ${analysis.devPort}**`
          : "Runs built production application";
      } else if (script === "lint") {
        purpose = "Executes ESLint to check syntax, imports, and React/Next rules";
      } else if (script === "test") {
        purpose = "Executes automated test suites";
      }
      md += `| \`npm run ${script}\` | \`${cmd}\` | ${purpose} |\n`;
    }
    md += `\n---\n\n`;
    sectionIdx++;
  }

  // 8. Architecture Patterns & Code Conventions
  md += `## ${sectionIdx}. Architecture Patterns & Code Conventions\n\n`;
  let convCount = 1;
  if (analysis.tsconfig && analysis.tsconfig.compilerOptions && analysis.tsconfig.compilerOptions.paths) {
    md += `${convCount}. **Path Aliasing**:\n`;
    for (const [alias, targets] of Object.entries(analysis.tsconfig.compilerOptions.paths)) {
      const tgt = Array.isArray(targets) ? targets.join(", ") : targets;
      md += `   - Configured in \`tsconfig.json\`: \`${alias}\` maps directly to \`${tgt}\`. Always use \`@/components/...\`, \`@/config/...\`, etc.\n`;
    }
    convCount++;
  }
  if (analysis.routes && analysis.routes.some((r) => r.isClient.includes("Server"))) {
    md += `${convCount}. **React Server vs Client Components**:\n`;
    md += `   - By default in Next.js App Router, all pages and components in \`src/app/\` are **Server Components**.\n`;
    md += `   - Components that require hooks (\`useState\`, \`useEffect\`, \`useRef\`), browser APIs, or event listeners (\`onClick\`, \`onSubmit\`) must declare \`"use client"\` at the very top of the file.\n`;
    convCount++;
  }
  if (analysis.devPort) {
    md += `${convCount}. **Port Reservation**:\n`;
    md += `   - The development server is explicitly configured for **port ${analysis.devPort}** (\`-p ${analysis.devPort}\`). Avoid switching to port 3000 to prevent port collisions.\n`;
    convCount++;
  }
  if (analysis.detectedFrameworks.some((f) => f.includes("Tailwind"))) {
    md += `${convCount}. **Tailwind CSS v4 Usage**:\n`;
    md += `   - Uses modern utility classes directly in \`className\`. No complex config overrides unless necessary.\n`;
    convCount++;
  }
  if (analysis.centralDataAnalysis) {
    md += `${convCount}. **Data Centralization**:\n`;
    md += `   - Do not hardcode profile data, links, or project descriptions directly in page components. Keep all content in \`${analysis.centralDataAnalysis.file}\` so updates remain modular and maintainable.\n`;
    convCount++;
  }
  md += `\n---\n\n`;
  sectionIdx++;

  // 9. Cortex CLI Engineering Guidelines
  md += `## ${sectionIdx}. Cortex CLI Engineering Guidelines\n\n`;
  md += `1. **Verify Builds**: Run \`npm run build\` or \`npm run lint\` after modifying TypeScript or React files to guarantee zero build errors.\n`;
  md += `2. **Surgical Edits**: Use \`edit_file\` for precise modifications matching existing formatting and indentation.\n`;
  md += `3. **Context Preservation**: Read target files completely before making adjustments to protect existing props, types, and imports.\n`;
  md += `4. **Non-Destructive Workflow**: Preserve existing component comments and styling tokens.\n`;

  return md;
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

async function runFirstTimeOnboardingIfNeeded(force = false) {
  const setup = loadSetupConfig();
  const hasEnvDir = !!(envConfig.workingDir && fs.existsSync(envConfig.workingDir));
  const isFirstTime = (!setup || !setup.configured) && !hasEnvDir;

  if (!isFirstTime && !force) {
    // If already configured or declared in .env, ensure information.md exists for WORKING_DIR
    const infoPath = path.join(WORKING_DIR, "information.md");
    if (!fs.existsSync(infoPath)) {
      try {
        const analysis = analyzeProjectCodebase(WORKING_DIR);
        const md = generateInformationMd(WORKING_DIR, analysis);
        fs.writeFileSync(infoPath, md, "utf8");
        resetHistory();
      } catch {}
    }
    return;
  }

  // If not interactive TTY and not forced, perform silent default init
  if (!process.stdin.isTTY && !force) {
    try {
      const analysis = analyzeProjectCodebase(WORKING_DIR);
      const md = generateInformationMd(WORKING_DIR, analysis);
      fs.writeFileSync(path.join(WORKING_DIR, "information.md"), md, "utf8");
      saveSetupConfig({
        configured: true,
        projectDir: WORKING_DIR,
        configuredAt: Date.now(),
        lastScanAt: Date.now()
      });
      resetHistory();
    } catch {}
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
    const masked = API_KEY.slice(0, 12) + "..." + API_KEY.slice(-4);
    console.log(`  ${THEME.cyan}API Key:${THEME.reset}      ${THEME.success}✔ Detected${THEME.reset} ${THEME.dim}(${masked})${THEME.reset}\n`);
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

    const folderAnswer = await askConsoleQuestion(`\n  ${THEME.bold}Choose an option (1-${candidates.length + 1}) or enter custom path [default: 1]: ${THEME.reset}`);
    const trimmedAns = folderAnswer.trim();

    if (!trimmedAns) {
      chosenTargetDir = candidates[0].path;
    } else {
      const num = parseInt(trimmedAns, 10);
      if (!isNaN(num) && num >= 1 && num <= candidates.length) {
        chosenTargetDir = candidates[num - 1].path;
      } else if (num === candidates.length + 1) {
        chosenTargetDir = process.cwd();
      } else {
        chosenTargetDir = path.resolve(process.cwd(), trimmedAns);
      }
    }
  } else {
    const folderAnswer = await askConsoleQuestion(`\n  ${THEME.bold}Enter project folder path [default: . (${process.cwd()})]: ${THEME.reset}`);
    if (folderAnswer.trim()) {
      chosenTargetDir = path.resolve(process.cwd(), folderAnswer.trim());
    } else {
      chosenTargetDir = process.cwd();
    }
  }

  // Ensure directory exists
  if (!fs.existsSync(chosenTargetDir)) {
    const createAns = await askConsoleQuestion(`  Directory "${chosenTargetDir}" does not exist. Create it? [Y/n]: `);
    const shouldCreate = (createAns || "y").trim().toLowerCase() !== "n";
    if (shouldCreate) {
      try {
        fs.mkdirSync(chosenTargetDir, { recursive: true });
        console.log(`  ${THEME.success}✔ Created directory:${THEME.reset} ${chosenTargetDir}`);
      } catch (err) {
        console.log(`  ${THEME.error}❌ Could not create directory: ${err.message}${THEME.reset}`);
        chosenTargetDir = process.cwd();
      }
    } else {
      chosenTargetDir = process.cwd();
    }
  }

  WORKING_DIR = chosenTargetDir;
  console.log(`  ${THEME.success}✔ Active project folder set to:${THEME.reset} ${THEME.bold}${WORKING_DIR}${THEME.reset}\n`);

  // Step 3: Deep File Inspection & information.md Generation
  console.log(`${THEME.brand}Step 3: Deep Project File Inspection & Knowledge Base${THEME.reset}`);
  console.log(`  ${THEME.dim}Scanning and carefully inspecting all project files...${THEME.reset}`);

  try {
    const analysis = analyzeProjectCodebase(WORKING_DIR);
    const infoContent = generateInformationMd(WORKING_DIR, analysis);
    const infoPath = path.join(WORKING_DIR, "information.md");

    fs.writeFileSync(infoPath, infoContent, "utf8");

    console.log(`  ${THEME.success}✔ Inspected ${analysis.totalFiles} files (${analysis.totalLines.toLocaleString()} lines of code).${THEME.reset}`);
    if (analysis.detectedFrameworks.length > 0) {
      console.log(`  ${THEME.success}✔ Detected Stack:${THEME.reset} ${THEME.cyan}${analysis.detectedFrameworks.join(", ")}${THEME.reset}`);
    }
    if (analysis.routes.length > 0) {
      console.log(`  ${THEME.success}✔ Mapped Routes:${THEME.reset} ${analysis.routes.map((r) => r.route).join(", ")}`);
    }
    console.log(`  ${THEME.success}✔ Created foundational context file:${THEME.reset} ${THEME.bold}${infoPath}${THEME.reset}`);
    console.log(`  ${THEME.dim}This file will automatically provide architectural context for all new sessions.${THEME.reset}\n`);
  } catch (err) {
    console.log(`  ${THEME.error}❌ Error during project analysis: ${err.message}${THEME.reset}\n`);
  }

  // Save Setup Configuration
  saveSetupConfig({
    configured: true,
    projectDir: WORKING_DIR,
    configuredAt: Date.now(),
    lastScanAt: Date.now()
  });

  // Reload history context with new information.md
  resetHistory();

  console.log(`${THEME.success}${THEME.bold}✨ Project setup complete! Starting Cortex CLI session...${THEME.reset}\n`);
}

// ─────────────────────────────────────────────────────────────
// 5. Machine Tools Implementation
// ─────────────────────────────────────────────────────────────
function resolvePath(filePath, base = WORKING_DIR) {
  return path.isAbsolute(filePath) ? path.normalize(filePath) : path.resolve(base, filePath);
}

function toolReadFile(params) {
  try {
    const fullPath = resolvePath(params.path);
    if (!fs.existsSync(fullPath)) {
      return { success: false, error: `File not found: ${params.path}` };
    }
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      return { success: false, error: `Target is a directory, not a file: ${params.path}` };
    }

    const raw = fs.readFileSync(fullPath, "utf8");
    const allLines = raw.split(/\r?\n/);
    const totalLines = allLines.length;

    const start = params.start_line ? Math.max(1, parseInt(params.start_line)) : 1;
    const end = params.end_line ? Math.min(totalLines, parseInt(params.end_line)) : totalLines;

    if (start > end) {
      return { success: false, error: `start_line (${start}) cannot be greater than end_line (${end})` };
    }

    const MAX_LINES = 600;
    const effectiveEnd = Math.min(end, start + MAX_LINES - 1);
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
      content: formatted,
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

    let finalContent = content;
    let targetIndex = content.indexOf(target);

    if (targetIndex !== -1) {
      finalContent = content.slice(0, targetIndex) + replacement + content.slice(targetIndex + target.length);
    } else {
      // Line-ending normalization fallback (CRLF vs LF)
      const normContent = content.replace(/\r\n/g, "\n");
      const normTarget = target.replace(/\r\n/g, "\n");
      const normIndex = normContent.indexOf(normTarget);

      if (normIndex === -1) {
        return {
          success: false,
          error: `Target text not found in ${params.path}. Please verify indentation, whitespace, and exact match.`
        };
      }

      const isCRLF = content.includes("\r\n");
      const normReplacement = replacement.replace(/\r\n/g, "\n");
      const replaced = normContent.slice(0, normIndex) + normReplacement + normContent.slice(normIndex + normTarget.length);
      finalContent = isCRLF ? replaced.replace(/\n/g, "\r\n") : replaced;
    }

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
    const maxDepth = params.max_depth ? parseInt(params.max_depth) : 2;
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
        } else {
          let sizeStr = "";
          try {
            const stat = fs.statSync(full);
            sizeStr = formatBytes(stat.size);
          } catch {}
          results.push(`[FILE] ${rel} ${sizeStr ? `(${sizeStr})` : ""}`);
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
    const fileFilter = params.file_pattern ? new RegExp(params.file_pattern.replace(/\*/g, ".*")) : null;

    if (!pattern) return { success: false, error: "Search pattern is required." };

    const regex = new RegExp(pattern, "i");
    const matches = [];
    const ignoreList = new Set([
      "node_modules", ".git", ".next", "dist", "build", ".cache",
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
        if (ignoreList.has(entry.name)) continue;
        const full = path.join(dir, entry.name);

        if (entry.isDirectory()) {
          searchDir(full, depth + 1);
        } else if (entry.isFile()) {
          if (fileFilter && !fileFilter.test(entry.name)) continue;
          try {
            const content = fs.readFileSync(full, "utf8");
            const lines = content.split(/\r?\n/);
            for (let i = 0; i < lines.length; i++) {
              if (regex.test(lines[i])) {
                const rel = path.relative(WORKING_DIR, full);
                matches.push(`${rel}:${i + 1}: ${lines[i].trim()}`);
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
    const timeout = params.timeout_ms ? parseInt(params.timeout_ms) : 120000;

    const isWin = process.platform === "win32";
    const shell = isWin ? "powershell.exe" : "/bin/bash";

    const startTime = Date.now();

    try {
      activeChildProcess = exec(cmd, {
        cwd,
        timeout,
        maxBuffer: 10 * 1024 * 1024,
        shell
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

    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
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

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  return new Promise((resolve) => {
    rl.question(
      `\n${THEME.warning}● Confirm Tool Action:${THEME.reset} ${THEME.bold}${toolName}${THEME.reset} ${THEME.dim}(${summary})${THEME.reset}\n  ${THEME.brand}Execute?${THEME.reset} [y]es / [n]o / [a]lways: `,
      (ans) => {
        rl.close();
        const choice = (ans || "y").trim().toLowerCase();
        if (choice === "a" || choice === "always") {
          AUTO_APPROVE = true;
          console.log(`  ${THEME.cyan}✔ Auto-approve enabled for this session.${THEME.reset}`);
          resolve(true);
        } else if (choice === "y" || choice === "yes" || choice === "") {
          resolve(true);
        } else {
          console.log(`  ${THEME.error}✖ Tool action rejected by user.${THEME.reset}`);
          resolve(false);
        }
      }
    );
  });
}

async function executeTool(name, params) {
  switch (name) {
    case "read_file": {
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
        console.log(`  ${THEME.dim}└─ ${THEME.error}✖ Failed with exit code ${res.exit_code}${THEME.reset}`);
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

function detectMarkdownToolCalls(text) {
  const toolNames = ["read_file", "write_file", "edit_file", "append_file", "list_directory", "search_files", "run_command", "delete_file"];
  const matches = [];
  const regex = /(?:```|~~~)(?:json|tool|action|function)?\s*([\s\S]*?)(?:```|~~~)/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const raw = match[1].trim();
    try {
      const obj = JSON.parse(raw);
      const name = obj.tool || obj.action || obj.function || obj.name;
      if (name && toolNames.includes(name)) {
        const toolArgs = obj.args || obj.arguments || obj.parameters || obj;
        delete toolArgs.tool;
        delete toolArgs.action;
        delete toolArgs.function;
        delete toolArgs.name;
        matches.push({
          id: `text_call_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          type: "function",
          function: {
            name,
            arguments: JSON.stringify(toolArgs)
          }
        });
      }
    } catch {}
  }
  return matches;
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
    if (projectMemory.info) {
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

function resetHistory() {
  history.length = 0;
  history.push({
    role: "system",
    content: buildSystemPrompt()
  });
}

// ─────────────────────────────────────────────────────────────
// 8b. Session Persistence & Continuity
// ─────────────────────────────────────────────────────────────
let currentSessionId = `session_${Date.now()}`;
let currentSessionTitle = "New Session";
let currentSessionCreatedAt = Date.now();
let isCustomNamed = false;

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

function saveCurrentSession() {
  try {
    ensureSessionsDir();
    const userOrAssistantMessages = history.filter((m) => m && m.role !== "system");
    if (!isCustomNamed && userOrAssistantMessages.length === 0) return;

    if (!isCustomNamed && (!currentSessionTitle || currentSessionTitle === "New Session")) {
      const firstUser = userOrAssistantMessages.find((m) => m.role === "user");
      if (firstUser && firstUser.content) {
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
      history
    };

    const sessionsDir = getSessionsDir(WORKING_DIR);
    ensureSessionsDir(sessionsDir);
    const filePath = path.join(sessionsDir, `${currentSessionId}.json`);
    fs.writeFileSync(filePath, JSON.stringify(sessionData, null, 2), "utf8");

    const latestPath = path.join(sessionsDir, "latest.json");
    fs.writeFileSync(latestPath, JSON.stringify({ id: currentSessionId, title: currentSessionTitle, updatedAt: Date.now() }, null, 2), "utf8");
  } catch {}
}

function getSavedSessionsList(targetDir = WORKING_DIR) {
  const sessionsDir = getSessionsDir(targetDir);
  ensureSessionsDir(sessionsDir);
  try {
    const files = fs.readdirSync(sessionsDir).filter((f) => f.startsWith("session_") && f.endsWith(".json"));
    const list = [];
    for (const f of files) {
      try {
        const raw = fs.readFileSync(path.join(sessionsDir, f), "utf8");
        const data = JSON.parse(raw);
        if (data && data.id && Array.isArray(data.history)) {
          list.push(data);
        }
      } catch {}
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
      if (info && info.id) {
        const sessionFile = path.join(sessionsDir, `${info.id}.json`);
        if (fs.existsSync(sessionFile)) {
          const raw = fs.readFileSync(sessionFile, "utf8");
          const data = JSON.parse(raw);
          if (data && data.id && Array.isArray(data.history)) {
            return data;
          }
        }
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
  const queryHyphenated = query.replace(/\s+/g, "-");
  const querySpaced = query.replace(/-/g, " ");

  // 1. Exact match on title (case-insensitive, matching with hyphens or spaces)
  let found = list.find((s) => {
    if (!s.title) return false;
    const t = s.title.trim().toLowerCase();
    return t === query || t === queryHyphenated || t === querySpaced;
  });
  if (found) return found;

  // 2. Exact match on ID
  found = list.find((s) => s.id && s.id.toLowerCase() === query);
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
    saveCurrentSession();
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
    fs.writeFileSync(filePath, JSON.stringify(target, null, 2), "utf8");
    return { success: true, title: cleanName, id: target.id };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

function loadSession(targetSession) {
  if (!targetSession || !Array.isArray(targetSession.history)) return false;

  currentSessionId = targetSession.id || `session_${Date.now()}`;
  currentSessionTitle = targetSession.title || "Resumed Session";
  currentSessionCreatedAt = targetSession.createdAt || Date.now();
  isCustomNamed = Boolean(targetSession.customNamed || (targetSession.title && targetSession.title !== "New Session"));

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

async function promptResumeSession(latest) {
  if (!process.stdin.isTTY) return false;
  const msgCount = latest.history.filter((m) => m && m.role !== "system").length;
  const timeAgo = formatTimeAgo(latest.updatedAt);
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  return new Promise((resolve) => {
    rl.question(
      `\n${THEME.brand}● Found previous session:${THEME.reset} "${THEME.bold}${latest.title}${THEME.reset}" ${THEME.dim}(${msgCount} messages, ${timeAgo})${THEME.reset}\n  ${THEME.cyan}Resume this session?${THEME.reset} [Y/n]: `,
      (ans) => {
        rl.close();
        const choice = (ans || "y").trim().toLowerCase();
        resolve(choice === "y" || choice === "yes" || choice === "");
      }
    );
  });
}

// ─────────────────────────────────────────────────────────────
// 9. Autonomous Agent Loop (Streaming + Multi-Step Tool Calls)
// ─────────────────────────────────────────────────────────────
let activeAbortController = null;
let totalTokensEstimate = { prompt: 0, completion: 0 };

async function promptContinueTurns(currentTurn, limit) {
  if (!process.stdin.isTTY) return false;
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  return new Promise((resolve) => {
    rl.question(
      `\n${THEME.warning}⚠️ Reached tool iteration limit (${currentTurn} turns).${THEME.reset}\n  ${THEME.brand}Continue execution for another ${limit} turns?${THEME.reset} [Y/n]: `,
      (ans) => {
        rl.close();
        const choice = (ans || "y").trim().toLowerCase();
        resolve(choice === "y" || choice === "yes" || choice === "");
      }
    );
  });
}

async function runSynthesisPass(hist) {
  const payload = {
    model: MODEL,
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
      body: JSON.stringify(payload)
    });
    if (!res.ok) return;

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let summaryText = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop();

      for (const rawLine of lines) {
        const trimmed = rawLine.trim();
        if (!trimmed || !trimmed.startsWith("data: ")) continue;
        const jsonStr = trimmed.replace("data: ", "").trim();
        if (jsonStr === "[DONE]") continue;

        try {
          const parsed = JSON.parse(jsonStr);
          const delta = parsed.choices?.[0]?.delta;
          if (delta?.content) {
            process.stdout.write(delta.content);
            summaryText += delta.content;
          }
        } catch {}
      }
    }
    process.stdout.write("\n");
    if (summaryText) {
      hist.push({ role: "assistant", content: summaryText });
    }
  } catch (err) {
    console.log(`\n${THEME.dim}(Summary stream ended: ${err.message})${THEME.reset}\n`);
  }
}

async function runAgentLoop(userInstruction) {
  history.push({ role: "user", content: userInstruction });

  let activeMaxTurns = MAX_TURNS || 100;
  let turn = 0;

  while (turn < activeMaxTurns) {
    turn++;
    activeAbortController = new AbortController();

    const payload = {
      model: MODEL,
      stream: true,
      messages: history,
      tools: TOOLS_DEFINITIONS
    };
    if (REASONING_EFFORT && REASONING_EFFORT !== "off" && REASONING_EFFORT !== "none") {
      payload.reasoning_effort = REASONING_EFFORT;
    }

    let res = null;
    let retries = 0;
    const MAX_RETRIES = parseInt(process.env.MAX_RETRIES || "10", 10) || 10;
    let lastNetworkError = null;

    while (retries <= MAX_RETRIES) {
      if (activeAbortController?.signal?.aborted) {
        readline.clearLine(process.stdout, 0);
        readline.cursorTo(process.stdout, 0);
        console.log(`\n${THEME.warning}⚠️ Request interrupted by user.${THEME.reset}\n`);
        if (history.length > 0 && history[history.length - 1].role === "user") {
          history.pop();
        }
        return;
      }

      process.stdout.write(
        retries > 0
          ? `${THEME.warning}⏳ Retrying connection (${retries}/${MAX_RETRIES}) to ${MODEL}...${THEME.reset}\r`
          : `${THEME.dim}● Contacting ${MODEL}...${THEME.reset}\r`
      );

      try {
        res = await fetch(`${BASE_URL}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${API_KEY}`
          },
          body: JSON.stringify(payload),
          signal: activeAbortController.signal
        });
        lastNetworkError = null;
      } catch (err) {
        readline.clearLine(process.stdout, 0);
        readline.cursorTo(process.stdout, 0);
        if (err.name === "AbortError") {
          console.log(`\n${THEME.warning}⚠️ Request interrupted by user.${THEME.reset}\n`);
          if (history.length > 0 && history[history.length - 1].role === "user") {
            history.pop();
          }
          return;
        }

        retries++;
        lastNetworkError = err;

        if (retries <= MAX_RETRIES) {
          const delay = Math.min(1000 + retries * 500, 5000);
          process.stdout.write(
            `${THEME.warning}⏳ Connection dropped (${err.message || "network error"}). Retrying (${retries}/${MAX_RETRIES}) in ${(delay / 1000).toFixed(1)}s...${THEME.reset}\r`
          );
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }
        break;
      }

      // Check for transient server errors (429, 500, 502, 503, 504, 520-524)
      const isTransient = [429, 500, 502, 503, 504, 520, 521, 522, 524].includes(res.status);
      if (isTransient) {
        retries++;
        if (retries <= MAX_RETRIES) {
          if (retries >= 3 && MODEL !== "auto") {
            readline.clearLine(process.stdout, 0);
            readline.cursorTo(process.stdout, 0);
            console.log(`\n${THEME.warning}⚠️ Model '${MODEL}' reported busy (${res.status}). Switching to 'auto' router...${THEME.reset}`);
            MODEL = "auto";
            payload.model = "auto";
          }
          const delay = Math.min(1000 + retries * 500, 5000);
          process.stdout.write(
            `${THEME.warning}⏳ Upstream busy (HTTP ${res.status}). Retrying (${retries}/${MAX_RETRIES}) in ${(delay / 1000).toFixed(1)}s...${THEME.reset}\r`
          );
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }
        break;
      }

      break;
    }

    readline.clearLine(process.stdout, 0);
    readline.cursorTo(process.stdout, 0);

    activeAbortController = null;

    if (!res || lastNetworkError) {
      console.log(`\n${THEME.error}❌ Network Error:${THEME.reset} Could not reach ${BASE_URL} after ${MAX_RETRIES} attempts.`);
      console.log(`${THEME.dim}Details: ${lastNetworkError ? lastNetworkError.message : "Connection failed"}${THEME.reset}`);
      console.log(`${THEME.dim}Tip: Run /doctor to check your endpoint and credentials, or verify your network connection.${THEME.reset}\n`);
      if (history.length > 0 && history[history.length - 1].role === "user") {
        history.pop();
      }
      return;
    }

    if (!res.ok) {
      const errText = await res.text();
      const isRateLimitOrCooldown = [429, 500, 502, 503, 504].includes(res.status);
      if (isRateLimitOrCooldown && MODEL !== "auto") {
        console.log(`\n${THEME.warning}⚠️ Model '${MODEL}' hit provider rate-limits or cooldown.${THEME.reset}`);
        console.log(`${THEME.cyan}🔄 Automatically failing over to 'auto' router to use available healthy models/keys...${THEME.reset}\n`);
        MODEL = "auto";
        continue;
      }
      console.log(`\n${THEME.error}❌ API Error (${res.status}):${THEME.reset} ${errText}\n`);
      if (history.length > 0 && history[history.length - 1].role === "user") {
        history.pop();
      }
      return;
    }

    let fullReply = "";
    let isThinking = false;
    let thinkingStartTime = null;
    const toolCallsMap = new Map();

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();

        for (const rawLine of lines) {
          const trimmed = rawLine.trim();
          if (!trimmed || !trimmed.startsWith("data: ")) continue;
          const jsonStr = trimmed.replace("data: ", "").trim();
          if (jsonStr === "[DONE]") continue;

          let parsed;
          try {
            parsed = JSON.parse(jsonStr);
          } catch {
            continue;
          }

          const choice = parsed.choices?.[0];
          const delta = choice?.delta;
          if (!delta) continue;

          // Streaming Reasoning / Thinking trace
          if (delta.reasoning_content) {
            if (!isThinking) {
              thinkingStartTime = Date.now();
              console.log(`${THEME.dim}╭─ Thinking ──────────────────────────────────────────╮${THEME.reset}`);
              process.stdout.write(`  ${THEME.dim}`);
              isThinking = true;
            }
            process.stdout.write(delta.reasoning_content);
          }

          // Streaming Assistant Content
          if (delta.content) {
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
            for (const tc of delta.tool_calls) {
              const idx = tc.index ?? 0;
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
      }
    } catch (streamErr) {
      if (streamErr.name === "AbortError") {
        console.log(`\n${THEME.warning}⚠️ Stream interrupted by user.${THEME.reset}\n`);
        if (history.length > 0 && history[history.length - 1].role === "user" && toolCallsMap.size === 0 && !fullReply) {
          history.pop();
        }
        return;
      }
      console.log(`\n${THEME.error}❌ Stream Error: ${streamErr.message}${THEME.reset}\n`);
      if (toolCallsMap.size === 0 && !fullReply && history.length > 0 && history[history.length - 1].role === "user") {
        history.pop();
      }
    }

    if (isThinking) {
      const elapsed = ((Date.now() - (thinkingStartTime || Date.now())) / 1000).toFixed(1);
      process.stdout.write(`${THEME.reset}\n${THEME.dim}╰── (${elapsed}s) ──────────────────────────────────────╯${THEME.reset}\n`);
    }

    process.stdout.write("\n");

    const toolCalls = Array.from(toolCallsMap.values()).filter(t => t.function?.name);

    // Fallback: detect JSON tool calls in markdown if model outputted raw text instead of tool calling
    if (toolCalls.length === 0) {
      const markdownCalls = detectMarkdownToolCalls(fullReply);
      if (markdownCalls.length > 0) {
        toolCalls.push(...markdownCalls);
      }
    }

    if (toolCalls.length > 0) {
      // Record assistant message with tool calls
      history.push({
        role: "assistant",
        content: fullReply || null,
        tool_calls: toolCalls
      });

      // Execute each tool sequentially
      for (const tc of toolCalls) {
        let argsObj = {};
        try {
          argsObj = JSON.parse(tc.function.arguments || "{}");
        } catch {
          argsObj = { raw: tc.function.arguments };
        }

        const result = await executeTool(tc.function.name, argsObj);

        history.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify(result)
        });
      }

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
          await runSynthesisPass(history);
          break;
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
}

// ─────────────────────────────────────────────────────────────
// 10. Slash Commands Implementation
// ─────────────────────────────────────────────────────────────
async function handleInitCommand(args = "") {
  const isForce = typeof args === "string" && (args.includes("--force") || args.includes("-f") || args.includes("force"));
  const cortexCandidates = [
    path.join(WORKING_DIR, "cortex.md"),
    path.join(WORKING_DIR, "CORTEX.md")
  ];
  for (const c of cortexCandidates) {
    if (fs.existsSync(c) && !isForce) {
      console.log(`\n${THEME.warning}● ${path.basename(c)} already exists in ${WORKING_DIR}.${THEME.reset}`);
      console.log(`${THEME.dim}Use /memory to view its contents, or /init --force to re-analyze and overwrite.${THEME.reset}\n`);
      return;
    }
  }

  process.stdout.write(`\n${THEME.brand}● Analyzing project codebase to generate in-detail cortex.md...${THEME.reset} `);
  const cortexPath = path.join(WORKING_DIR, "cortex.md");

  try {
    const analysis = analyzeProjectCodebase(WORKING_DIR);
    const content = generateCortexMd(WORKING_DIR, analysis);
    fs.writeFileSync(cortexPath, content, "utf8");
    resetHistory();

    console.log(`${THEME.success}✔ Done!${THEME.reset}\n`);
    console.log(`  ${THEME.success}✔ Successfully created cortex.md in ${WORKING_DIR}${THEME.reset}`);
    console.log(`  ${THEME.dim}Detailed project architecture and engineering guidelines are now loaded as default memory in every session.${THEME.reset}`);
    console.log(`  ${THEME.dim}Run /memory anytime to inspect active project memory.${THEME.reset}\n`);
  } catch (err) {
    console.log(`\n${THEME.error}❌ Could not create cortex.md:${THEME.reset} ${err.message}\n`);
  }
}

async function handleCompactCommand() {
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
      })
    });

    if (res.ok) {
      const data = await res.json();
      const summary = data.choices?.[0]?.message?.content || "";
      resetHistory();
      history.push({
        role: "assistant",
        content: `[Context Compacted]: Summary of earlier session context:\n${summary}`
      });
      saveCurrentSession();
      console.log(`  ${THEME.success}✔ Context compacted successfully.${THEME.reset} (${messagesToSummarize.length} messages -> 1 summary)\n`);
    } else {
      console.log(`  ${THEME.error}✖ Failed to summarize history.${THEME.reset}\n`);
    }
  } catch (err) {
    console.log(`  ${THEME.error}✖ Error compacting history: ${err.message}${THEME.reset}\n`);
  }
}

async function handleDoctorCommand() {
  console.log(`\n${THEME.brand}${THEME.bold}● Cortex CLI Health Check & Diagnostics${THEME.reset}\n`);

  // 1. Endpoint Check
  process.stdout.write(`  Checking FreeLLMAPI endpoint (${BASE_URL})... `);
  let endpointOk = false;
  try {
    const res = await fetch(`${BASE_URL}/models`, {
      headers: { "Authorization": `Bearer ${API_KEY}` },
      signal: AbortSignal.timeout(3000)
    });
    if (res.ok) {
      console.log(`${THEME.success}✔ OK (${res.status})${THEME.reset}`);
      endpointOk = true;
    } else {
      console.log(`${THEME.warning}⚠ HTTP ${res.status}${THEME.reset}`);
    }
  } catch (e) {
    console.log(`${THEME.error}✖ Unreachable (${e.message})${THEME.reset}`);
  }

  // 2. API Key Check
  process.stdout.write(`  Checking API Key... `);
  if (API_KEY) {
    const masked = API_KEY.slice(0, 12) + "..." + API_KEY.slice(-4);
    console.log(`${THEME.success}✔ Present${THEME.reset} ${THEME.dim}(${masked})${THEME.reset}`);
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
  if (!endpointOk) {
    console.log(`  ${THEME.warning}👉 FreeLLMAPI is not currently responding at ${BASE_URL}.${THEME.reset}`);
    console.log(`  ${THEME.dim}Start your FreeLLMAPI service or configure OPENAI_BASE_URL in .env${THEME.reset}\n`);
  } else {
    console.log(`  ${THEME.success}✔ All systems operational and ready to assist.${THEME.reset}\n`);
  }
}

function handleGitCommand() {
  const branch = getGitBranch();
  if (!branch) {
    console.log(`\n${THEME.dim}Working directory is not inside a git repository.${THEME.reset}\n`);
    return;
  }

  console.log(`\n${THEME.brand}● Git Status [Branch: ${branch}]${THEME.reset}`);
  try {
    const status = execSync("git status --short", { cwd: WORKING_DIR }).toString().trim();
    if (status) {
      console.log(status.split("\n").map(l => `  ${l}`).join("\n"));
    } else {
      console.log(`  ${THEME.success}Working tree clean.${THEME.reset}`);
    }

    console.log(`\n${THEME.dim}Recent Commits:${THEME.reset}`);
    const log = execSync("git log -n 3 --oneline", { cwd: WORKING_DIR }).toString().trim();
    console.log(log.split("\n").map(l => `  ${THEME.dim}${l}${THEME.reset}`).join("\n"));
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
  printBoxLine(`${THEME.brand}${THEME.bold}● Cortex CLI${THEME.reset} ${THEME.dim}(v2.5 Autonomous Engineering Agent)${THEME.reset}`, width);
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

  if (!API_KEY) {
    console.error(`\n${THEME.error}❌ Error: OPENAI_API_KEY environment variable is not set.${THEME.reset}`);
    console.log(`${THEME.dim}Add it to .env or pass it as an argument: node cli.js freellmapi-YOURKEY${THEME.reset}\n`);
    process.exit(1);
  }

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
    terminal: process.stdin.isTTY ?? true
  });

  let multilineBuffer = [];
  let bufferTimeout = null;
  let isExecuting = false;
  let lastReturnAt = 0;
  let lastCtrlJAt = 0;
  let isPasting = false;
  let pasteResetTimer = null;

  // Intercept raw stdin to detect multiline paste streams from clipboard
  if (process.stdin && typeof process.stdin.prependListener === "function") {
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
        console.log(`\n${THEME.brand}● Executing shell command:${THEME.reset} ${THEME.bold}${shellCmd}${THEME.reset}`);
        const res = await toolRunCommand({ command: shellCmd });
        if (res.stdout) process.stdout.write(res.stdout);
        if (res.stderr) process.stderr.write(`${THEME.error}${res.stderr}${THEME.reset}`);
      }
      console.log("");
      printPromptHeader();
      rl.setPrompt(getPromptString());
      rl.prompt();
      return;
    }

    // Slash Commands
    if (input.startsWith("/")) {
      const parts = input.split(" ");
      const cmd = parts[0].toLowerCase();
      const val = parts.slice(1).join(" ").trim();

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
          currentSessionId = `session_${Date.now()}`;
          currentSessionTitle = "New Session";
          currentSessionCreatedAt = Date.now();
          isCustomNamed = false;
          resetHistory();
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
            rl.pause();
            const inputName = await askConsoleQuestion(`\n  ${THEME.brand}Enter new session name${THEME.reset} [current: "${currentSessionTitle}"]: `);
            rl.resume();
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
          currentSessionId = `session_${Date.now()}`;
          currentSessionTitle = "New Session";
          currentSessionCreatedAt = Date.now();
          isCustomNamed = false;
          resetHistory();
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
            saveCurrentSession();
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
        case "/analyze": {
          console.log(`\n${THEME.brand}● Scanning and analyzing project files in:${THEME.reset} ${THEME.bold}${WORKING_DIR}${THEME.reset}...`);
          try {
            const analysis = analyzeProjectCodebase(WORKING_DIR);
            const infoContent = generateInformationMd(WORKING_DIR, analysis);
            const infoPath = path.join(WORKING_DIR, "information.md");
            fs.writeFileSync(infoPath, infoContent, "utf8");
            resetHistory();
            console.log(`\n${THEME.success}✔ Successfully analyzed ${analysis.totalFiles} files (${analysis.totalLines.toLocaleString()} LOC).${THEME.reset}`);
            if (analysis.detectedFrameworks.length > 0) {
              console.log(`  ${THEME.cyan}Stack:${THEME.reset}  ${analysis.detectedFrameworks.join(", ")}`);
            }
            if (analysis.routes.length > 0) {
              console.log(`  ${THEME.cyan}Routes:${THEME.reset} ${analysis.routes.map((r) => r.route).join(", ")}`);
            }
            console.log(`${THEME.success}✔ Updated ${infoPath}${THEME.reset}`);
            console.log(`${THEME.dim}Foundational context reloaded into Cortex CLI memory.${THEME.reset}\n`);
          } catch (err) {
            console.log(`\n${THEME.error}❌ Error during project scan: ${err.message}${THEME.reset}\n`);
          }
          break;
        }

        case "/info":
        case "/context": {
          const memory = loadProjectMemory(WORKING_DIR);
          if (memory && memory.info) {
            console.log(`\n${THEME.brand}● Foundational Project Context (${memory.info.file}):${THEME.reset}\n`);
            const lines = memory.info.content.split("\n");
            console.log(lines.slice(0, 35).join("\n"));
            if (lines.length > 35) {
              console.log(`\n${THEME.dim}... [${lines.length - 35} more lines in ${memory.info.file}. Type /read information.md to view full document]${THEME.reset}\n`);
            } else {
              console.log("");
            }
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
        case "/summarize":
          await handleCompactCommand();
          break;

        case "/project":
        case "/setup": {
          rl.pause();
          await runFirstTimeOnboardingIfNeeded(true);
          rl.resume();
          rl.setPrompt(getPromptString());
          break;
        }

        case "/tokens":
        case "/cost":
        case "/stats":
          console.log(`\n${THEME.brand}● Session Statistics:${THEME.reset}`);
          console.log(`  Session ID         : ${currentSessionId}`);
          console.log(`  Session Title      : "${currentSessionTitle}"`);
          console.log(`  Conversation Turns : ${history.length} messages`);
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
            const newDir = resolvePath(val);
            if (fs.existsSync(newDir) && fs.statSync(newDir).isDirectory()) {
              WORKING_DIR = newDir;
              resetHistory();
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
          const res = toolListDirectory({ path: val || "." });
          console.log(`\n${res.items}\n`);
          break;
        }

        case "/read":
        case "/cat": {
          if (val) {
            const res = toolReadFile({ path: val });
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
          } else {
            AUTO_APPROVE = !AUTO_APPROVE;
            console.log(`\nPermissions toggled: Auto-approve is now ${AUTO_APPROVE ? "ON" : "OFF (Confirming)"}.\n`);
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
  ${THEME.brand}/init${THEME.reset}, ${THEME.brand}/in${THEME.reset}           Analyze workspace and create detailed cortex.md project memory
  ${THEME.brand}/memory${THEME.reset}               View active project memory loaded from cortex.md
  ${THEME.brand}/compact${THEME.reset}              Compact conversation history to conserve context
  ${THEME.brand}/tokens${THEME.reset}               Show message turns and token usage statistics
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

  function flushBuffer() {
    if (bufferTimeout) {
      clearTimeout(bufferTimeout);
      bufferTimeout = null;
    }
    const fullText = multilineBuffer.join("\n").trim();
    multilineBuffer = [];
    rl.setPrompt(PROMPT_PRIMARY);
    if (fullText) {
      if (rl.history && rl.history.length > 0) {
        rl.history[0] = fullText;
      }
      processUserPrompt(fullText);
    } else {
      printPromptHeader();
      rl.prompt();
    }
  }

  // Handle multi-line, paste, block delimiters, and continuation lines
  rl.on("line", (line) => {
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
        flushBuffer();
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
          flushBuffer();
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
          processUserPrompt(fullContent);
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
      processUserPrompt(singleCmd);
      return;
    }

    const fullText = multilineBuffer.join("\n").trim();
    multilineBuffer = [];
    rl.setPrompt(PROMPT_PRIMARY);

    if (fullText) {
      if (rl.history && rl.history.length > 0) {
        rl.history[0] = fullText;
      }
      processUserPrompt(fullText);
    } else {
      printPromptHeader();
      rl.prompt();
    }
  });

  // Ctrl+C Handling
  let lastSigint = 0;
  rl.on("SIGINT", () => {
    if (activeChildProcess) {
      console.log(`\n${THEME.warning}⚠️ Terminating active child process...${THEME.reset}`);
      activeChildProcess.kill();
      activeChildProcess = null;
      return;
    }

    if (activeAbortController) {
      console.log(`\n${THEME.warning}⚠️ Cancelling LLM query...${THEME.reset}`);
      activeAbortController.abort();
      activeAbortController = null;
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
    saveCurrentSession();
    console.log(`\n${THEME.dim}Session saved & closed.${THEME.reset}\n`);
    process.exit(0);
  });
}

// Global exit handler to guarantee sessions are saved
process.on("exit", () => {
  saveCurrentSession();
});

// ─────────────────────────────────────────────────────────────
// 12. Main Entrypoint
// ─────────────────────────────────────────────────────────────
async function main() {
  if (runDoctorFlag) {
    await handleDoctorCommand();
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
    console.log(`\n${THEME.brand}● Analyzing project codebase to generate in-detail cortex.md in:${THEME.reset} ${THEME.bold}${WORKING_DIR}${THEME.reset}...\n`);
    const analysis = analyzeProjectCodebase(WORKING_DIR);
    const content = generateCortexMd(WORKING_DIR, analysis);
    const cortexPath = path.join(WORKING_DIR, "cortex.md");
    fs.writeFileSync(cortexPath, content, "utf8");
    console.log(`${THEME.success}✔ Successfully analyzed ${analysis.totalFiles} files (${analysis.totalLines.toLocaleString()} LOC).${THEME.reset}`);
    if (analysis.detectedFrameworks.length > 0) {
      console.log(`  ${THEME.cyan}Stack:${THEME.reset}  ${analysis.detectedFrameworks.join(", ")}`);
    }
    if (analysis.routes.length > 0) {
      console.log(`  ${THEME.cyan}Routes:${THEME.reset} ${analysis.routes.map((r) => r.route).join(", ")}`);
    }
    console.log(`\n${THEME.success}✔ Generated:${THEME.reset} ${cortexPath}\n`);
    return;
  }

  if (scanProjectFlag) {
    console.log(`\n${THEME.brand}● Scanning and analyzing project files in:${THEME.reset} ${THEME.bold}${WORKING_DIR}${THEME.reset}...\n`);
    const analysis = analyzeProjectCodebase(WORKING_DIR);
    const md = generateInformationMd(WORKING_DIR, analysis);
    const infoPath = path.join(WORKING_DIR, "information.md");
    fs.writeFileSync(infoPath, md, "utf8");
    console.log(`${THEME.success}✔ Successfully analyzed ${analysis.totalFiles} files (${analysis.totalLines.toLocaleString()} LOC).${THEME.reset}`);
    if (analysis.detectedFrameworks.length > 0) {
      console.log(`  ${THEME.cyan}Stack:${THEME.reset}  ${analysis.detectedFrameworks.join(", ")}`);
    }
    if (analysis.routes.length > 0) {
      console.log(`  ${THEME.cyan}Routes:${THEME.reset} ${analysis.routes.map((r) => r.route).join(", ")}`);
    }
    console.log(`\n${THEME.success}✔ Generated:${THEME.reset} ${infoPath}\n`);
    return;
  }

  if (singleShotPrompt) {
    if (!API_KEY) {
      console.error(`\n${THEME.error}❌ Error: OPENAI_API_KEY environment variable is not set.${THEME.reset}`);
      process.exitCode = 1;
      return;
    }

    // Auto-generate information.md if missing in WORKING_DIR
    const infoPath = path.join(WORKING_DIR, "information.md");
    if (!fs.existsSync(infoPath)) {
      try {
        const analysis = analyzeProjectCodebase(WORKING_DIR);
        const md = generateInformationMd(WORKING_DIR, analysis);
        fs.writeFileSync(infoPath, md, "utf8");
        resetHistory();
      } catch {}
    }

    if (RESUME_FLAG || RESUME_SESSION_ID) {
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
    await runAgentLoop(singleShotPrompt);
    return;
  } else {
    await startREPL();
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exitCode = 1;
});
