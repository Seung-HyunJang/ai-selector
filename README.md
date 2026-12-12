# ai-selector

Claude Code(터미널·데스크톱 앱·GitHub `@claude`)에서 **작업 유형·방법·복잡도에 따라 Haiku / Sonnet / Opus 를 자동으로 골라 쓰게** 해 주는 설정 모음입니다.
Claude Code 공식 기능(서브에이전트의 `model` 지정, `opusplan`, 훅, `claude-code-action`)만 사용하므로 **Pro/Max 구독과 API 키 모두에서 동작**하고, 별도 프록시 서버가 필요 없습니다.

## 어떻게 동작하나요?

```
사용자 요청 ──▶ [UserPromptSubmit 훅] classify.mjs 가 요청을 분석
                  │   (키워드 · 길이 · 언급 파일 수 · 단계 수 · #수동지정)
                  ▼
           권장 티어를 Claude 에게 알려줌 ──▶ 메인 세션이 알맞은 서브에이전트에 위임
                                               ├─ fast-haiku     (model: haiku,  effort: low)
                                               ├─ builder-sonnet (model: sonnet, effort: medium)
                                               └─ architect-opus (model: opus,   effort: high)
```

| 티어 | 서브에이전트 | 이런 작업에 |
|---|---|---|
| **Haiku** | `fast-haiku` | 코드/파일 검색, 오타·이름 변경, 포맷팅, 주석, 요약·번역, 커밋 메시지 |
| **Sonnet** | `builder-sonnet` | 기능 구현, 원인이 분명한 버그 수정, 테스트 작성, 한정된 리팩터링 |
| **Opus** | `architect-opus` | 아키텍처·설계, 대규모 리팩터링/마이그레이션, 원인 불명 버그, 보안·성능·동시성 |

추가로 메인 세션 기본 모델을 **`opusplan`**(계획 모드에서는 Opus, 실행할 때는 Sonnet)으로 둘 수 있습니다.

### 구성 파일

| 경로 | 역할 |
|---|---|
| `.claude/agents/*.md` | 티어별 서브에이전트 3종 (`model`, `effort` 지정) |
| `.claude/ai-selector/classify.mjs` | 요청 복잡도 분류기 (의존성 없는 Node 스크립트, 훅·CLI·Actions 공용) |
| `.claude/ai-selector/model-routing.md` | Claude 에게 주는 위임 규칙 |
| `.claude/settings.json` | 이 저장소에서 쓰는 훅 등록 + `opusplan` 예시 |
| `install.mjs` | 전역/프로젝트 설치·제거 스크립트 (Windows·macOS·Linux 공통) |
| `.github/workflows/claude.yml` | GitHub `@claude` 호출 시 모델 자동 선택 워크플로 |

## 설치 (내 컴퓨터)

