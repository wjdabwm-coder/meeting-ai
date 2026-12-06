// Supabase 연결 직접 확인 스크립트 (anon 키만 사용, 키 값은 출력하지 않음)
// 실행: npm run check:supabase  (.env.local의 NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY 사용)
//
// 확인 항목:
// 1) Auth 서비스 헬스
// 2) PostgREST OpenAPI에 핵심 테이블 9개가 보이는지
// 3) 로그인 세션 없이 조회하면 RLS로 데이터가 보이지 않는지 (유출 방지 확인)
import { readFileSync, existsSync } from 'node:fs';

function loadEnv() {
  const env = { ...process.env };
  if (existsSync('.env.local')) {
    for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^"|"$/g, '');
    }
  }
  return env;
}

const env = loadEnv();
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !anonKey) {
  console.error('NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY가 없습니다.');
  process.exit(1);
}

const headers = { apikey: anonKey, Authorization: `Bearer ${anonKey}` };
let failed = false;

async function check(name, fn) {
  try {
    const result = await fn();
    console.log(`[OK] ${name}: ${result}`);
  } catch (e) {
    failed = true;
    console.log(`[FAIL] ${name}: ${e.message}`);
  }
}

await check('Auth 헬스', async () => {
  const r = await fetch(`${url}/auth/v1/health`, { headers });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return `HTTP ${r.status}`;
});

const EXPECTED_TABLES = [
  'profiles', 'organizations', 'memberships', 'meetings', 'meeting_originals',
  'meeting_versions', 'decisions', 'tasks', 'task_history',
];

await check('테이블 9개 존재 (PostgREST OpenAPI)', async () => {
  const r = await fetch(`${url}/rest/v1/`, { headers });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const spec = await r.json();
  const paths = Object.keys(spec.paths ?? {});
  const missing = EXPECTED_TABLES.filter((t) => !paths.includes(`/${t}`));
  if (missing.length) throw new Error(`누락: ${missing.join(', ')}`);
  return `9/9 확인`;
});

await check('비로그인 조회 시 RLS 차단 (organizations)', async () => {
  const r = await fetch(`${url}/rest/v1/organizations?select=id&limit=5`, { headers });
  if (r.status === 401 || r.status === 403) return `HTTP ${r.status} (접근 거부)`;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const rows = await r.json();
  if (Array.isArray(rows) && rows.length === 0) return '빈 결과 [] (RLS 필터링)';
  throw new Error(`비로그인 상태에서 ${rows.length}건이 보임 — RLS 확인 필요`);
});

await check('비로그인 조회 시 RLS 차단 (meetings)', async () => {
  const r = await fetch(`${url}/rest/v1/meetings?select=id&limit=5`, { headers });
  if (r.status === 401 || r.status === 403) return `HTTP ${r.status} (접근 거부)`;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const rows = await r.json();
  if (Array.isArray(rows) && rows.length === 0) return '빈 결과 [] (RLS 필터링)';
  throw new Error(`비로그인 상태에서 ${rows.length}건이 보임 — RLS 확인 필요`);
});

console.log(failed ? '\n일부 확인 실패 — 위 항목을 점검하세요.' : '\n전부 통과.');
process.exit(failed ? 1 : 0);
