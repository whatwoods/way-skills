#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE_NAME = 'redskillhub-upload';
const COMMAND_NAME = 'redapp';
const REGISTRY = 'https://registry.npmjs.org/';
const REQUIRED_MAJOR = 1;
const REQUIRED_MINOR = 0;
const BETA_RELEASE_TAG = 'beta';
const PROD_RELEASE_TAG = 'latest';
const BETA_FIRST_POLICY = 'beta-first';
const DEFAULT_COMMAND_TIMEOUT_MS = 30_000;
const INSTALL_TIMEOUT_MS = 120_000;
const REQUIRED_HELP_TOKENS = [
  'config',
  'list',
  'status',
  'history',
  'upload',
  'preview',
  'submit',
  'edit',
  '--env',
  '--agent',
  '--dry-run',
  '--confirm'
];

function parseVersion(version) {
  const match = String(version).match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);
  if (!match) return null;
  return {
    raw: version,
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] || ''
  };
}

export function shouldUseSystemShell(platform = process.platform) {
  return platform === 'win32';
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    stdio: options.capture ? 'pipe' : 'inherit',
    timeout: options.timeoutMs || DEFAULT_COMMAND_TIMEOUT_MS,
    killSignal: 'SIGTERM',
    // pnpm / npm 与 CLI 在 Windows 上是 .cmd shim，需要通过系统 shell 启动。
    shell: shouldUseSystemShell(options.platform)
  });
  if (result.error) {
    if (result.error.code === 'ETIMEDOUT') {
      throw new Error(`${command} 执行超时（${options.timeoutMs || DEFAULT_COMMAND_TIMEOUT_MS}ms），进程已终止`);
    }
    if (result.error.code === 'ENOENT' && options.missingMessage) {
      throw new Error(options.missingMessage);
    }
    throw result.error;
  }
  if (!options.allowFailure && result.status !== 0) {
    const detail = options.capture ? String(result.stderr || result.stdout || '').trim() : '';
    throw new Error(`${command} 执行失败${detail ? `：${detail}` : ''}`);
  }
  return result;
}

/** 本地状态根目录，与 CLI 凭证目录一致，可用 SKILLHUB_UPLOAD_HOME 替换。 */
export function stateHome(env = process.env) {
  return env.SKILLHUB_UPLOAD_HOME || join(homedir(), '.skillhub-upload');
}

/** CLI 隔离安装目录；每个版本单独一个目录，不写全局 npm/pnpm。 */
export function cliInstallRoot(env = process.env) {
  return env.REDAPP_CLI_HOME || join(stateHome(env), 'cli');
}

/** 优先 pnpm；未安装时退回 npm。只用于本次隔离安装，不改任何全局配置。 */
export function detectPackageManager(env = process.env) {
  const forced = String(env.REDAPP_PM || '').trim();
  if (forced && forced !== 'pnpm' && forced !== 'npm') {
    throw new Error(`REDAPP_PM 仅支持 pnpm 或 npm，当前值：${forced}`);
  }
  const candidates = forced ? [forced] : ['pnpm', 'npm'];
  for (const pm of candidates) {
    const probe = spawnSync(pm, ['--version'], { encoding: 'utf8', shell: shouldUseSystemShell() });
    if (!probe.error && probe.status === 0) return pm;
  }
  throw new Error(`未找到可用的包管理器：${candidates.join(' / ')}`);
}

function queryTaggedVersion(pm, tag, options = {}) {
  const result = run(pm, [
    'view',
    `${PACKAGE_NAME}@${tag}`,
    'version',
    '--json',
    `--registry=${REGISTRY}`
  ], { capture: true, allowFailure: options.optional });
  if (result.status !== 0 && options.optional) return '';
  const text = String(result.stdout || '').trim();
  if (!text) return '';
  const version = JSON.parse(text);
  if (Array.isArray(version)) return version.at(-1) || '';
  return String(version || '');
}

function versionDir(version, env = process.env) {
  return join(cliInstallRoot(env), version);
}

function commandPath(dir) {
  const bin = join(dir, 'node_modules', '.bin', COMMAND_NAME);
  return process.platform === 'win32' ? `${bin}.cmd` : bin;
}

function readInstalledVersion(dir) {
  try {
    const pkg = JSON.parse(readFileSync(join(dir, 'node_modules', PACKAGE_NAME, 'package.json'), 'utf8'));
    return pkg.version || '';
  } catch {
    return '';
  }
}

function installVersion(pm, version, dir) {
  mkdirSync(dir, { recursive: true });
  const manifest = join(dir, 'package.json');
  if (!existsSync(manifest)) {
    writeFileSync(manifest, JSON.stringify({ name: 'redapp-cli-runtime', private: true }, null, 2) + '\n');
  }
  const args = pm === 'pnpm'
    ? ['add', `${PACKAGE_NAME}@${version}`, '--dir', dir, '--ignore-workspace', '--save-exact', `--registry=${REGISTRY}`]
    : ['install', `${PACKAGE_NAME}@${version}`, '--prefix', dir, '--save-exact', '--no-fund', '--no-audit', `--registry=${REGISTRY}`];
  run(pm, args, { timeoutMs: INSTALL_TIMEOUT_MS });
}

/**
 * 业务参数配置：来源与网关不写死在 Skill 里。
 * 优先级：环境变量 > 配置文件（<stateHome>/redapp-skill.json）> 未设置。
 */
export function readSkillConfig(envName, env = process.env) {
  const file = join(stateHome(env), 'redapp-skill.json');
  let config = {};
  if (existsSync(file)) {
    try {
      config = JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
      throw new Error(`配置文件无法解析：${file}（${error.message}）`);
    }
  }
  const envConfig = (config.environments && config.environments[envName]) || {};
  const source = env.REDAPP_SOURCE || envConfig.source || config.source || null;
  const apiBase = env.SKILLHUB_UPLOAD_API_BASE || envConfig.apiBase || null;
  return { configFile: file, configExists: existsSync(file), source, apiBase };
}

