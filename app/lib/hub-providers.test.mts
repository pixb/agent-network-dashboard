import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyHubProviderPreset,
  buildHubProviderQuery,
  detectHubProviderPresetId,
  EMPTY_HUB_PROVIDER_FORM,
  formatBindingRuntimeLabel,
  formatProbeDiagnostic,
  HUB_PROVIDER_PRESETS,
  HUB_PROVIDER_PROBE_REASONS,
  isLegacyHubProviderEndpointResponse,
  isValidHubProviderModelId,
  outdatedBindingTargetIds,
  parseHubProviderBindings,
  parseHubProviderCatalog,
  parseHubProviderSyncResult,
  parseHubProviderTestResult,
  sanitizeHubProviderKey,
  validateHubProviderForm,
  verificationBadgeInfo,
} from './hub-providers';
import { PROBE_REASON_MESSAGES, tProbeReason } from './hub-providers-i18n';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('Dashboard /providers — 9 provider presets', () => {
  test('exposes all 9 required presets with valid URLs, protocols, and model IDs', () => {
    assert.equal(HUB_PROVIDER_PRESETS.length, 9);
    assert.deepEqual(
      HUB_PROVIDER_PRESETS.map((p) => p.presetId),
      [
        'openai',
        'anthropic',
        'deepseek',
        'openrouter',
        'dashscope',
        'kimi',
        'minimax',
        'zhipu',
        'custom',
      ],
    );
    for (const preset of HUB_PROVIDER_PRESETS) {
      if (preset.presetId === 'custom') {
        assert.equal(preset.baseUrl, '');
        assert.deepEqual([...preset.models], []);
        continue;
      }
      assert.ok(preset.id.length > 0);
      assert.equal(preset.baseUrl.startsWith('https://'), true);
      assert.ok(preset.models.length > 0);
      for (const m of preset.models) {
        assert.equal(isValidHubProviderModelId(m), true, `invalid preset model: ${m}`);
      }
    }
  });

  test('applyHubProviderPreset prefills create form and preserves locked id on edit', () => {
    const created = applyHubProviderPreset(EMPTY_HUB_PROVIDER_FORM, 'openrouter', 'en');
    assert.equal(created.id, 'openrouter');
    assert.equal(created.label, 'OpenRouter');
    assert.equal(created.protocol, 'openai-chat-completions');
    assert.equal(created.baseUrl, 'https://openrouter.ai/api/v1');
    assert.ok(created.models.includes('anthropic/claude-sonnet-4-5'));

    const editing = applyHubProviderPreset(
      {
        ...EMPTY_HUB_PROVIDER_FORM,
        id: 'my-prod-or',
        revision: 3,
        key: 'keep-me',
      },
      'deepseek',
      'zh',
    );
    assert.equal(editing.id, 'my-prod-or');
    assert.equal(editing.revision, 3);
    assert.equal(editing.key, 'keep-me');
    assert.equal(editing.baseUrl, 'https://api.deepseek.com/v1');
  });

  test('detectHubProviderPresetId matches preset URLs ignoring trailing slash and case', () => {
    assert.equal(
      detectHubProviderPresetId({
        id: 'or',
        baseUrl: 'HTTPS://OPENROUTER.AI/API/V1/',
      }),
      'openrouter',
    );
    assert.equal(
      detectHubProviderPresetId({
        id: 'corp-gateway',
        baseUrl: 'https://llm.example.com/v1',
      }),
      'custom',
    );
    assert.equal(detectHubProviderPresetId({ id: '', baseUrl: '' }), null);
  });
});

