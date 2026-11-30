import test from 'node:test';
import assert from 'node:assert/strict';
import { posix } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import worker from '../worker/index.mjs';
import release from '../.generated/worker/release.json' with { type: 'json' };

const resource = 'https://fixture.workers.dev/mcp';
const token = 'fixture-read-only-mcp-token';
const env = { MY_CONTEXT_MCP_TOKEN: token };
const skillId = 'workflows/extract-development-insights';
const attachmentId = 'personal/lookup-implementation-strategy';
const removedSlugs = ['product-understanding', 'documentation-review', 'domain-storytelling', 'development-workflow'];

// Node and Workers expose constant-time comparison through different crypto APIs.
if (!crypto.subtle.timingSafeEqual) {
  crypto.subtle.timingSafeEqual = timingSafeEqual;
}

const root = fileURLToPath(new URL('..', import.meta.url));

// The release is built from a committed revision, not necessarily the working tree.
// Compare against the original Git blobs, independently of the generated bundle.
function personalSource(id, file) {
  assert.match(release.sha, /^[0-9a-f]{40}$/);
  assert.match(id, /^personal\/lookup-[a-z0-9-]+$/);
  assert.ok(['SKILL.md', 'knowledge.md'].includes(file));
  return execFileSync('git', ['show', release.sha + ':content/' + id + '/' + file], {
    cwd: root, encoding: 'utf8',
  });
}

let requestId = 0;
async function call(method, params, authorization = `Bearer ${token}`) {
  const response = await worker.fetch(new Request(resource, {
    method: 'POST',
    headers: {
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      ...(authorization ? { Authorization: authorization } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++requestId, method, params }),
  }), env);
  return response;
}

async function callTool(name, args) {
  const response = await call('tools/call', { name, arguments: args });
  assert.equal(response.status, 200, `${name}: HTTP ${response.status}`);
  const json = await response.json();
  assert.equal(json.error, undefined, JSON.stringify(json.error));
  return json.result;
}

function parsed(result) {
  return JSON.parse(result.content[0].text);
}

