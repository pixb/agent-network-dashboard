/**
 * Bilingual (ZH / EN) copy and probe diagnostic translations for Dashboard `/providers`.
 * Aligned with Hub PR #4153 (`#6098`) and native client `#6100` / `#6103`.
 */

export type ProviderLang = 'zh' | 'en';

export const HUB_PROVIDER_PROBE_REASONS = [
  'ok',
  'ok_fallback',
  'auth_fail',
  'rate_limit',
  'endpoint_not_found',
  'endpoint_rejected_payload',
  'redirect_forbidden',
  'upstream_5xx',
  'other_4xx',
  'timeout',
  'tls_error',
  'network_error',
  'ssrf_blocked',
  'host_not_allowlisted',
  'provider_key_missing',
] as const;

export type HubProviderProbeReason = (typeof HUB_PROVIDER_PROBE_REASONS)[number];

export interface BilingualEntry {
  zh: string;
  en: string;
}

export const PROBE_REASON_MESSAGES: Record<HubProviderProbeReason | 'unknown', BilingualEntry> = {
  ok: {
    zh: '连通性验证通过，接口响应与密钥鉴权均正常，可直接下发到节点使用。',
    en: 'Connectivity verified. Endpoint response and API key authentication succeeded; ready to sync to nodes.',
  },
  ok_fallback: {
    zh: '连通性验证通过（服务商未开放 /models 列表，已通过推理接口探针确认鉴权可用）。',
    en: 'Connectivity verified via inference fallback probe (the provider does not expose /models, but authentication succeeded).',
  },
  auth_fail: {
    zh: '鉴权失败（HTTP {status}）：请检查 API Key 是否填写正确、是否已过期，或重新粘贴密钥后保存再测。',
    en: 'Authentication failed (HTTP {status}): verify the API key is correct and active, or re-save a valid credential.',
  },
  rate_limit: {
    zh: '触发服务商限流或余额不足（HTTP 429）：密钥本身通常有效，请检查账户额度、并发限制或稍后重试。',
    en: 'Rate limited or quota exhausted (HTTP 429): credentials are typically valid; check account balance/quotas or retry shortly.',
  },
  endpoint_not_found: {
    zh: '未找到接口路径（HTTP 404 · {endpoint}）：请核对 Base URL 是否漏写了 /v1（或有多余路径后缀），以及所选协议是否匹配。',
    en: 'Endpoint not found (HTTP 404 on {endpoint}): check whether the Base URL is missing /v1 (or has an extra path) and confirm the selected protocol.',
  },
  endpoint_rejected_payload: {
    zh: '接口可达但拒绝了探针参数（HTTP {status}）：请核对所选协议（Responses / Chat Completions / Anthropic）与模型 ID 是否被该服务商支持。',
    en: 'Endpoint is reachable but rejected the probe payload (HTTP {status}): verify the selected protocol (Responses / Chat Completions / Anthropic) and model IDs.',
  },
  redirect_forbidden: {
    zh: '上游返回了跳转响应（HTTP {status}）：出于 SSRF 安全策略已拦截重定向，请直接填写最终 HTTPS API 地址。',
    en: 'Upstream returned a redirect (HTTP {status}): redirects are blocked by SSRF policy. Enter the final direct HTTPS API URL instead.',
  },
  upstream_5xx: {
    zh: '上游模型服务商暂时异常（HTTP {status}）：非本地配置错误，请稍后重新测试或查看服务商状态页。',
    en: 'Upstream provider returned a server error (HTTP {status}): this is an upstream outage rather than a config issue. Retry shortly or check provider status.',
  },
  other_4xx: {
    zh: '上游拒绝了本次请求（HTTP {status}）：请检查账号权限、地域/IP 白名单限制，或核对 Base URL 与协议配置。',
    en: 'Upstream rejected the request (HTTP {status}): check account permissions, regional/IP allowlists, or Base URL and protocol settings.',
  },
  timeout: {
    zh: '连接上游超时：请检查 Hub 所在服务器能否访问该域名、是否存在代理/防火墙阻断，或稍后重试。',
    en: 'Connection to the upstream provider timed out: verify the Hub server can reach this domain without proxy/firewall blocks, then retry.',
  },
  tls_error: {
    zh: 'HTTPS 证书校验失败：请确认目标域名的 TLS 证书有效、未过期且证书链完整。',
    en: 'TLS certificate validation failed: confirm the target host presents a valid, unexpired certificate with a complete chain.',
  },
  network_error: {
    zh: '无法连接到目标主机：请检查 Base URL 域名拼写、DNS 解析以及 Hub 服务器的出网连通性。',
    en: 'Could not reach the target host: check the Base URL hostname spelling, DNS resolution, and outbound connectivity from the Hub server.',
  },
  ssrf_blocked: {
    zh: '目标地址被 Hub 安全策略拦截（禁止探测内网、回环、元数据或非 HTTPS 地址）：如需自建网关，请使用受信公网 HTTPS 域名。',
    en: 'Target URL was blocked by Hub SSRF security policy (private, loopback, metadata or non-HTTPS hosts are disallowed). Use a trusted public HTTPS endpoint.',
  },
  host_not_allowlisted: {
    zh: '自定义或自建域名不在 Hub 在线探测白名单内（为防密钥外泄至未知主机，Hub 仅对官方预设域名执行探针）。配置保存与下发不受影响，请直接下发并在目标节点实测验证。',
    en: 'Custom or self-hosted domains are outside the Hub online-probe allowlist (the Hub only probes curated vendor hosts to protect Vault keys). Saving and syncing still work normally — apply and verify on the target node instead.',
  },
  provider_key_missing: {
    zh: '该配置缺少可用 API Key 或关联的 Hub 密钥已被删除：请先编辑配置补齐密钥并保存后再测试。',
    en: 'No usable API key was found for this provider (or the referenced Vault secret was removed). Edit and save a valid credential before testing.',
  },
  unknown: {
    zh: '连通性测试未通过，请核对 Base URL、协议与 API 密钥配置后重试。',
    en: 'Connectivity test failed. Verify the Base URL, protocol and API credential, then retry.',
  },
};

