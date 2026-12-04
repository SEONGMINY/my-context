import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');
const removed = ['product-understanding', 'documentation-review', 'domain-storytelling', 'development-workflow'];
const retained = ['extract-development-insights', 'manage-dev-knowledge'];

test('게시 목록과 Skill 원본에서 이전 대상만 제외한다', () => {
  const slugs = JSON.parse(read('publish-skills.json'));
  assert.deepEqual([...slugs].sort(), [...retained].sort());
  assert.deepEqual(readdirSync(join(root, 'skills')).sort(), [...retained].sort());
  for (const slug of removed) assert.ok(!existsSync(join(root, 'skills', slug)), slug);
  for (const slug of retained) assert.match(read('skills/' + slug + '/SKILL.md'), new RegExp('name: ' + slug));
});

test('관리와 추출 Skill의 읽기 전용 및 승인 경계를 유지한다', () => {
  const manager = read('skills/manage-dev-knowledge/SKILL.md');
  assert.match(manager, /읽기 전용 MCP/);
  assert.match(manager, /명시적 승인/);
  assert.match(manager, /Git.*권한/);
  const insight = read('skills/extract-development-insights/SKILL.md');
  assert.match(insight, /읽기 전용/);
  assert.match(insight, /추가 개인 대화/);
  assert.match(insight, /분석과 저장은 별개/);
  assert.match(insight, /manage-dev-knowledge/);
});

test('개인 원칙 검색 진입점과 본문 및 검증 명령을 유지한다', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.scripts['test:workflow']);
  assert.ok(pkg.scripts['test:integrity']);
  const slugs = ['clear-explanation-visualization', 'code-clarity', 'context-aware-reasoning', 'evidence-driven-improvement', 'execution-strategy', 'implementation-strategy', 'preventive-engineering', 'responsibility-driven-design', 'risk-management', 'roadmap-planning', 'testing-principles'];
  for (const slug of slugs) for (const file of ['SKILL.md', 'knowledge.md']) assert.ok(existsSync(join(root, 'content/personal/lookup-' + slug, file)), slug + '/' + file);
  const policy = read('policies/asset-usage.md');
  assert.match(policy, /계획만 요청했다면 실행하지 않는다/);
  assert.match(policy, /조회와 변경 분리/);
  assert.match(policy, /사용 금지/);
});