describe('Dashboard /providers — slash models & key paste sanitization', () => {
  test('allows org/model slash-namespaced IDs and rejects malformed ones', () => {
    const valid = [
      'gpt-5.4',
      'claude-sonnet-4-5',
      'anthropic/claude-sonnet-4-5',
      'openai/gpt-4.1',
      'deepseek/deepseek-chat',
      'qwen/qwen3-coder:free',
      'accounts/fireworks/models/deepseek-v3',
    ];
    for (const m of valid) {
      assert.equal(isValidHubProviderModelId(m), true, `expected valid: ${m}`);
    }

    const invalid = [
      '',
      '/leading',
      'trailing/',
      'double//slash',
      'org/../secret',
      'has space',
      'org/-bad-segment',
      'a/b/c/d/e',
      'a'.repeat(129),
    ];
    for (const m of invalid) {
      assert.equal(isValidHubProviderModelId(m), false, `expected invalid: ${m}`);
    }
  });

  test('sanitizeHubProviderKey strips edge spaces, newlines, BOM and ZWSP without mutating interior', () => {
    assert.equal(
      sanitizeHubProviderKey('  \r\n\t\uFEFF\u200Bdemo-key-value-123\u200B\n  '),
      'demo-key-value-123',
    );
    assert.equal(sanitizeHubProviderKey('demo-key.with:chars_ok'), 'demo-key.with:chars_ok');
  });

  test('validateHubProviderForm trims pasted key, supports slash models, and rejects interior spaces', () => {
    const ok = validateHubProviderForm({
      id: 'openrouter',
      label: 'OpenRouter',
      enabled: true,
      protocol: 'openai-chat-completions',
      baseUrl: 'https://openrouter.ai/api/v1',
      models: 'anthropic/claude-sonnet-4-5, openai/gpt-4.1\ndeepseek/deepseek-chat',
      key: '\n  demo-provider-token-xyz \r\n',
      revision: 0,
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.payload.provider.key, 'demo-provider-token-xyz');
      assert.deepEqual(ok.payload.provider.models, [
        'anthropic/claude-sonnet-4-5',
        'openai/gpt-4.1',
        'deepseek/deepseek-chat',
      ]);
    }

    const badKey = validateHubProviderForm({
      id: 'openrouter',
      label: 'OpenRouter',
      enabled: true,
      protocol: 'openai-chat-completions',
      baseUrl: 'https://openrouter.ai/api/v1',
      models: 'openai/gpt-4.1',
      key: 'demo token with spaces',
      revision: 0,
    });
    assert.deepEqual(badKey, { ok: false, error: 'invalid_key' });

    const editOk = validateHubProviderForm({
      id: 'openrouter',
      label: 'OpenRouter',
      enabled: true,
      protocol: 'openai-chat-completions',
      baseUrl: 'https://openrouter.ai/api/v1',
      models: 'anthropic/claude-sonnet-4-5',
      key: '',
      revision: 2,
    });
    assert.equal(editOk.ok, true);
    if (editOk.ok) {
      assert.equal(editOk.payload.revision, 2);
      assert.equal('key' in editOk.payload.provider, false);
    }
  });
});

describe('Dashboard /providers — /test verification, 15 probe reasons & discovered_models[]', () => {
  test('all 15 probe reasons have distinct human-readable ZH and EN translations (incl. host_not_allowlisted)', () => {
    assert.equal(HUB_PROVIDER_PROBE_REASONS.length, 15);
    assert.ok(HUB_PROVIDER_PROBE_REASONS.includes('host_not_allowlisted'));
    for (const reason of HUB_PROVIDER_PROBE_REASONS) {
      const entry = PROBE_REASON_MESSAGES[reason];
      assert.ok(entry, `missing translation for ${reason}`);
      assert.ok(entry.zh.length > 10);
      assert.ok(entry.en.length > 10);
      assert.notEqual(entry.zh, reason);
      assert.notEqual(entry.en, reason);
      assert.equal(
        tProbeReason('zh', reason, { status: 401, endpoint: '/models' }).includes('{'),
        false,
      );
      assert.equal(
        tProbeReason('en', reason, { status: 401, endpoint: '/models' }).includes('{'),
        false,
      );
    }
  });

  test('parseHubProviderTestResult handles verified + discovered_models[], failed, and not_checked (host_not_allowlisted)', () => {
    const verified = parseHubProviderTestResult(
      {
        ok: true,
        network_id: 'net_1',
        provider_id: 'openrouter',
        verification: 'verified',
        verified_at: 1700000000000,
        verification_message: 'Verified via GET /models (HTTP 200)',
        verification_latency_ms: 142.4,
        probe: {
          reachable: true,
          endpoint: '/models',
          http_status: 200,
          reason: 'ok',
        },
        discovered_models: [
          'anthropic/claude-sonnet-4-5',
          'openai/gpt-4.1',
          'openai/gpt-4.1',
          '../invalid',
        ],
        provider: null,
      },
      'openrouter',
    );
    assert.ok(verified);
    assert.equal(verified.verification, 'verified');
    assert.equal(verified.verification_latency_ms, 142);
    assert.deepEqual(verified.discovered_models, ['anthropic/claude-sonnet-4-5', 'openai/gpt-4.1']);

    const allowlist = parseHubProviderTestResult(
      {
        ok: false,
        network_id: 'net_1',
        provider_id: 'my-gw',
        verification: 'not_checked',
        verified_at: 1700000001000,
        verification_message: 'Custom host is not in the Hub probe allowlist',
        verification_latency_ms: 3,
        probe: {
          reachable: false,
          endpoint: '/models',
          http_status: null,
          reason: 'host_not_allowlisted',
        },
        provider: null,
      },
      'my-gw',
    );
    assert.ok(allowlist);
    assert.equal(allowlist.verification, 'not_checked');
    const diagZh = formatProbeDiagnostic(allowlist, 'zh');
    const diagEn = formatProbeDiagnostic(allowlist, 'en');
    assert.equal(diagZh.tone, 'warn');
    assert.ok(diagZh.advice.includes('白名单'));
    assert.equal(diagEn.tone, 'warn');
    assert.ok(diagEn.advice.includes('allowlist'));
  });

  test('verificationBadgeInfo extracts status, latency (verified only), and message', () => {
    assert.deepEqual(
      verificationBadgeInfo({
        verification: 'verified',
        verification_latency_ms: 88,
        verification_message: 'ok',
      }),
      { status: 'verified', latencyMs: 88, message: 'ok' },
    );

    assert.deepEqual(
      verificationBadgeInfo({
        verification: 'failed',
        verification_latency_ms: 500,
        verification_message: 'HTTP 401',
      }),
      { status: 'failed', latencyMs: null, message: 'HTTP 401' },
    );

    assert.deepEqual(verificationBadgeInfo({ verification: 'not_checked' }), {
      status: 'not_checked',
      latencyMs: null,
      message: null,
    });
  });

  test('isLegacyHubProviderEndpointResponse distinguishes old Hub 404 from real hub_provider_not_found', () => {
    assert.equal(
      isLegacyHubProviderEndpointResponse(404, 'application/json', '{"error":"not_found"}', {
        error: 'not_found',
      }),
      true,
    );
    assert.equal(isLegacyHubProviderEndpointResponse(404, 'text/plain', 'Not Found', null), true);
    assert.equal(isLegacyHubProviderEndpointResponse(405, 'application/json', '{}', {}), true);
    assert.equal(isLegacyHubProviderEndpointResponse(501, 'application/json', '{}', {}), true);
    assert.equal(isLegacyHubProviderEndpointResponse(200, 'text/html', '<html></html>', null), true);
    assert.equal(
      isLegacyHubProviderEndpointResponse(
        404,
        'application/json',
        '{"ok":false,"error":"hub_provider_not_found"}',
        { ok: false, error: 'hub_provider_not_found' },
      ),
      false,
    );
  });
});

