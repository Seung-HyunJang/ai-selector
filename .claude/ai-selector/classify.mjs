#!/usr/bin/env node
// ai-selector: 작업 유형·방법·복잡도를 보고 Claude 모델 티어(haiku / sonnet / opus)를 고른다.
//
// 사용법
//   1) Claude Code UserPromptSubmit 훅:  node classify.mjs --hook   (stdin 으로 훅 JSON 입력)
//   2) CLI / GitHub Actions:              node classify.mjs --tier "프롬프트 텍스트"
//                                         echo "프롬프트" | node classify.mjs --tier
//   3) 설명 포함 JSON:                     node classify.mjs --json "프롬프트 텍스트"
//
// 수동 지정: 프롬프트에 #haiku / #sonnet / #opus 를 넣으면 그 티어로 고정된다.
// 의존성 없음 (Node 18+).

import { readFileSync } from "node:fs";

const RULES = {
  opus: [
    // 설계·아키텍처·계획
    /아키텍처|설계|architect|system design|design doc|청사진|로드맵|전략|trade-?off|트레이드오프/i,
    // 대규모 변경
    /전체\s*(리팩터|리팩토|구조)|대규모|마이그레이션|migrat|rewrite|재작성|모노레포|monorepo/i,
    // 어려운 디버깅
    /race condition|경쟁\s*조건|데드락|deadlock|메모리\s*누수|memory leak|간헐적|flaky|원인\s*(불명|을\s*모르)|root cause|근본\s*원인/i,
    // 보안·성능·정확성이 중요한 작업
    /보안|security|취약점|vulnerab|인증\s*흐름|auth(entication)?\s*flow|암호화|crypto|성능\s*최적화|performance tuning|동시성|concurren/i,
    // 깊은 사고 요청
    /깊이\s*(생각|분석)|think hard|ultrathink|심층|꼼꼼히\s*검토|여러\s*방안|비교\s*분석/i,
  ],
  haiku: [
    /오타|typo|철자|spelling/i,
    /이름\s*(바꿔|변경)|rename/i,
    /포맷|format(ting)?|들여쓰기|indent|lint\s*fix|prettier/i,
    /주석\s*(추가|달아)|add comments?|docstring/i,
    /찾아\s*줘|어디\s*(에|있)|검색|grep|find (the|where)|list (all|the) files|파일\s*목록/i,
    /요약|summar|번역|translat|설명해\s*줘|what does .* do|뭐\s*하는/i,
    /커밋\s*메시지|commit message|버전\s*(올려|bump)|version bump|changelog/i,
  ],
  sonnet: [
    /구현|implement|기능\s*추가|add (a )?feature|만들어\s*줘|build/i,
    /버그|bug|fix|고쳐|수정|에러|error|exception/i,
    /테스트|test|리팩터|리팩토|refactor|api|엔드포인트|endpoint|컴포넌트|component/i,
  ],
};

export function classify(text = "") {
  const prompt = String(text);
  const reasons = [];

  const forced = prompt.match(/#(haiku|sonnet|opus)\b/i);
  if (forced) {
    const tier = forced[1].toLowerCase();
    return { tier, score: null, reasons: [`수동 지정 #${tier}`] };
  }

  let score = 0; // 음수 = haiku 쪽, 양수 = opus 쪽
  for (const re of RULES.opus) if (re.test(prompt)) { score += 3; reasons.push(`opus 신호: ${re.source.slice(0, 40)}…`); }
  for (const re of RULES.haiku) if (re.test(prompt)) { score -= 2; reasons.push(`haiku 신호: ${re.source.slice(0, 40)}…`); }
  let sonnetHits = 0;
  for (const re of RULES.sonnet) if (re.test(prompt)) sonnetHits++;
  if (sonnetHits) reasons.push(`sonnet 신호 ${sonnetHits}개`);

  // 길이·범위 신호
  const len = prompt.trim().length;
  if (len > 1200) { score += 2; reasons.push("긴 요청(1200자 초과)"); }
  else if (len > 500) { score += 1; reasons.push("중간 길이 요청(500자 초과)"); }
  else if (len < 60 && sonnetHits === 0 && score <= 0) { score -= 1; reasons.push("짧은 요청(60자 미만)"); }

  const fileRefs = (prompt.match(/[\w./-]+\.(ts|tsx|js|jsx|py|go|rs|java|kt|rb|cs|cpp|c|h|md|json|ya?ml)\b/g) || []).length;
  if (fileRefs >= 5) { score += 2; reasons.push(`파일 ${fileRefs}개 언급`); }

  const steps = (prompt.match(/^\s*(\d+[.)]|[-*])\s+/gm) || []).length;
  if (steps >= 5) { score += 1; reasons.push(`단계 ${steps}개`); }

  let tier = "sonnet";
  if (score >= 3) tier = "opus";
  else if (score <= -2 && sonnetHits <= 1) tier = "haiku";

  return { tier, score, reasons };
}

const AGENT = { haiku: "fast-haiku", sonnet: "builder-sonnet", opus: "architect-opus" };

function readStdin() {
  try { return readFileSync(0, "utf8"); } catch { return ""; }
}

function main() {
  const [, , mode = "--tier", ...rest] = process.argv;
  const argText = rest.join(" ");

  if (mode === "--hook") {
    let prompt = "";
    try { prompt = JSON.parse(readStdin() || "{}").prompt || ""; } catch { /* 입력 오류는 무시 */ }
    if (!prompt.trim() || prompt.trim().startsWith("/")) return; // 슬래시 명령은 건드리지 않음
    const { tier, reasons } = classify(prompt);
    const context =
      `[ai-selector] 이 요청의 권장 모델 티어: ${tier.toUpperCase()} (${reasons.slice(0, 3).join(", ") || "기본값"}). ` +
      `model-routing 규칙에 따라, 이 작업의 본 작업은 '${AGENT[tier]}' 서브에이전트(${tier})에 위임하는 것을 우선 고려하라. ` +
      `단, 한두 줄로 바로 답할 수 있는 질문이면 위임하지 말고 직접 답하라.`;
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: context },
    }));
    return;
  }

  const text = argText || readStdin();
  const result = classify(text);
  if (mode === "--json") process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  else process.stdout.write(result.tier + "\n");
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("classify.mjs")) {
  try { main(); } catch { process.exit(0); } // 훅이 실패해도 Claude Code 작업은 막지 않는다
}
