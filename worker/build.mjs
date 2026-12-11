// 사용: node worker/build.mjs   →  worker/dist/worker.js (Cloudflare 대시보드에 붙여 넣을 한 파일)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../server/core.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const dataDir = path.join(root, 'data', 'question-pairs');
const files = fs.readdirSync(dataDir).filter(f => f.endsWith('.md')).map(f => fs.readFileSync(path.join(dataDir, f), 'utf8'));
const examples = core.parseExamples(files);
const curDir = path.join(root, 'data', 'curriculum');
const curFiles = fs.existsSync(curDir) ? fs.readdirSync(curDir).filter(f => f.endsWith('.md')).map(f => fs.readFileSync(path.join(curDir, f), 'utf8')) : [];
const curriculum = core.parseCurriculum(curFiles);
const coreSrc = fs.readFileSync(path.join(root, 'server', 'core.mjs'), 'utf8').replace(/^export /gm, '');
const handler = fs.readFileSync(path.join(here, 'handler.js'), 'utf8');
const out = `// 자동 생성 파일: node worker/build.mjs (data/question-pairs 질문쌍 ${examples.length}개 포함)\n// 질문쌍을 고치면 다시 빌드해서 Cloudflare에 새로 붙여 넣는다.\n${coreSrc}\nconst EXAMPLES = ${JSON.stringify(examples)};\nconst CURRICULUM = ${JSON.stringify(curriculum)};\n${handler}`;
fs.mkdirSync(path.join(here, 'dist'), { recursive: true });
fs.writeFileSync(path.join(here, 'dist', 'worker.js'), out);
console.log(`worker/dist/worker.js 생성 완료 (질문쌍 ${examples.length}개, 성취기준 ${curriculum.length}개, ${Math.round(out.length / 1024)}KB)`);