export function normalizeCliEnvironment(value = 'prod') {
  const envName = String(value).trim().toLowerCase();
  if (envName !== 'prod' && envName !== 'beta') {
    throw new Error(`--env 仅支持 prod 或 beta，当前值：${value}`);
  }
  return envName;
}

export function normalizeNpmTag(value = PROD_RELEASE_TAG) {
  const tag = String(value).trim().toLowerCase();
  if (tag !== BETA_RELEASE_TAG && tag !== PROD_RELEASE_TAG) {
    throw new Error(`--npm-tag 仅支持 beta 或 latest，当前值：${value}`);
  }
  return tag;
}

export function resolveCliRelease(npmTag, version) {
  const tag = normalizeNpmTag(npmTag);
  const parsed = parseVersion(version);
  if (!parsed || parsed.major !== REQUIRED_MAJOR || parsed.minor !== REQUIRED_MINOR) {
    throw new Error(`${tag} tag 仅支持 ${REQUIRED_MAJOR}.${REQUIRED_MINOR} 版本线，当前值：${version || '缺失'}`);
  }
  if (tag === BETA_RELEASE_TAG && !parsed.prerelease) {
    throw new Error(`beta tag 必须指向预发布版本，当前值：${version}`);
  }
  if (tag === PROD_RELEASE_TAG && parsed.prerelease) {
    throw new Error(`latest tag 必须指向正式版本，当前值：${version}`);
  }
  return { tag, version: parsed.raw };
}

function compareCoreVersion(left, right) {
  if (left.major !== right.major) return left.major - right.major;
  if (left.minor !== right.minor) return left.minor - right.minor;
  return left.patch - right.patch;
}

export function selectBetaFirstRelease(latestVersion, betaVersion) {
  const latest = resolveCliRelease(PROD_RELEASE_TAG, latestVersion);
  if (!betaVersion) return latest;

  const beta = resolveCliRelease(BETA_RELEASE_TAG, betaVersion);
  return compareCoreVersion(parseVersion(beta.version), parseVersion(latest.version)) > 0
    ? beta
    : latest;
}

export function normalizeNpmPolicy(value = '') {
  const policy = String(value || '').trim().toLowerCase();
  if (policy && policy !== BETA_FIRST_POLICY) {
    throw new Error(`--npm-policy 仅支持 beta-first，当前值：${value}`);
  }
  return policy;
}

export function validateRedappHelp(helpText) {
  const text = String(helpText || '');
  const missing = REQUIRED_HELP_TOKENS.filter((token) => !text.includes(token));
  if (missing.length) {
    throw new Error(`redapp 命令协议不兼容，缺少：${missing.join(', ')}`);
  }
  return true;
}

export function ensureCli(options = {}) {
  const envName = normalizeCliEnvironment(options.env);
  const npmPolicy = normalizeNpmPolicy(options.npmPolicy);
  if (npmPolicy && options.npmTag !== undefined) {
    throw new Error('--npm-policy 与 --npm-tag 不能同时使用');
  }
  if (npmPolicy === BETA_FIRST_POLICY && envName !== 'beta') {
    throw new Error('--npm-policy beta-first 仅允许与 --env beta 一起使用');
  }

  const pm = detectPackageManager();
  const release = npmPolicy === BETA_FIRST_POLICY
    ? selectBetaFirstRelease(
      queryTaggedVersion(pm, PROD_RELEASE_TAG),
      queryTaggedVersion(pm, BETA_RELEASE_TAG, { optional: true })
    )
    : (() => {
      const releaseTag = normalizeNpmTag(options.npmTag);
      return resolveCliRelease(releaseTag, queryTaggedVersion(pm, releaseTag));
    })();
  const targetVersion = release.version;
  const dir = versionDir(targetVersion);
  let status = 'current';
  if (readInstalledVersion(dir) !== targetVersion) {
    installVersion(pm, targetVersion, dir);
    status = 'installed';
  }
  const installedVersion = readInstalledVersion(dir);
  if (installedVersion !== targetVersion) {
    throw new Error(`版本校验失败：期望 ${targetVersion}，实际 ${installedVersion || '未安装'}（${dir}）`);
  }
  const command = commandPath(dir);
  const helpResult = run(command, ['--help', '--env', envName, '--agent'], {
    capture: true,
    missingMessage: `所选版本未提供 ${COMMAND_NAME} 命令（${command}），不能继续执行小工具流程`
  });
  validateRedappHelp(`${helpResult.stdout || ''}\n${helpResult.stderr || ''}`);
  const config = readSkillConfig(envName);
  return {
    status,
    version: installedVersion,
    tag: release.tag,
    policy: npmPolicy || null,
    env: envName,
    packageManager: pm,
    installDir: dir,
    command,
    source: config.source,
    apiBase: config.apiBase,
    configFile: config.configFile,
    configExists: config.configExists
  };
}

function readArg(argv, name) {
  const index = argv.indexOf(name);
  if (index === -1) return undefined;
  return argv[index + 1];
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  const argv = process.argv.slice(2);
  try {
    process.stdout.write(`CLI_VERSION_JSON:${JSON.stringify(ensureCli({
      env: readArg(argv, '--env') ?? 'prod',
      npmTag: readArg(argv, '--npm-tag'),
      npmPolicy: readArg(argv, '--npm-policy')
    }))}\n`);
  } catch (error) {
    process.stderr.write(`CLI_VERSION_JSON:${JSON.stringify({
      status: 'error',
      message: error?.message || String(error)
    })}\n`);
    process.exit(1);
  }
}
