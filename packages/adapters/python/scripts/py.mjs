// Runs Python tasks for turbo. Exits 0 with a clear message when Python 3.9+ is not installed.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const task = process.argv[2] ?? 'test';
const candidates = process.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python'];

function findPython() {
  for (const c of candidates) {
    const r = spawnSync(c, ['-c', 'import sys; print(sys.version_info >= (3, 9))'], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim() === 'True') return c;
  }
  return undefined;
}

const py = findPython();
if (!py) {
  console.log(`[agentcity-python] Python >= 3.9 not found; skipping "${task}". / Python >= 3.9 no encontrado; se omite "${task}".`);
  process.exit(0);
}

const env = { ...process.env, PYTHONPATH: [path.join(root, 'src'), process.env.PYTHONPATH].filter(Boolean).join(path.delimiter), PYTHONDONTWRITEBYTECODE: '1' };
const run = (args) => spawnSync(py, args, { cwd: root, stdio: 'inherit', env }).status ?? 1;

let status = 0;
if (task === 'build' || task === 'typecheck') {
  // Byte-compile every module: catches syntax errors on the running interpreter without writing files.
  status = run(['-c', "import pathlib,sys\nfor p in pathlib.Path('src').rglob('*.py'):\n    compile(p.read_text(encoding='utf-8'), str(p), 'exec')\nprint('ok: compiled', sum(1 for _ in pathlib.Path('src').rglob('*.py')), 'modules')"]);
} else if (task === 'test') {
  const hasPytest = spawnSync(py, ['-c', 'import pytest'], { env }).status === 0;
  status = hasPytest ? run(['-m', 'pytest', '-q', 'tests', '-p', 'no:cacheprovider']) : run(['-m', 'unittest', 'discover', '-s', 'tests', '-v']);
}
process.exit(status);