describe('Dashboard /providers — /bindings (alias: null + 4 runtimes) & /sync', () => {
  test('parseHubProviderBindings tolerates alias: null and recognizes codex, codex-tui, opencode-v2, claude-agent-sdk', () => {
    const parsed = parseHubProviderBindings(
      {
        ok: true,
        network_id: 'net_1',
        provider_id: 'anthropic',
        provider_revision: 4,
        provider_enabled: true,
        summary: { total: 4, in_sync: 1, outdated: 3, disabled_upstream: 0 },
        bindings: [
          {
            target_id: 'n_daemon_1',
            target_kind: 'daemon',
            runtime: 'codex-tui',
            alias: null,
            online: true,
            provider_revision: 4,
            applied_revision: 3,
            applied_at: 1700000000000,
            status: 'succeeded',
            last_error: null,
            last_request_id: 'req_1',
            last_attempted_at: 1700000000000,
            drift: 'outdated',
          },
          {
            target_id: 'n_daemon_2',
            target_kind: 'daemon',
            runtime: 'codex',
            alias: 'codex-host',
            online: true,
            provider_revision: 4,
            applied_revision: 4,
            applied_at: 1700000001000,
            status: 'succeeded',
            last_error: null,
            last_request_id: 'req_2',
            last_attempted_at: 1700000001000,
            drift: 'in_sync',
          },
          {
            target_id: 'n_oc_1',
            target_kind: 'node',
            runtime: 'opencode-v2',
            alias: null,
            online: false,
            provider_revision: 4,
            applied_revision: 2,
            applied_at: 1700000000000,
            status: 'failed',
            last_error: 'node_offline',
            last_request_id: 'req_3',
            last_attempted_at: 1700000002000,
            drift: 'outdated',
          },
          {
            target_id: 'n_claude_1',
            target_kind: 'node',
            runtime: 'claude-agent-sdk',
            alias: 'claude-worker',
            online: true,
            provider_revision: 4,
            applied_revision: null,
            applied_at: null,
            status: 'pending',
            last_error: null,
            last_request_id: 'req_4',
            last_attempted_at: 1700000003000,
            drift: 'outdated',
          },
        ],
      },
      'anthropic',
    );

    assert.ok(parsed);
    assert.equal(parsed.bindings.length, 4);
    assert.equal(parsed.bindings[0].alias, null);
    assert.equal(parsed.bindings[0].display_name, 'n_daemon_1');
    assert.equal(parsed.bindings[2].alias, null);
    assert.equal(parsed.bindings[2].display_name, 'n_oc_1');
    assert.deepEqual(outdatedBindingTargetIds(parsed.bindings), [
      'n_daemon_1',
      'n_oc_1',
      'n_claude_1',
    ]);

    assert.equal(formatBindingRuntimeLabel('codex', 'daemon'), 'Codex');
    assert.equal(formatBindingRuntimeLabel('codex-tui', 'daemon'), 'Codex TUI');
    assert.equal(formatBindingRuntimeLabel('opencode-v2', 'node'), 'OpenCode V2');
    assert.equal(formatBindingRuntimeLabel('claude-agent-sdk', 'node'), 'Claude Agent SDK');
  });

  test('parseHubProviderSyncResult & parseHubProviderCatalog parse valid responses', () => {
    const sync = parseHubProviderSyncResult(
      {
        ok: true,
        network_id: 'net_1',
        provider_id: 'anthropic',
        provider_revision: 4,
        summary: { requested: 2, succeeded: 1, queued: 1, failed: 0 },
        results: [
          {
            ok: true,
            targetId: 'n_claude_1',
            targetKind: 'node',
            runtime: 'claude-agent-sdk',
            status: 'succeeded',
            requestId: 'r1',
            appliedRevision: 4,
          },
          {
            ok: true,
            targetId: 'n_daemon_1',
            targetKind: 'daemon',
            runtime: 'codex-tui',
            status: 'pending',
            requestId: 'r2',
          },
        ],
      },
      'anthropic',
    );
    assert.ok(sync);
    assert.deepEqual(sync.summary, { requested: 2, succeeded: 1, queued: 1, failed: 0 });

    const catalog = parseHubProviderCatalog({
      ok: true,
      network_id: 'net_1',
      state: 'configured',
      providers: [
        {
          id: 'openrouter',
          label: 'OpenRouter',
          enabled: true,
          protocol: 'openai-chat-completions',
          baseUrl: 'https://openrouter.ai/api/v1',
          models: ['anthropic/claude-sonnet-4-5'],
          revision: 2,
          updated_at: 1700000000000,
          source: 'hub',
          credential_present: true,
          verification: 'verified',
          verification_latency_ms: 95,
          compatible_runtimes: [],
        },
      ],
    });
    assert.ok(catalog);
    assert.deepEqual(catalog.providers[0].models, ['anthropic/claude-sonnet-4-5']);
    assert.equal(buildHubProviderQuery('net_1'), '?network_id=net_1');
    assert.equal(buildHubProviderQuery(''), '');
  });
});

