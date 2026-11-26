# cortex-cli project guide

Generated from the files currently present in this project. Review and edit this guide when the code changes.

## Project

- Inspected text files: 8
- Description: Zero-dependency autonomous terminal AI engineering assistant (source: `package.json`)
- Version: `1.0.0` (source: `package.json`)

## Entry points

- `cli.js`

## Project commands

Run each script from the directory containing its manifest.

- `npm run start` → `node cli.js` (`package.json`)
- `npm run cortex` → `node cli.js` (`package.json`)
- `npm run cli` → `node cli.js` (`package.json`)
- `npm run doctor` → `node cli.js --doctor` (`package.json`)
- `npm run test` → `node --test` (`package.json`)

## CLI commands found in source

`/analyze`, `/cat`, `/cd`, `/clear`, `/compact`, `/context`, `/continue`, `/cost`, `/cwd`, `/diff`, `/dir`, `/doctor`, `/effort`, `/exit`, `/git`, `/help`, `/history`, `/id`, `/in`, `/info`, `/init`, `/iterations`, `/load`, `/ls`, `/m`, `/max-turns`, `/memory`, `/model`, `/multiline`, `/name`, `/new`, `/paste`, `/permission`, `/permissions`, `/project`, `/pwd`, `/q`, `/quit`, `/read`, `/reindex`, `/rename`, `/reset`, `/resume`, `/rules`, `/save`, `/scan`, `/session-id`, `/session_id`, `/sessionid`, `/sessions`, `/setup`, `/stats`, `/summarize`, `/title`, `/tokens`, `/turns`

## Modules and declared exports

- `cli.js` — entry point; declared functions include `loadEnvironmentConfig`, `loadSetupConfig`, `saveSetupConfig`, `loadProjectMemory`, `runFirstTimeOnboardingIfNeeded`, `executeTool`, `buildSystemPrompt`, `saveCurrentSession`, `loadSession`, `runSynthesisPass`, `runAgentLoop`, `handleInitCommand`, `handleCompactCommand`, `handleDoctorCommand`, `handleGitCommand`, `startREPL`; references `project-init.js`, `package.json`
- `project-init.js` — exports `analyzeProjectForInit`, `generateProjectGuide`, `isPrivateFile`

## Directory map

- `test/` — 2 inspected text files

## Sections named in entry point comments

- `cli.js`: Brand Styling & Theme (Cortex CLI Aesthetic)
- `cli.js`: Environment & Configuration Loader
- `cli.js`: CLI Configuration, Setup & Flags
- `cli.js`: Git Helper, Codebase Scanner & Project Memory
- `cli.js`: Machine Tools Implementation
- `cli.js`: OpenAI Function Calling Schemas
- `cli.js`: Visual Cards & Tool Execution
- `cli.js`: System Prompt & Context Initialization
- `cli.js`: Session Persistence & Continuity
- `cli.js`: Autonomous Agent Loop (Streaming + Multi-Step Tool Calls)
- `cli.js`: Slash Commands Implementation
- `cli.js`: Interactive Cortex TUI & REPL
- `cli.js`: Main Entrypoint

## README topics

The project's `README.md` documents: 🌟 Key Features, 🚀 Quick Start, 1. Prerequisites, 2. Setup, 💻 Usage, Interactive Terminal Assistant (Cortex CLI Mode), Multi-Line Input & Editing, Project-Based Session Persistence & Resuming, Resume Latest Session Immediately, Single-Shot Terminal Task, Single-Shot Task with Previous Session Context, Run Health Diagnostics, ⚙️ CLI Options & Flags, ⚡ Interactive Slash Commands, 📝 Multi-Line Prompting & Terminal Editing.

## Environment variable names referenced in source

`APPDATA`, `MAX_RETRIES`, `MAX_TOOL_ITERATIONS`, `MAX_TURNS`, `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_EFFORT`, `OPENAI_MODEL`, `OPENAI_TIMEOUT_MS`, `PROJECT_DIR`, `REASONING_EFFORT`, `WORKING_DIR`, `XDG_CONFIG_HOME`

## Observed conventions

- 2 test files found; examples: `test/cli.test.js`, `test/project-init.test.js`.

## Working with this project

- Read the files relevant to the task and use the verification scripts declared by the package you change.

## Scan limits

- Skipped 1 private files, 0 files over 256 KiB, and 0 unreadable paths.
- Generated and dependency directories were excluded. Lockfile names can identify the package manager.