export const PROVIDER_UI_STRINGS = {
  pageTitle: { zh: '模型供应商', en: 'Model Providers' },
  pageSubtitle: {
    zh: '一处配置网络级共享 Provider，支持在线连通性实测与跨运行时（Codex / OpenCode V2 / Claude Agent SDK）漂移同步。API 密钥加密存于 Hub 金库，永不回显。',
    en: 'Configure network-wide shared providers once with live connectivity probes and cross-runtime (Codex / OpenCode V2 / Claude Agent SDK) drift sync. API keys are encrypted in the Hub Vault and never echoed back.',
  },
  addProvider: { zh: '新增供应商', en: 'Add provider' },
  refresh: { zh: '刷新', en: 'Refresh' },
  mockBadge: { zh: '预览数据', en: 'Preview data' },
  emptyTitle: { zh: '还没有配置全局模型供应商', en: 'No global model providers yet' },
  emptySub: {
    zh: '点选 9 大主流服务商预设即可一键预填协议、地址与推荐模型（支持 org/model 斜杠模型名），补齐 API Key 即可保存。',
    en: 'Pick from 9 major provider presets to prefill protocol, endpoint and recommended models (slash-namespaced org/model supported), then add an API key to save.',
  },
  legacyBannerTitle: { zh: '当前 Hub 暂不支持新全局 Provider REST 接口', en: 'Current Hub does not yet expose the global Provider REST API' },
  legacyBannerSub: {
    zh: '请升级 CommHub 至包含全局 Provider（#6098）的版本后重试。',
    en: 'Upgrade CommHub to a build with Global Providers (#6098) and retry.',
  },
  networkPending: { zh: '正在解析当前网络…', en: 'Resolving active network…' },
  noNetwork: { zh: '未选择网络，请先在侧栏选择一个网络。', en: 'No network selected. Pick a network in the sidebar first.' },
  loadFailed: { zh: '加载供应商列表失败', en: 'Failed to load providers' },
  toggleErrorPrefix: { zh: '启用状态未能保存', en: 'Could not save enabled state' },
  toggleErrorHint: { zh: '开关已恢复服务端实际状态，请确认权限与网络后重试。', en: 'Reverted to server state. Check permissions and connectivity, then retry.' },
  allDisabledBanner: {
    zh: '当前网络已配置 {count} 个供应商，但全部处于停用状态；请至少启用一个供应商以供节点选用。',
    en: 'This network has {count} configured provider(s), but all are disabled. Enable at least one for nodes to use.',
  },
  keyConfigured: { zh: '已配置密钥', en: 'Key configured' },
  keyMissing: { zh: '缺少密钥', en: 'Key missing' },
  revisionTag: { zh: '版本 v{rev}', en: 'rev v{rev}' },
  modelsCount: { zh: '{count} 个模型', en: '{count} model(s)' },
  verificationVerified: { zh: '已验证', en: 'Verified' },
  verificationVerifiedLatency: { zh: '已验证 · {ms}ms', en: 'Verified · {ms}ms' },
  verificationFailed: { zh: '验证失败', en: 'Failed' },
  verificationNotChecked: { zh: '未验证', en: 'Not checked' },
  actionTest: { zh: '测试连通', en: 'Test' },
  actionTesting: { zh: '测试中…', en: 'Testing…' },
  actionBindings: { zh: '节点同步', en: 'Bindings' },
  actionEdit: { zh: '编辑', en: 'Edit' },
  actionDisable: { zh: '停用', en: 'Disable' },
  actionEnable: { zh: '启用', en: 'Enable' },
  testUnsupported: {
    zh: '当前 Hub 版本暂不支持在线连通性测试（老 Hub 404），请升级 Hub 后使用；保存与现有配置不受影响。',
    en: 'This Hub version does not yet support online connectivity probes (legacy 404). Upgrade the Hub to enable it; saving and existing configs keep working.',
  },
  testForbidden: {
    zh: '需要当前网络的所有者（Owner）或管理员（Admin）权限才能执行连通性测试。',
    en: 'Network Owner or Admin access is required to run connectivity tests.',
  },
  testNotFound: { zh: '未找到该供应商配置，请刷新列表后重试。', en: 'Provider not found. Refresh the list and try again.' },
  testError: { zh: '连通性测试请求未能完成，请检查与 Hub 的连接后重试。', en: 'Connectivity test could not complete. Check your connection to the Hub and try again.' },
  discoveredModelsTitle: { zh: '上游接口发现的模型（{count}）', en: 'Discovered upstream models ({count})' },
  discoveredModelsHint: {
    zh: '点击未配置的模型胶囊可打开编辑并一键加入列表。',
    en: 'Click an unconfigured model pill to open Edit with it added.',
  },
  discoveredConfiguredTag: { zh: '已配置', en: 'Configured' },
  discoveredAddTag: { zh: '+ 加入', en: '+ Add' },
  discoveredShowAll: { zh: '展开全部 {count} 个', en: 'Show all {count}' },
  discoveredCollapse: { zh: '收起', en: 'Show less' },
  bindingsTitle: { zh: '跨运行时绑定与漂移状态', en: 'Cross-runtime bindings & drift' },
  bindingsLoading: { zh: '正在读取绑定与同步状态…', en: 'Loading bindings and drift status…' },
  bindingsError: { zh: '未能读取绑定状态，请稍后重试。', en: 'Could not load bindings. Retry shortly.' },
  bindingsForbidden: { zh: '无权查看当前网络的供应商绑定状态。', en: 'You do not have permission to view provider bindings for this network.' },
  bindingsEmpty: {
    zh: '暂无节点或 Daemon 绑定此供应商。可在客户端或节点配置中应用该全局 Provider 后在此追踪漂移并一键同步。',
    en: 'No daemons or nodes are bound to this provider yet. Once applied to nodes, drift status and batch sync appear here.',
  },
  bindingsSummary: {
    zh: '共 {total} 个目标 · 已同步 {inSync} · 待同步 {outdated}',
    en: '{total} target(s) · {inSync} in sync · {outdated} outdated',
  },
  bindingsSummaryDisabled: {
    zh: '共 {total} 个目标 · 已同步 {inSync} · 待同步 {outdated} · 上游已停用 {disabled}',
    en: '{total} target(s) · {inSync} in sync · {outdated} outdated · {disabled} disabled upstream',
  },
  driftInSync: { zh: '已同步', en: 'In sync' },
  driftOutdated: { zh: '待同步', en: 'Outdated' },
  driftDisabledUpstream: { zh: '上游已停用', en: 'Disabled upstream' },
  onlineLabel: { zh: '在线', en: 'Online' },
  offlineLabel: { zh: '离线', en: 'Offline' },
  unnamedTarget: { zh: '未命名节点', en: 'Unnamed target' },
  revisionProgress: { zh: '已应用 v{applied} / 最新 v{current}', en: 'Applied v{applied} / latest v{current}' },
  revisionUnapplied: { zh: '尚未确认应用 · 最新 v{current}', en: 'Not applied yet · latest v{current}' },
  syncOutdatedBtn: { zh: '一键同步过期节点（{count}）', en: 'Sync outdated ({count})' },
  syncSelectedBtn: { zh: '同步已选目标（{count}）', en: 'Sync selected ({count})' },
  syncAllUpToDate: { zh: '全部已同步', en: 'All in sync' },
  syncingBtn: { zh: '同步中…', en: 'Syncing…' },
  selectOutdatedBtn: { zh: '全选待同步', en: 'Select outdated' },
  clearSelectionBtn: { zh: '清空选择', en: 'Clear' },
  syncDisabledHint: {
    zh: '当前供应商已停用，无法向节点同步；请先启用后再同步。',
    en: 'This provider is disabled and cannot be synced. Enable it first.',
  },
  syncForbidden: {
    zh: '需要当前网络的所有者（Owner）或管理员（Admin）权限才能执行批量同步。',
    en: 'Network Owner or Admin access is required to run batch sync.',
  },
  syncError: { zh: '批量同步请求失败，请刷新后重试。', en: 'Batch sync failed. Refresh and try again.' },
  syncSummary: {
    zh: '同步回执：成功 {succeeded} · 已排队 {queued} · 失败 {failed}',
    en: 'Sync receipt: {succeeded} succeeded · {queued} queued · {failed} failed',
  },
  syncReceiptSucceeded: { zh: '已同步至 v{rev}', en: 'Synced to v{rev}' },
  syncReceiptQueued: { zh: '已下发队列，等待节点回读确认', en: 'Queued; awaiting readback' },
  syncReceiptFailed: { zh: '失败：{error}', en: 'Failed: {error}' },
  footerHint: {
    zh: '提示：修改 Base URL、协议、模型列表或密钥后，验证状态会自动重置为「未验证」，建议立即点击「测试连通」确认可用后再一键同步至已绑定节点。',
    en: 'Tip: Changing Base URL, protocol, models, or key automatically resets verification to "Not checked". Run Test to verify, then batch-sync bound targets.',
  },
  // Modal strings
  modalCreateTitle: { zh: '新增全局供应商', en: 'Add global provider' },
  modalEditTitle: { zh: '编辑全局供应商', en: 'Edit global provider' },
  modalClose: { zh: '关闭', en: 'Close' },
  modalPresetsLabel: { zh: '快速预设模板（9 大主流服务商）', en: 'Quick presets (9 major providers)' },
  modalPresetsHint: {
    zh: '点选服务商一键预填协议、API 地址与推荐模型（支持 org/model 斜杠命名空间），所有字段均可自由编辑。',
    en: 'Pick a provider to prefill protocol, API endpoint and recommended models (org/model namespaces supported). All fields stay editable.',
  },
  modalIdLabel: { zh: '供应商 ID', en: 'Provider ID' },
  modalIdHint: { zh: '字母/数字开头，支持字母、数字、-、_（创建后不可改）', en: 'Starts with letter/digit; allows letters, digits, -, _ (locked after create)' },
  modalLabelLabel: { zh: '显示名称', en: 'Display label' },
  modalProtocolLabel: { zh: 'API 协议', en: 'API protocol' },
  modalBaseUrlLabel: { zh: '基础 URL（Base URL）', en: 'Base URL' },
  modalModelsLabel: { zh: '模型列表', en: 'Models' },
  modalModelsHint: {
    zh: '支持逗号/中文逗号/换行分隔，支持斜杠模型名（如 anthropic/claude-sonnet-4-5、qwen/qwen3-coder）。',
    en: 'Separate by comma or newline. Slash-namespaced models (e.g. anthropic/claude-sonnet-4-5, openai/gpt-4.1) are supported.',
  },
  modalExtraModelsPlaceholder: {
    zh: '额外或自定义模型（逗号/换行分隔，支持 org/model）',
    en: 'Extra or custom models (comma/newline separated, org/model supported)',
  },
  modalApiKeyLabel: { zh: 'API Key', en: 'API Key' },
  modalApiKeyEditHint: {
    zh: '留空保持当前金库密钥不变；填写新密钥可原地轮换并自动清除首尾空白/换行。',
    en: 'Leave blank to keep the existing Vault key; paste a new key to rotate (leading/trailing whitespace & newlines trimmed automatically).',
  },
  modalApiKeyCreateHint: {
    zh: '加密写入 Hub 金库，永不回显；粘贴时自动清除首尾空格、换行与不可见字符。',
    en: 'Encrypted into the Hub Vault and never echoed back. Leading/trailing spaces, newlines and invisible paste characters are stripped automatically.',
  },
  modalApiKeyTrimmedNotice: {
    zh: '已自动清理粘贴内容中的首尾空白/换行字符。',
    en: 'Automatically trimmed leading/trailing whitespace or newlines from pasted key.',
  },
  modalEnabledLabel: { zh: '启用该供应商', en: 'Enable this provider' },
  modalCancel: { zh: '取消', en: 'Cancel' },
  modalSave: { zh: '保存', en: 'Save' },
  modalCreate: { zh: '保存并创建', en: 'Save & create' },
  modalSaving: { zh: '保存中…', en: 'Saving…' },
  modalSaved: { zh: '✓ 已保存', en: '✓ Saved' },
  modalSaveFailed: { zh: '保存失败', en: 'Save failed' },
  modalInvalidId: { zh: 'ID 需以字母或数字开头，仅含字母/数字/-/_（最多 64 字符）', en: 'ID must start with a letter/digit and contain only letters, digits, -, _ (max 64 chars)' },
  modalInvalidUrl: { zh: '请输入合法的 http(s):// 地址（不含查询参数、片段或内嵌凭据）', en: 'Enter a valid http(s):// URL without query string, hash, or embedded credentials' },
  modalInvalidModels: { zh: '请至少填写 1 个合法模型 ID（不可含空格、..、// 或首尾 /）', en: 'Provide at least 1 valid model ID (no spaces, .., //, or leading/trailing /)' },
  modalDuplicateModels: { zh: '存在重复模型 ID，请去重', en: 'Duplicate model IDs detected' },
  modalInvalidKey: { zh: 'API Key 内部不能包含空格或控制字符', en: 'API key must not contain interior whitespace or control characters' },
  modalKeyRequired: { zh: '创建供应商时需填写 API Key', en: 'API key is required when creating a provider' },
} as const;

export type ProviderUiKey = keyof typeof PROVIDER_UI_STRINGS;

export function interpolateTemplate(
  template: string,
  values?: Record<string, string | number>,
): string {
  if (!values) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k: string) => {
    const v = values[k];
    return v === undefined || v === null ? '' : String(v);
  });
}

export function tProvider(
  lang: ProviderLang,
  key: ProviderUiKey,
  values?: Record<string, string | number>,
): string {
  const entry = PROVIDER_UI_STRINGS[key];
  return interpolateTemplate(entry[lang], values);
}

export function tProbeReason(
  lang: ProviderLang,
  reason: string,
  values?: Record<string, string | number>,
): string {
  const normalized = typeof reason === 'string' ? reason.trim() : '';
  const entry = (PROBE_REASON_MESSAGES as Record<string, BilingualEntry>)[normalized]
    ?? PROBE_REASON_MESSAGES.unknown;
  return interpolateTemplate(entry[lang], values);
}
