# my-context

my-context는 여러 프로젝트에서 개인 원칙과 개발 지식 관리·추출 절차를 재사용하는 저장소예요. 프로젝트가 바뀌어도 같은 판단 기준을 반복해서 설명하지 않도록, **필요한 내용만 MCP로 찾아 활용**할 수 있어요.

## 어떻게 동작하나요?

```mermaid
flowchart TB
    A["my-context · 개인 원칙과 지식 관리·추출"]
    B["원격 MCP · 관련 자산 검색·조회"]
    C["AI 에이전트 · 판단·계획·실행"]
    D["개발 프로젝트 · 코드·검증"]
    A --> B --> C --> D
```

my-context는 두 종류의 자산을 제공해요. **개인 원칙(Knowledge)**은 판단 기준이고, **지식 관리·추출 Skill**은 개인 지식에 관한 작업 절차예요. 공통 Native Skill은 [my-skills](https://github.com/SEONGMINY/my-skills)에서 관리해요. 둘은 독립적으로 선택하거나 함께 활용할 수 있어요. 실제 작업과 권한 판단은 각 프로젝트와 에이전트가 맡아요.

## 이런 상황에서 사용해요

| 이런 상황에서 | 무엇을 하나요? |
| --- | --- |
| [요구사항과 의도가 모호할 때](content/personal/lookup-context-aware-reasoning/knowledge.md) | 필요한 질문으로 목표와 범위를 명확히 해요. |
| [구현 방법이 고민될 때](content/personal/lookup-implementation-strategy/knowledge.md) | 기존 코드와 계약을 확인하고 구현 대안을 비교해요. |
| [코드 구조가 복잡할 때](content/personal/lookup-responsibility-driven-design/knowledge.md) | 모듈의 책임과 협력 관계를 검토해요. |
| [개발 경험을 정리할 때](skills/extract-development-insights/SKILL.md) | 다른 프로젝트에도 적용 가능한 인사이트 후보를 찾아요. |
| [지식을 등록하거나 수정할 때](skills/manage-dev-knowledge/SKILL.md) | 기존 자산을 검토하고 승인된 Git 변경·게시 절차를 따라요. |

전체 자산: [개인 원칙](content/personal/) · [지식 관리·추출 Skill](skills/)

## 시작하기

원격 MCP에 연결하고 운영자가 허용한 계정으로 로그인해 주세요.

1. Codex에 연결해 주세요.
   ```bash
   codex mcp add my-context --url https://minylee.my-context.workers.dev/mcp
   ```
2. 브라우저에서 로그인해 주세요. 필요하면 `codex mcp login my-context`를 실행해 주세요.
3. 새 세션에서 `my-context의 chub_list를 호출해줘`라고 요청해 연결을 확인해 주세요.
4. 이제 원하는 작업을 자연어로 요청하면 돼요.

제품 이해, 문서 검토, 도메인 스토리텔링, 개발 작업 조율은 [my-skills](https://github.com/SEONGMINY/my-skills)의 Native Skill을 사용해요. my-context는 필요할 때 개인 판단 원칙을 제공하며 Native Skill 실행을 전제로 하지 않아요.

예를 들어:

> my-context 사용해서 기존 인터페이스를 재사용할지 판단해줘.

계획만 요청하면 실행하지 않고, 실제 실행은 사용자와 프로젝트가 허용한 범위에서 진행해요.

> my-context 사용해서 이 프로젝트에서 얻은 인사이트를 기존 지식과 비교하고 등록 계획 세워줘.

관리 절차도 MCP로 읽을 수 있지만 **MCP는 읽기 전용**이에요. 실제 지식 원본의 등록·수정·게시에는 접근 가능한 Git 작업 환경과 사용자 승인이 필요해요.

관련 작업에서는 별도 활성화 없이 자산을 선택적으로 참고할 수 있어요. 실제 자동 선택은 호스트·모델에 따라 달라지므로, 활용 여부를 확실히 확인하려면 `my-context 사용해서 ...`라고 요청해 주세요. 연결·인증 문제는 [진단 안내](docs/MCP-USAGE.md)를 참고해 주세요.

> **공개 범위:** Git 원본은 공개되어 있어요. Cloudflare Access는 운영 MCP 접속만 제한하므로 민감한 내용을 커밋하기 전에 공개 범위를 확인해 주세요.

## 더 알아보기

- [MCP 연결과 진단](docs/MCP-USAGE.md)
- [개발 지식 관리](skills/manage-dev-knowledge/SKILL.md)
- [개발 안내](AGENTS.md) · [운영과 배포](docs/DEPLOYMENT.md) · [E2E 검증](test/workflow-evaluation.md)