필요한 것: [Claude Code](https://code.claude.com/docs), [Node.js 18 이상](https://nodejs.org), Git

### Windows (PowerShell)

```powershell
git clone https://github.com/Seung-HyunJang/ai-selector.git
cd ai-selector
node install.mjs --set-model
```

### macOS / Linux

```bash
git clone https://github.com/Seung-HyunJang/ai-selector.git
cd ai-selector
node install.mjs --set-model
```

`install.mjs` 가 하는 일 (모든 프로젝트에 적용되는 전역 설치, `~/.claude`):

1. 서브에이전트 3개를 `~/.claude/agents/` 에 복사
2. 분류기와 규칙을 `~/.claude/ai-selector/` 에 복사
3. `~/.claude/settings.json` 에 `UserPromptSubmit` 훅 추가 (기존 설정은 유지, 백업은 `settings.json.ai-selector.bak`)
4. `~/.claude/CLAUDE.md` 에 라우팅 규칙 import 한 줄 추가
5. `--set-model` 을 주면 기본 모델이 비어 있을 때만 `opusplan` 으로 설정

설치 후 Claude Code 를 새로 시작하고 `/agents` 를 입력해 `fast-haiku`, `builder-sonnet`, `architect-opus` 가 보이면 끝입니다.

옵션

```bash
node install.mjs --project C:\path\to\my-project   # 특정 프로젝트에만 설치
node install.mjs --uninstall                        # 전역 설치 제거
node install.mjs --project <경로> --uninstall        # 프로젝트 설치 제거
```

> 이 저장소를 그대로 열어서 Claude Code 를 실행해도 `.claude/` 설정이 바로 적용됩니다(설치 없이 체험).

## 사용법

평소처럼 요청하면 됩니다. 매 요청마다 분류기가 권장 티어를 붙여 주고, Claude 가 그에 맞는 서브에이전트에 일을 맡깁니다.

- `README 오타 고쳐줘` → **haiku**
- `로그인 API에 비밀번호 재설정 기능 구현해줘` → **sonnet**
- `간헐적으로 데드락이 나는데 원인 분석해줘` → **opus**
- `결제 서비스를 마이크로서비스로 마이그레이션하는 계획 세워줘` → **opus**

직접 고정하고 싶으면 요청에 `#haiku` / `#sonnet` / `#opus` 를 넣으세요. 특정 에이전트를 지목하는 것도 됩니다: `@"architect-opus (agent)" 이 구조 검토해줘`.

분류 결과만 확인하기:

```bash
node .claude/ai-selector/classify.mjs --json "인증 흐름 보안 리뷰해줘"
```

## GitHub 에서 쓰기 (`@claude`)

`.github/workflows/claude.yml` 은 이슈·PR 코멘트에서 `@claude` 를 부르면 모델을 골라 [`anthropics/claude-code-action`](https://github.com/anthropics/claude-code-action) 을 실행합니다.

모델 결정 순서

1. 이슈/PR 라벨 `model:haiku`, `model:sonnet`, `model:opus`
2. 코멘트 안의 `#haiku` / `#sonnet` / `#opus`
3. 둘 다 없으면 `classify.mjs` 가 자동 판단

설정 방법

1. 이 저장소(또는 쓰려는 저장소)에 [Claude GitHub App](https://github.com/apps/claude) 설치
2. 저장소 **Settings → Secrets and variables → Actions** 에 시크릿 하나 추가
   - 구독(Pro/Max) 사용: 터미널에서 `claude setup-token` 실행 후 나온 값을 `CLAUDE_CODE_OAUTH_TOKEN` 으로
   - API 키 사용: `ANTHROPIC_API_KEY`
3. 다른 저장소에서 쓰려면 `.github/workflows/claude.yml` 과 `.claude/` 폴더를 함께 복사

## 내 기준에 맞게 바꾸기

- **분류 키워드**: `classify.mjs` 의 `RULES` 에 정규식을 추가/삭제
- **경계값**: `score >= 3` 이면 opus, `score <= -2` 면 haiku (같은 파일 하단)
- **모델·effort**: 각 에이전트 파일의 `model:` (`haiku`/`sonnet`/`opus`/`fable`/전체 모델 ID) 과 `effort:` (`low`~`max`)
- **위임 원칙**: `model-routing.md`

## 왜 이 방식을 골랐나요? (다른 오픈소스와 비교)

| 방식 | 장점 | 단점 |
|---|---|---|
| **ai-selector (이 저장소)** — 공식 서브에이전트·훅·`opusplan` 조합 | 구독/API 키 모두 동작, 프록시 불필요, GitHub Actions 와 같은 분류기 공유, 설치·제거 간단 | 메인 세션 모델 자체를 요청마다 바꾸지는 않고 "위임"으로 나눔 |
| [claude-code-router](https://github.com/musistudio/claude-code-router) | 로컬 게이트웨이로 요청 단위 라우팅, 여러 제공자(OpenAI·Gemini·DeepSeek 등) 혼용, 대시보드 | 별도 서버 실행 필요, 제공자 API 키 기반이라 Claude 구독 사용과는 맞지 않음 |
| LiteLLM auto router 등 범용 LLM 프록시 | 세밀한 라우팅·관측 | 설정·운영 부담이 큼 |

여러 회사 모델을 섞어 쓰거나 요청 단위로 강제 라우팅이 필요하면 claude-code-router 를 함께 쓰는 것도 방법입니다(`npm install -g @musistudio/claude-code-router@latest` → `ccr ui`).

## 참고 문서

- [Claude Code 서브에이전트](https://code.claude.com/docs/en/sub-agents)
- [Claude Code 모델 설정 (`opusplan`, effort)](https://code.claude.com/docs/en/model-config)
- [Claude Code 훅](https://code.claude.com/docs/en/hooks)
- [claude-code-action](https://github.com/anthropics/claude-code-action)
