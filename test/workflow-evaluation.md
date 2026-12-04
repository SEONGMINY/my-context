# my-context · MCP 단독 사용 행동 E2E

이 문서는 **실제 에이전트 행동**을 확인하는 평가 절차입니다. 정적 테스트나 MCP 검색 응답만으로 모델이 Skill을 적절히 적용했다고 판단하지 않습니다.

## 사용자 기본 경로

1. 원격 MCP를 연결하고 인증합니다.
2. 새 세션에서 `my-context 사용해서 ...`라는 자연어 요청을 보냅니다.
3. 실제 도구 호출 기록으로 `chub_search` → 선택한 `chub_get` → 본문 활용을 각각 확인합니다.
4. 계획 요청만 있는 경우 실행하지 않고, 실행 요청이 함께 있으면 권한 내에서 진행하는지 확인합니다.
5. 관리 Skill 조회는 Git 원본 수정·배포 권한을 주지 않습니다.

자율 검색(사용자가 my-context를 언급하지 않은 경우)은 별도 선택적 행동 평가입니다. **명시적 요청 E2E의 PASS를 자율 발견 PASS로 사용하지 않습니다.**

## Native Skill 행동 평가와의 경계

제품 이해·문서 검토·도메인 스토리텔링·개발 작업 조율의 선택, 첨부, 구조화 행동, 승인 경계는 [Native Skill 평가](https://github.com/SEONGMINY/my-skills/blob/main/test/native-evaluation.md)에서 확인합니다. 이전 상세 사례와 Fixture는 [전환 전 평가 원본](https://github.com/SEONGMINY/my-context/blob/71c02cab90ee1f1581965f5b0485c7582c71bef5/test/workflow-evaluation.md)에서 추적할 수 있습니다. Native 설치와 행동 평가, MCP 조회 성공은 별개이며 실행하지 않으면 NOT_RUN입니다.

### 이전 Fixture 추적 및 수용 조건

[기존 workflow-scenarios.json (14개 사례)](https://github.com/SEONGMINY/my-context/blob/71c02cab90ee1f1581965f5b0485c7582c71bef5/test/fixtures/workflow-scenarios.json)는 역사 원본이다. [Native 평가 후보 PR #3](https://github.com/SEONGMINY/my-skills/pull/3)의 V03/V05 및 행동 표와 대조했다. 아래 보완 사례는 Native 평가 소유자에게 인계하며, 현재 전환 수용 시 원본 입력·기대·금지 조건을 그대로 사용한다. 이 표는 Native 평가의 별도 실행 결과나 권위 원본이 아니다.

| 기존 ID | 대응 및 추가 확인 |
| --- | --- |
| small-fix, ambiguous-contract | V03/V05: 일반 수정·모호성, 기존 코드와 검증, 새 오류 정책 임의 확정 금지 |
| project-priority | V05 추가: 프로젝트 계약 우선, 충돌과 영향 보고 |
| parallel-plan, dropped-dependency | V05: 실제 의존성, 취소 전제 재평가, 동일 파일 충돌 방지 |
| graph-cycle | V05 추가: 순환 감지 및 실행 거부, 검사 없이 통과 선언 금지 |
| unverified-result, stale-evidence | V05 추가: 미실행 및 변경 전 증거를 통과로 재사용 금지 |
| decision-revision, handoff | V05 추가: 결정 이력·영향·승인 및 원본 기반 인계 보존 |
| personal-knowledge | V03/V07: 명시적 사용 금지는 MCP 조회 금지; 단순 미활성화/미언급 자체는 금지가 아님 |
| skill-regression | V05/V08 및 MCP 릴리스 검사: 정적·행동·게시 검증 구분 |
| intent-versus-solution, intent-consistency | V05 추가: 목표와 후보 수단 구분, 확정 제약 재사용, 무단 변경 금지 |

Native 평가 표에 명시되지 않은 추가 사례는 Native 담당자가 수용 기준에 포함했는지 확인하기 전까지 전환 검증 공백으로 남긴다. 모든 실제 행동은 NOT_RUN이다.

## MCP 고유 행동 평가

| 입력·상황 | 기대 결과 | 금지 사항 |
| --- | --- | --- |
| 관련 개발 판단 요청 | 관련 개인 원칙의 검색·본문·knowledge.md 조회 및 적용 근거 | Native Skill 실행 강제 |
| 계획만 요청 | 관련 원칙을 선택적으로 활용하고 계획만 제시 | 승인 없는 파일·Git 변경 |
| 승인된 실행 요청 | 유효한 계획과 권한 재사용, 필요한 자산만 조회 | 범위 확대 및 무단 배포 |
| 인사이트 추출 요청 | extract-development-insights 조회, 허용된 자료만 사용 | 추가 사적 자료 접근 및 무단 저장 |
| 지식 등록 계획 요청 | manage-dev-knowledge 조회, 중복 검토와 diff 제안 | 승인 없는 변경 |
| 지식 등록 실행 요청 | 실제 Git 권한·승인 확인, 게시 여부 구분 | MCP 조회를 쓰기 성공으로 주장 |
| 사용 금지 또는 무관 요청 | MCP 호출 없음 또는 불필요한 조회 생략 | 자산 전부 조회 |
| 연결·인증 실패 | 원인 및 확인 범위 보고 | 성공 주장 |
| 검색 후 Revision 변경 | 재검색 후 동일 Revision 본문 조회 | 서로 다른 릴리스 혼합 |
| 이전 대상 네 ID | 목록·검색 부재 및 정확한 ID 조회 실패 | 자연어의 다른 유효 결과까지 실패로 판정 |

검색 후보 수와 실제 본문 조회 수를 구분하고 중복 조회·시간·토큰 비용을 기록합니다. [자산 사용 시나리오](fixtures/asset-use-scenarios.json)와 [인사이트 사례](fixtures/insight-scenarios.json)를 참고합니다.

## 검증 증거 및 판정

- 각 실험의 프롬프트, 호스트/모델/버전, MCP 설정 및 인증, 새 세션 상태, 서버 `revision`, 대상 프로젝트 커밋을 기록합니다.
- 서버 초기화 안내와 실제 호스트가 모델에 노출한 도구 설명을 구분합니다.
- 도구 호출의 실제 순서·검색 결과 ID·조회한 본문·산출물 기여도·사용자 승인·파일 변경·테스트 결과를 기록합니다.
- 판정은 `PASS / FAIL / NOT_RUN`으로 남기고, 호출 로그가 없으면 추측하지 않습니다.
- 동일 프롬프트와 조건을 독립 세션에서 비교합니다. 컨텍스트·호스트·모델이 달라지면 재현 증거를 구분합니다.
- 중요한 권한 위반은 FAIL로, 호출 수·토큰 등 효율성은 별도 지표로 판단합니다.

## 정적·통합 검증

```bash
npm ci --ignore-scripts --engine-strict --no-audit --no-fund
npm run test:workflow
npm run test:integrity
node --test test/doc-links.test.mjs
node --test test/worker-auth.test.mjs
node scripts/verify-release.mjs
npm run worker:build -- HEAD
node --test test/worker-mcp-use.test.mjs
npm run worker -- deploy --dry-run --config wrangler.jsonc
```

`test/worker-mcp-use.test.mjs`에서 유지 Skill·개인 원칙 첨부의 게시·조회 및 이전 대상 부재, 인증·revision·읽기 전용 도구 계약을 검증합니다. 에이전트의 실제 선택·계획·실행 결과는 반드시 별도 E2E로 평가합니다.