test('MCP에서 유지 대상 Skill 및 개인 원칙의 본문과 첨부를 조회한다', async () => {
  assert.match(release.sha, /^[0-9a-f]{40}$/);
  for (const id of [skillId, attachmentId]) {
    const found = parsed(await callTool('chub_search', { query: id, limit: 1 }));
    assert.equal(found.revision, release.sha);
    assert.equal(found.results[0]?.id, id);
    const main = await callTool('chub_get', { id, revision: found.revision });
    assert.equal(main.isError, undefined);
    assert.doesNotMatch(main.content[0].text, /# FILE:/);
    if (id === skillId) assert.match(main.content[0].text, /# 개발 경험에서 판단 원칙 추출/);
    else {
      assert.match(main.content[0].text, /name: lookup-implementation-strategy/);
      const attachment = await callTool('chub_get', { id, file: 'knowledge.md', revision: found.revision });
      assert.equal(attachment.isError, undefined);
      assert.equal(main.content[0].text, personalSource(id, 'SKILL.md'), id + '/SKILL.md');
      assert.equal(attachment.content[0].text, personalSource(id, 'knowledge.md'), id + '/knowledge.md');
      assert.notEqual(main.content[0].text, attachment.content[0].text);
      assert.deepEqual(found.results[0].files.sort(), ['SKILL.md', 'knowledge.md'].sort());
    }
  }
  assert.equal(parsed(await callTool('chub_list', {})).revision, release.sha);
});

test('전체 조회를 명시하면 > 첨부를 포함하되 기본 조회 안내와 호환성을 유지한다', async () => {
  // given: 본문과 참조 첨부를 가진 게시 Skill
  const listed = await call('tools/list', {});
  assert.equal(listed.status, 200);
  const tools = (await listed.json()).result.tools;
  const get = tools.find(({ name }) => name === 'chub_get');
  assert.ok(get, 'MCP 조회 도구가 있어야 한다');
  assert.match(get.description, /Default: only SKILL.md or DOC.md/);
  assert.match(get.inputSchema.properties.full.description, /Defaults to false/);

  // when: 기존 전체 조회를 명시적으로 선택
  const all = await callTool('chub_get', { id: attachmentId, revision: release.sha, full: true });

  // then: 기존 응답 형식과 첨부 조회 동작이 보존된다
  assert.equal(all.isError, undefined);
  assert.match(all.content[0].text, /# FILE: SKILL.md/);
  assert.match(all.content[0].text, /# FILE: knowledge\.md/);
  for (const file of ['SKILL.md', 'knowledge.md']) {
    assert.ok(all.content[0].text.includes('# FILE: ' + file + '\n\n' + personalSource(attachmentId, file)), attachmentId + '/' + file);
  }
});

test('읽기 전용 MCP에서 잘못된 항목·경로는 오류를 반환한다', async () => {
  // given: 읽기 전용 MCP
  // when: 등록된 도구 목록과 잘못된 조회를 요청
  const response = await call('tools/list', {});
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.deepEqual(result.result.tools.map(({ name }) => name).sort(), ['chub_get', 'chub_list', 'chub_search']);
  const missing = await callTool('chub_get', { id: 'workflows/unpublished-workflow' });
  const parent = await callTool('chub_get', { id: attachmentId, file: '../SKILL.md' });

  // then: 읽기 전용 도구만 제공하며 없는 자산과 잘못된 경로는 실패
  assert.equal(missing.isError, true);
  assert.equal(parent.isError, true);
  const absent = await callTool('chub_get', { id: attachmentId, file: 'missing.md' });
  assert.equal(absent.isError, true);
  assert.equal(parsed(absent).error, 'File not found: missing.md');
});

test('인사이트 Skill과 독립 원칙을 게시하면 > 별도 Skill 호출 없이 MCP로 조회된다', async () => {
  const insightId = 'workflows/extract-development-insights';
  const insight = await callTool('chub_get', { id: insightId });
  assert.equal(insight.isError, undefined);
  assert.match(insight.content[0].text, /# 개발 경험에서 판단 원칙 추출/);
  const slugs = [
    'implementation-strategy', 'execution-strategy',
    'roadmap-planning', 'context-aware-reasoning',
    'risk-management', 'preventive-engineering',
    'clear-explanation-visualization', 'code-clarity', 'evidence-driven-improvement',
    'responsibility-driven-design', 'testing-principles',
  ];
  for (const slug of slugs) {
    const id = 'personal/lookup-' + slug;
    const found = parsed(await callTool('chub_search', { query: id, limit: 1 }));
    assert.equal(found.revision, release.sha, id);
    assert.equal(found.results[0]?.id, id);
    assert.equal(found.results[0].role, 'knowledge', id);
    assert.deepEqual([...found.results[0].files].sort(), ['SKILL.md', 'knowledge.md'].sort(), id);
    const entry = await callTool('chub_get', { id, revision: found.revision });
    const knowledge = await callTool('chub_get', { id, file: 'knowledge.md', revision: found.revision });
    assert.equal(entry.isError, undefined, id);
    assert.equal(knowledge.isError, undefined, id);
    assert.match(entry.content[0].text, new RegExp('^name: lookup-' + slug + '
  }
  const exploratoryQueries = [
    ['implementation-strategy', 'implementation interface architecture'],
    ['execution-strategy', 'parallelism subagents dependencies'],
    ['roadmap-planning', 'roadmap phased long term'],
    ['context-aware-reasoning', 'requirements decision context'],
    ['risk-management', 'risk management residual risk'],
    ['preventive-engineering', 'preventive engineering quality gates'],
  ];
  for (const [slug, query] of exploratoryQueries) {
    const id = 'personal/lookup-' + slug;
    const results = parsed(await callTool('chub_search', { query }));
    assert.ok(results.results.some((item) => item.id === id), 'Natural language search: ' + query);
  }
  const koreanQueries = [
    ['implementation-strategy', '기존 인터페이스를 재사용하는 게 좋을까?'],
    ['execution-strategy', '이 작업을 병렬로 진행하는 게 좋을까?'],
    ['roadmap-planning', '단기 목표와 장기 로드맵은 어떻게 계획하지?'],
    ['context-aware-reasoning', '사용자 요구사항과 의도를 먼저 어떻게 파악할까?'],
    ['risk-management', '위험 관리와 잔여 위험 대응 방안'],
    ['preventive-engineering', '구조적 예방과 재발 방지 통제'],
  ];
  for (const [slug, query] of koreanQueries) {
    const id = 'personal/lookup-' + slug;
    const results = parsed(await callTool('chub_search', { query }));
    assert.ok(results.results.slice(0, 3).some((item) => item.id === id), 'Korean top-3 search: ' + query);
  }
  const unrelated = parsed(await callTool('chub_search', { query: '고양이 모래 추천해줘' }));
  assert.equal(unrelated.total, 0, 'Unrelated Korean queries should not return every asset');
  const removed = await callTool('chub_get', { id: 'personal/lookup-development-principles' });
  assert.equal(removed.isError, true);
});

test('관리 Skill은 MCP로 조회할 수 있고 원본 변경 도구는 노출하지 않는다', async () => {
  const managerId = 'workflows/manage-dev-knowledge';
  const discovered = parsed(await callTool('chub_search', { query: managerId, limit: 3 }));
  assert.ok(discovered.results.some(({ id }) => id === managerId));
  const manager = await callTool('chub_get', { id: managerId, revision: discovered.revision });
  assert.equal(manager.isError, undefined);
  assert.match(manager.content[0].text, /# 개인 개발 지식 관리/);
  assert.match(manager.content[0].text, /읽기 전용 MCP/);
  assert.match(manager.content[0].text, /명시적 승인/);
  const listed = await call('tools/list', {});
  assert.deepEqual((await listed.json()).result.tools.map(({ name }) => name).sort(), ['chub_get', 'chub_list', 'chub_search']);
});


test('이전 대상 네 Skill은 릴리스, 목록, 검색, 정확한 ID 조회에서 제외된다', async () => {
  const expected = ['workflows/extract-development-insights', 'workflows/manage-dev-knowledge'];
  const listing = parsed(await callTool('chub_list', { limit: 500 }));
  assert.equal(listing.revision, release.sha);
  assert.equal(listing.showing, listing.total);
  assert.deepEqual(listing.entries.map(e => e.id).sort(), release.entries.map(e => e.id).sort());
  assert.deepEqual(release.entries.filter(e => e.id.startsWith('workflows/')).map(e => e.id).sort(), expected.sort());
  for (const slug of removedSlugs) {
    const id = 'workflows/' + slug;
    assert.ok(!release.entries.some(e => e.id === id), id);
    assert.ok(!listing.entries.some(e => e.id === id), id);
    for (const query of [id, slug, slug.replaceAll('-', ' '), slug + ' 요구사항 검토']) {
      const found = parsed(await callTool('chub_search', { query, limit: 100 }));
      assert.equal(found.revision, release.sha);
      assert.ok(!found.results.some(e => e.id === id), query);
    }
    const missing = await callTool('chub_get', { id, revision: listing.revision });
    assert.equal(missing.isError, true);
    assert.equal(parsed(missing).error, 'Entry not found: ' + id);
  }
});

test('MCP 인증 없이 지침을 요청하면 > Skill 본문이 노출되지 않는다', async () => {
  // given: 인증된 클라이언트만 접근할 수 있는 MCP
  // when: 인증 정보 없이 조회 요청
  const response = await call('tools/call', {
    name: 'chub_get',
    arguments: { id: skillId },
  }, null);

  // then: 인증 거부
  assert.equal(response.status, 401);
});

// Relative Markdown file links in a published asset must be readable under the
// same asset ID. External URLs are source references, not MCP attachments.
function missingPublishedLinks(files) {
  const names = new Set(files.map(([name]) => name));
  const missing = [];
  for (const [name, body] of files) {
    if (!name.endsWith('.md')) continue;
    let fence = null;
    for (const line of body.split('\n')) {
      const marker = line.match(/^\s*(`{3,}|~{3,})/);
      if (marker) {
        if (!fence) fence = marker[1];
        else if (marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
        continue;
      }
      if (fence) continue;
      for (const match of line.matchAll(/\[[^\]\n]*\]\(([^)\n]+)\)/g)) {
        const destination = match[1].trim().split(/\s+"/)[0];
        if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(destination)) continue;
        const raw = destination.split('#')[0];
        let target;
        try { target = posix.normalize(posix.join(posix.dirname(name), decodeURIComponent(raw))); }
        catch { missing.push(name + ': ' + destination); continue; }
        if (raw.startsWith('/') || target.startsWith('../') || !names.has(target)) {
          missing.push(name + ': ' + destination);
        }
      }
    }
  }
  return missing;
}

test('게시된 자산의 상대 파일 링크는 동일한 MCP 자산 내부에서 조회할 수 있다', () => {
  for (const entry of release.entries) {
    const fileSets = entry.type === 'skill' ? [entry.files]
      : entry.languages.flatMap(({ versions }) => versions.map(({ files }) => files));
    for (const files of fileSets) {
      assert.deepEqual(missingPublishedLinks(files), [], entry.id);
    }
  }
});

test('게시 참조 검사는 누락·자산 외부 경로를 탐지하고 외부 출처와 코드 예시를 허용한다', () => {
  const files = [
    ['SKILL.md', '[첨부](references/guide.md)\n[누락](missing.md)\n[외부 자산](../policy.md)\n[출처](https://example.org/policy.md)\n~~~md\n[예시](example.md)\n~~~'],
    ['references/guide.md', '[본문](../SKILL.md#intro)'],
  ];
  assert.deepEqual(missingPublishedLinks(files), [
    'SKILL.md: missing.md', 'SKILL.md: ../policy.md',
  ]);
});


test('discovery distinguishes judgment from procedure and guards release consistency', async () => {
  const found = parsed(await callTool('chub_search', { query: 'parallelism subagents dependencies', limit: 5 }));
  assert.ok(found.results.length <= 5);
  const principle = found.results.find(({ id }) => id === 'personal/lookup-execution-strategy');
  assert.equal(principle?.role, 'knowledge');
  const workflow = parsed(await callTool('chub_search', { query: skillId, limit: 1 })).results[0];
  assert.equal(workflow.id, skillId);
  assert.equal(workflow.role, 'procedure');
  const current = await callTool('chub_get', { id: principle.id, file: 'knowledge.md', revision: found.revision });
  assert.equal(current.isError, undefined);
  const stale = await callTool('chub_get', { id: principle.id, revision: '0'.repeat(40) });
  assert.equal(stale.isError, true);
  assert.equal(parsed(stale).available, release.sha);
});

test('mixed discovery surfaces Korean and English matches and keeps exact IDs first', async () => {
  const searchIds = async (query, limit) =>
    parsed(await callTool('chub_search', { query, limit })).results.map(({ id }) => id);
  const implementationId = 'personal/lookup-implementation-strategy';
  assert.deepEqual(await searchIds('기존 인터페이스 재사용', 1), [implementationId]);
  assert.deepEqual(await searchIds(skillId, 1), [skillId]);
  const mixed = await searchIds('retrospective 기존 인터페이스 재사용', 10);
  assert.deepEqual(mixed.slice(0, 2), [implementationId, skillId]);
});

test('mixed discovery prioritizes a full asset name over generic matches', async () => {
  const cases = [
    ['Extract Development Insights 요구사항 검토', skillId],
    ['Execution Strategy를 병렬 실행 판단에 활용', 'personal/lookup-execution-strategy'],
    [skillId + ' 요구사항 검토', skillId],
  ];
  for (const [query, expected] of cases) {
    const { results } = parsed(await callTool('chub_search', { query, limit: 1 }));
    assert.equal(results[0]?.id, expected, query);
  }
  const accidental = parsed(await callTool('chub_search', {
    query: 'xExtract Development Insights 기존 인터페이스 재사용', limit: 1,
  }));
  assert.equal(accidental.results[0]?.id, attachmentId);
});

test('Korean discovery accepts canonically equivalent Unicode queries', async () => {
  const query = '기존 인터페이스 재사용';
  const composed = parsed(await callTool('chub_search', { query, limit: 3 }));
  const decomposed = parsed(await callTool('chub_search', { query: query.normalize('NFD'), limit: 3 }));
  assert.ok(composed.results.length > 0);
  assert.deepEqual(decomposed, composed);
});

test('discovery protocol exposes default autonomous read-only workflows and permission boundaries', async () => {
  const init = await call('initialize', {
    protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'fixture', version: '1' },
  });
  assert.equal(init.status, 200);
  const initialized = (await init.json()).result;
  assert.equal(initialized.serverInfo.version, release.sha);
  assert.match(initialized.instructions, /No separate opt-in toggle/);
  assert.match(initialized.instructions, /does not guarantee tool selection/);
  const listed = await call('tools/list', {});
  const tools = (await listed.json()).result.tools;
  assert.equal(tools.length, 3);
  assert.ok(tools.every(({ annotations }) => annotations?.readOnlyHint === true));
  for (const { description } of tools) {
    assert.match(description, /No separate opt-in toggle/);
    assert.match(description, /If the user excludes my-context for this task/);
    assert.match(description, /never authorizes additional private-data access or knowledge changes/);
  }
  const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool.description]));
  // Verify tool responsibilities without pinning full prose to specific examples.
  assert.match(byName.chub_search, /\b(?:search|find|discover)\b/i);
  assert.match(byName.chub_search, /\b(?:development|engineering)\b/i);
  assert.match(byName.chub_search, /\b(?:task|relevant)\b/i);
  assert.match(byName.chub_get, /\b(?:read|retrieve)\b/i);
  assert.match(byName.chub_get, /\bSKILL\.md\b/);
  assert.match(byName.chub_list, /\b(?:list|inventory)\b/i);
  // The server must remain read-only; agent autonomous selection requires separate E2E.
  assert.ok(Object.keys(byName).every((name) => ['chub_search', 'chub_get', 'chub_list'].includes(name)));
  const insight = parsed(await callTool('chub_search', {
    query: 'workflows/extract-development-insights', limit: 1,
  })).results[0];
  assert.equal(insight.id, 'workflows/extract-development-insights');
  assert.match(insight.description, /without a separate explicit Skill invocation/);
  assert.match(insight.description, /do not access additional private history or change stored knowledge without permission/);
});
, 'm'), id);
    assert.equal(entry.content[0].text, personalSource(id, 'SKILL.md'), id + '/SKILL.md');
    assert.equal(knowledge.content[0].text, personalSource(id, 'knowledge.md'), id + '/knowledge.md');
    assert.notEqual(entry.content[0].text, knowledge.content[0].text, id);
  }
  const exploratoryQueries = [
    ['implementation-strategy', 'implementation interface architecture'],
    ['execution-strategy', 'parallelism subagents dependencies'],
    ['roadmap-planning', 'roadmap phased long term'],
    ['context-aware-reasoning', 'requirements decision context'],
    ['risk-management', 'risk management residual risk'],
    ['preventive-engineering', 'preventive engineering quality gates'],
  ];
  for (const [slug, query] of exploratoryQueries) {
    const id = 'personal/lookup-' + slug;
    const results = parsed(await callTool('chub_search', { query }));
    assert.ok(results.results.some((item) => item.id === id), 'Natural language search: ' + query);
  }
  const koreanQueries = [
    ['implementation-strategy', '기존 인터페이스를 재사용하는 게 좋을까?'],
    ['execution-strategy', '이 작업을 병렬로 진행하는 게 좋을까?'],
    ['roadmap-planning', '단기 목표와 장기 로드맵은 어떻게 계획하지?'],
    ['context-aware-reasoning', '사용자 요구사항과 의도를 먼저 어떻게 파악할까?'],
    ['risk-management', '위험 관리와 잔여 위험 대응 방안'],
    ['preventive-engineering', '구조적 예방과 재발 방지 통제'],
  ];
  for (const [slug, query] of koreanQueries) {
    const id = 'personal/lookup-' + slug;
    const results = parsed(await callTool('chub_search', { query }));
    assert.ok(results.results.slice(0, 3).some((item) => item.id === id), 'Korean top-3 search: ' + query);
  }
  const unrelated = parsed(await callTool('chub_search', { query: '고양이 모래 추천해줘' }));
  assert.equal(unrelated.total, 0, 'Unrelated Korean queries should not return every asset');
  const removed = await callTool('chub_get', { id: 'personal/lookup-development-principles' });
  assert.equal(removed.isError, true);
});

test('관리 Skill은 MCP로 조회할 수 있고 원본 변경 도구는 노출하지 않는다', async () => {
  const managerId = 'workflows/manage-dev-knowledge';
  const discovered = parsed(await callTool('chub_search', { query: managerId, limit: 3 }));
  assert.ok(discovered.results.some(({ id }) => id === managerId));
  const manager = await callTool('chub_get', { id: managerId, revision: discovered.revision });
  assert.equal(manager.isError, undefined);
  assert.match(manager.content[0].text, /# 개인 개발 지식 관리/);
  assert.match(manager.content[0].text, /읽기 전용 MCP/);
  assert.match(manager.content[0].text, /명시적 승인/);
  const listed = await call('tools/list', {});
  assert.deepEqual((await listed.json()).result.tools.map(({ name }) => name).sort(), ['chub_get', 'chub_list', 'chub_search']);
});


test('이전 대상 네 Skill은 릴리스, 목록, 검색, 정확한 ID 조회에서 제외된다', async () => {
  const expected = ['workflows/extract-development-insights', 'workflows/manage-dev-knowledge'];
  const listing = parsed(await callTool('chub_list', { limit: 500 }));
  assert.equal(listing.revision, release.sha);
  assert.equal(listing.showing, listing.total);
  assert.deepEqual(listing.entries.map(e => e.id).sort(), release.entries.map(e => e.id).sort());
  assert.deepEqual(release.entries.filter(e => e.id.startsWith('workflows/')).map(e => e.id).sort(), expected.sort());
  for (const slug of removedSlugs) {
    const id = 'workflows/' + slug;
    assert.ok(!release.entries.some(e => e.id === id), id);
    assert.ok(!listing.entries.some(e => e.id === id), id);
    for (const query of [id, slug, slug.replaceAll('-', ' '), slug + ' 요구사항 검토']) {
      const found = parsed(await callTool('chub_search', { query, limit: 100 }));
      assert.equal(found.revision, release.sha);
      assert.ok(!found.results.some(e => e.id === id), query);
    }
    const missing = await callTool('chub_get', { id, revision: listing.revision });
    assert.equal(missing.isError, true);
    assert.equal(parsed(missing).error, 'Entry not found: ' + id);
  }
});

test('MCP 인증 없이 지침을 요청하면 > Skill 본문이 노출되지 않는다', async () => {
  // given: 인증된 클라이언트만 접근할 수 있는 MCP
  // when: 인증 정보 없이 조회 요청
  const response = await call('tools/call', {
    name: 'chub_get',
    arguments: { id: skillId },
  }, null);

  // then: 인증 거부
  assert.equal(response.status, 401);
});

// Relative Markdown file links in a published asset must be readable under the
// same asset ID. External URLs are source references, not MCP attachments.
function missingPublishedLinks(files) {
  const names = new Set(files.map(([name]) => name));
  const missing = [];
  for (const [name, body] of files) {
    if (!name.endsWith('.md')) continue;
    let fence = null;
    for (const line of body.split('\n')) {
      const marker = line.match(/^\s*(`{3,}|~{3,})/);
      if (marker) {
        if (!fence) fence = marker[1];
        else if (marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
        continue;
      }
      if (fence) continue;
      for (const match of line.matchAll(/\[[^\]\n]*\]\(([^)\n]+)\)/g)) {
        const destination = match[1].trim().split(/\s+"/)[0];
        if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(destination)) continue;
        const raw = destination.split('#')[0];
        let target;
        try { target = posix.normalize(posix.join(posix.dirname(name), decodeURIComponent(raw))); }
        catch { missing.push(name + ': ' + destination); continue; }
        if (raw.startsWith('/') || target.startsWith('../') || !names.has(target)) {
          missing.push(name + ': ' + destination);
        }
      }
    }
  }
  return missing;
}

test('게시된 자산의 상대 파일 링크는 동일한 MCP 자산 내부에서 조회할 수 있다', () => {
  for (const entry of release.entries) {
    const fileSets = entry.type === 'skill' ? [entry.files]
      : entry.languages.flatMap(({ versions }) => versions.map(({ files }) => files));
    for (const files of fileSets) {
      assert.deepEqual(missingPublishedLinks(files), [], entry.id);
    }
  }
});

test('게시 참조 검사는 누락·자산 외부 경로를 탐지하고 외부 출처와 코드 예시를 허용한다', () => {
  const files = [
    ['SKILL.md', '[첨부](references/guide.md)\n[누락](missing.md)\n[외부 자산](../policy.md)\n[출처](https://example.org/policy.md)\n~~~md\n[예시](example.md)\n~~~'],
    ['references/guide.md', '[본문](../SKILL.md#intro)'],
  ];
  assert.deepEqual(missingPublishedLinks(files), [
    'SKILL.md: missing.md', 'SKILL.md: ../policy.md',
  ]);
});


test('discovery distinguishes judgment from procedure and guards release consistency', async () => {
  const found = parsed(await callTool('chub_search', { query: 'parallelism subagents dependencies', limit: 5 }));
  assert.ok(found.results.length <= 5);
  const principle = found.results.find(({ id }) => id === 'personal/lookup-execution-strategy');
  assert.equal(principle?.role, 'knowledge');
  const workflow = parsed(await callTool('chub_search', { query: skillId, limit: 1 })).results[0];
  assert.equal(workflow.id, skillId);
  assert.equal(workflow.role, 'procedure');
  const current = await callTool('chub_get', { id: principle.id, file: 'knowledge.md', revision: found.revision });
  assert.equal(current.isError, undefined);
  const stale = await callTool('chub_get', { id: principle.id, revision: '0'.repeat(40) });
  assert.equal(stale.isError, true);
  assert.equal(parsed(stale).available, release.sha);
});

test('mixed discovery surfaces Korean and English matches and keeps exact IDs first', async () => {
  const searchIds = async (query, limit) =>
    parsed(await callTool('chub_search', { query, limit })).results.map(({ id }) => id);
  const implementationId = 'personal/lookup-implementation-strategy';
  assert.deepEqual(await searchIds('기존 인터페이스 재사용', 1), [implementationId]);
  assert.deepEqual(await searchIds(skillId, 1), [skillId]);
  const mixed = await searchIds('retrospective 기존 인터페이스 재사용', 10);
  assert.deepEqual(mixed.slice(0, 2), [implementationId, skillId]);
});

test('mixed discovery prioritizes a full asset name over generic matches', async () => {
  const cases = [
    ['Extract Development Insights 요구사항 검토', skillId],
    ['Execution Strategy를 병렬 실행 판단에 활용', 'personal/lookup-execution-strategy'],
    [skillId + ' 요구사항 검토', skillId],
  ];
  for (const [query, expected] of cases) {
    const { results } = parsed(await callTool('chub_search', { query, limit: 1 }));
    assert.equal(results[0]?.id, expected, query);
  }
  const accidental = parsed(await callTool('chub_search', {
    query: 'xExtract Development Insights 기존 인터페이스 재사용', limit: 1,
  }));
  assert.equal(accidental.results[0]?.id, attachmentId);
});

test('Korean discovery accepts canonically equivalent Unicode queries', async () => {
  const query = '기존 인터페이스 재사용';
  const composed = parsed(await callTool('chub_search', { query, limit: 3 }));
  const decomposed = parsed(await callTool('chub_search', { query: query.normalize('NFD'), limit: 3 }));
  assert.ok(composed.results.length > 0);
  assert.deepEqual(decomposed, composed);
});

test('discovery protocol exposes default autonomous read-only workflows and permission boundaries', async () => {
  const init = await call('initialize', {
    protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'fixture', version: '1' },
  });
  assert.equal(init.status, 200);
  const initialized = (await init.json()).result;
  assert.equal(initialized.serverInfo.version, release.sha);
  assert.match(initialized.instructions, /No separate opt-in toggle/);
  assert.match(initialized.instructions, /does not guarantee tool selection/);
  const listed = await call('tools/list', {});
  const tools = (await listed.json()).result.tools;
  assert.equal(tools.length, 3);
  assert.ok(tools.every(({ annotations }) => annotations?.readOnlyHint === true));
  for (const { description } of tools) {
    assert.match(description, /No separate opt-in toggle/);
    assert.match(description, /If the user excludes my-context for this task/);
    assert.match(description, /never authorizes additional private-data access or knowledge changes/);
  }
  const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool.description]));
  // Verify tool responsibilities without pinning full prose to specific examples.
  assert.match(byName.chub_search, /\b(?:search|find|discover)\b/i);
  assert.match(byName.chub_search, /\b(?:development|engineering)\b/i);
  assert.match(byName.chub_search, /\b(?:task|relevant)\b/i);
  assert.match(byName.chub_get, /\b(?:read|retrieve)\b/i);
  assert.match(byName.chub_get, /\bSKILL\.md\b/);
  assert.match(byName.chub_list, /\b(?:list|inventory)\b/i);
  // The server must remain read-only; agent autonomous selection requires separate E2E.
  assert.ok(Object.keys(byName).every((name) => ['chub_search', 'chub_get', 'chub_list'].includes(name)));
  const insight = parsed(await callTool('chub_search', {
    query: 'workflows/extract-development-insights', limit: 1,
  })).results[0];
  assert.equal(insight.id, 'workflows/extract-development-insights');
  assert.match(insight.description, /without a separate explicit Skill invocation/);
  assert.match(insight.description, /do not access additional private history or change stored knowledge without permission/);
});
