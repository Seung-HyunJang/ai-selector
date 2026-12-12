#!/usr/bin/env node
// ai-selector 설치 스크립트 (Windows / macOS / Linux 공통, 의존성 없음)
//
//   node install.mjs                 전역 설치 (~/.claude) — 모든 프로젝트에 적용
//   node install.mjs --project DIR   특정 프로젝트(DIR/.claude)에만 설치
//   node install.mjs --set-model     기본 모델을 opusplan 으로 설정 (기존 값이 없을 때만)
//   node install.mjs --uninstall     설치한 내용 제거 (--project DIR 과 함께 쓸 수 있음)

import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const projectIdx = args.indexOf("--project");
const projectDir = projectIdx >= 0 ? resolve(args[projectIdx + 1] || ".") : null;

const base = projectDir ? join(projectDir, ".claude") : join(homedir(), ".claude");
const memoryFile = projectDir ? join(projectDir, "CLAUDE.md") : join(base, "CLAUDE.md");
const settingsFile = join(base, "settings.json");
const toolDir = join(base, "ai-selector");
const agentsDir = join(base, "agents");
const agentFiles = readdirSync(join(SRC, ".claude", "agents")).filter((f) => f.endsWith(".md"));

const posix = (p) => p.replace(/\\/g, "/");
const hookCommand = projectDir
  ? `node "$CLAUDE_PROJECT_DIR/.claude/ai-selector/classify.mjs" --hook`
  : `node "${posix(join(toolDir, "classify.mjs"))}" --hook`;
const importLine = projectDir ? "@.claude/ai-selector/model-routing.md" : "@~/.claude/ai-selector/model-routing.md";
const MARK_START = "<!-- ai-selector:start -->";
const MARK_END = "<!-- ai-selector:end -->";

function readJson(file) {
  if (!existsSync(file)) return {};
  const raw = readFileSync(file, "utf8").trim();
  if (!raw) return {};
  try { return JSON.parse(raw); } catch {
    console.error(`✗ ${file} 이 올바른 JSON 이 아닙니다. 직접 고친 뒤 다시 실행하세요.`);
    process.exit(1);
  }
}

function isOurHook(group) {
  return (group.hooks || []).some((h) => String(h.command || "").includes("classify.mjs") && String(h.command).includes("ai-selector"));
}

function install() {
  mkdirSync(toolDir, { recursive: true });
  mkdirSync(agentsDir, { recursive: true });

  for (const f of ["classify.mjs", "model-routing.md"]) copyFileSync(join(SRC, ".claude", "ai-selector", f), join(toolDir, f));
  for (const f of agentFiles) copyFileSync(join(SRC, ".claude", "agents", f), join(agentsDir, f));
  console.log(`✓ 서브에이전트 ${agentFiles.length}개 → ${agentsDir}`);
  console.log(`✓ 분류기·규칙 → ${toolDir}`);

  const settings = readJson(settingsFile);
  if (existsSync(settingsFile)) copyFileSync(settingsFile, settingsFile + ".ai-selector.bak");
  settings.hooks ??= {};
  const groups = (settings.hooks.UserPromptSubmit ??= []).filter((g) => !isOurHook(g));
  groups.push({ hooks: [{ type: "command", command: hookCommand, timeout: 10 }] });
  settings.hooks.UserPromptSubmit = groups;
  if (has("--set-model")) {
    if (!settings.model) { settings.model = "opusplan"; console.log("✓ 기본 모델 = opusplan (계획은 Opus, 실행은 Sonnet)"); }
    else console.log(`• 기본 모델이 이미 '${settings.model}' 로 설정돼 있어 그대로 둡니다.`);
  }
  writeFileSync(settingsFile, JSON.stringify(settings, null, 2) + "\n");
  console.log(`✓ UserPromptSubmit 훅 등록 → ${settingsFile}`);

  let memory = existsSync(memoryFile) ? readFileSync(memoryFile, "utf8") : "";
  if (!memory.includes(MARK_START)) {
    memory = memory.replace(/\s*$/, "") + `${memory.trim() ? "\n\n" : ""}${MARK_START}\n${importLine}\n${MARK_END}\n`;
    writeFileSync(memoryFile, memory);
  }
  console.log(`✓ 라우팅 규칙 import → ${memoryFile}`);
  console.log("\n완료! Claude Code 를 새로 시작한 뒤 /agents 로 fast-haiku · builder-sonnet · architect-opus 가 보이는지 확인하세요.");
}

function uninstall() {
  for (const f of agentFiles) rmSync(join(agentsDir, f), { force: true });
  rmSync(toolDir, { recursive: true, force: true });
  if (existsSync(settingsFile)) {
    const settings = readJson(settingsFile);
    if (settings.hooks?.UserPromptSubmit) {
      settings.hooks.UserPromptSubmit = settings.hooks.UserPromptSubmit.filter((g) => !isOurHook(g));
      if (!settings.hooks.UserPromptSubmit.length) delete settings.hooks.UserPromptSubmit;
      if (!Object.keys(settings.hooks).length) delete settings.hooks;
    }
    writeFileSync(settingsFile, JSON.stringify(settings, null, 2) + "\n");
  }
  if (existsSync(memoryFile)) {
    const memory = readFileSync(memoryFile, "utf8");
    const re = new RegExp(`\\n*${MARK_START}[\\s\\S]*?${MARK_END}\\n?`);
    writeFileSync(memoryFile, memory.replace(re, "\n").replace(/^\n+/, ""));
  }
  console.log("✓ ai-selector 를 제거했습니다. (기본 모델 설정은 그대로 두었습니다)");
}

has("--uninstall") ? uninstall() : install();