describe('Dashboard /providers — API proxy & UI contract', () => {
  test('all 4 Hub provider proxy routes enforce auth, no-store, and legacy 404 detection', () => {
    const routes = [
      'app/api/hub/providers/route.ts',
      'app/api/hub/providers/[id]/test/route.ts',
      'app/api/hub/providers/[id]/bindings/route.ts',
      'app/api/hub/providers/[id]/sync/route.ts',
    ];
    for (const rel of routes) {
      const src = readFileSync(join(ROOT, rel), 'utf8');
      assert.ok(src.includes('requireDashboardAuth'), `${rel} missing requireDashboardAuth`);
      assert.ok(src.includes("'Cache-Control': 'no-store'"), `${rel} missing no-store`);
      assert.ok(
        src.includes('isLegacyHubProviderEndpointResponse'),
        `${rel} missing legacy 404 handling`,
      );
    }
  });

  test('ProviderFormModal preserves batch-3 hover token count and wires paste key trimming', () => {
    const src = readFileSync(join(ROOT, 'app/components/ProviderFormModal.tsx'), 'utf8');
    const hoverCount = src.split('hover:bg-[var(--hover-tint)]').length - 1;
    assert.equal(hoverCount, 1);
    assert.ok(src.includes('sanitizeHubProviderKey'));
    assert.ok(src.includes('onPaste'));
    assert.ok(src.includes('HUB_PROVIDER_PRESETS'));
  });

  test('/providers page wires real /test badges, discovered_models[] capsules, /bindings and /sync', () => {
    const pageSrc = readFileSync(join(ROOT, 'app/providers/page.tsx'), 'utf8');
    const bindingsSrc = readFileSync(join(ROOT, 'app/components/ProviderBindingsPanel.tsx'), 'utf8');
    assert.ok(pageSrc.includes('/api/hub/providers'));
    assert.ok(pageSrc.includes('/test'));
    assert.ok(pageSrc.includes('discovered_models'));
    assert.ok(pageSrc.includes('data-verification'));
    assert.ok(bindingsSrc.includes('/bindings'));
    assert.ok(bindingsSrc.includes('/sync'));
    assert.ok(bindingsSrc.includes('row.alias === null'));
  });
});
