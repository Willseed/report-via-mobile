import { Platform } from '@angular/cdk/platform';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VIOLATION_TYPES } from './domain/violation.utils';
import { GeocodingService } from './geocoding.service';
import { District } from './police-stations';
import { SmsService } from './sms.service';
import { SmsSubmissionService } from './services/sms-submission.service';
import { WebMcpService, type WebMcpToolDefinition } from './webmcp.service';

interface ModelContextMock {
  provideContext?: ReturnType<typeof vi.fn>;
  registerTool?: ReturnType<typeof vi.fn>;
}

const ADDRESS = '臺北市信義區市府路1號';
const VIOLATION = VIOLATION_TYPES[0];
const TOOL_NAMES = [
  'list_violation_types',
  'lookup_station',
  'set_report_form',
  'preview_sms',
  'open_sms_composer',
];

function clearModelContext(): void {
  delete (navigator as Navigator & { modelContext?: unknown }).modelContext;
  delete (document as Document & { modelContext?: unknown }).modelContext;
}

function boot(
  options: {
    modelContext?: unknown;
    onDocument?: boolean;
    platformId?: 'browser' | 'server';
    sms?: { openSmsComposer: ReturnType<typeof vi.fn> };
    submission?: { confirmDraft: ReturnType<typeof vi.fn> };
    reverseGeocode?: ReturnType<typeof vi.fn>;
  } = {},
): WebMcpService {
  TestBed.resetTestingModule();
  clearModelContext();
  if (options.modelContext !== undefined && !options.onDocument) {
    Object.defineProperty(navigator, 'modelContext', {
      configurable: true,
      value: options.modelContext,
    });
  }
  TestBed.configureTestingModule({
    providers: [
      { provide: PLATFORM_ID, useValue: options.platformId ?? 'browser' },
      { provide: Platform, useValue: { ANDROID: true, IOS: false } as Platform },
      {
        provide: GeocodingService,
        useValue: { reverseGeocode: options.reverseGeocode ?? vi.fn() },
      },
      ...(options.sms ? [{ provide: SmsService, useValue: options.sms }] : []),
      {
        provide: SmsSubmissionService,
        useValue: options.submission ?? { confirmDraft: vi.fn().mockResolvedValue(false) },
      },
    ],
  });
  const service = TestBed.inject(WebMcpService);
  if (options.onDocument) {
    Object.defineProperty(document, 'modelContext', {
      configurable: true,
      value: options.modelContext,
    });
  }
  return service;
}

function registeredTools(modelContext: ModelContextMock): WebMcpToolDefinition[] {
  if (modelContext.registerTool) {
    return modelContext.registerTool.mock.calls.map(([tool]) => tool as WebMcpToolDefinition);
  }
  const context = modelContext.provideContext?.mock.calls[0]?.[0] as
    { tools: WebMcpToolDefinition[] } | undefined;
  if (!context) throw new Error('Expected WebMCP context to be registered.');
  return context.tools;
}

function findTool(tools: WebMcpToolDefinition[], name: string): WebMcpToolDefinition {
  const tool = tools.find((entry) => entry.name === name);
  if (!tool) throw new Error(`Expected ${name} WebMCP tool.`);
  return tool;
}

function fillForm(tools: WebMcpToolDefinition[]): void {
  findTool(tools, 'set_report_form').execute({
    address: ADDRESS,
    district: District.Taipei,
    violation: VIOLATION,
    plates: ['abc-123'],
  });
}

function composer(confirmDraft: ReturnType<typeof vi.fn>) {
  const modelContext = { registerTool: vi.fn() };
  const sms = { openSmsComposer: vi.fn().mockReturnValue(true) };
  const service = boot({ modelContext, sms, submission: { confirmDraft } });
  service.init();
  return { tools: registeredTools(modelContext), sms, confirmDraft };
}

describe('WebMcpService', () => {
  afterEach(() => {
    clearModelContext();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('registers exactly five browser tools and ignores incomplete contexts', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const unavailable = boot();
    expect(() => { unavailable.init(); }).not.toThrow();
    unavailable.init();
    expect(unavailable.registered()).toBe(false);
    expect(info).toHaveBeenCalledOnce();
    expect(info).toHaveBeenCalledWith('WebMCP is unavailable; continuing without browser tools.');

    const incomplete = boot({ modelContext: { registerTool: 'not a function' } });
    expect(() => { incomplete.init(); }).not.toThrow();
    expect(incomplete.registered()).toBe(false);

    const serverContext = { registerTool: vi.fn() };
    const server = boot({ modelContext: serverContext, platformId: 'server' });
    server.init();
    expect(server.registered()).toBe(false);
    expect(serverContext.registerTool).not.toHaveBeenCalled();

    const modelContext = { registerTool: vi.fn() };
    const service = boot({ modelContext });
    service.init();
    service.init();
    const tools = registeredTools(modelContext);
    expect(service.registered()).toBe(true);
    expect(modelContext.registerTool).toHaveBeenCalledTimes(5);
    expect(modelContext.registerTool.mock.calls).toSatisfy((calls: unknown[][]) =>
      calls.every(([, options]) => options instanceof Object && 'signal' in options),
    );
    expect(tools.map((tool) => tool.name)).toEqual(TOOL_NAMES);
    expect(
      tools.every((tool) => tool.description.startsWith('Does not submit a police report.')),
    ).toBe(true);
    expect(tools.map((tool) => tool.name)).not.toContain('send_sms');
    expect(tools.map((tool) => tool.name)).not.toContain('submit_report');
    expect(findTool(tools, 'lookup_station').inputSchema).toMatchObject({
      type: 'object',
      additionalProperties: false,
      anyOf: [{ required: ['address'] }, { required: ['district'] }, { required: ['lat', 'lng'] }],
    });
    expect(findTool(tools, 'set_report_form').inputSchema.properties['plates']).toMatchObject({
      type: 'array',
    });

    const documentContext = { registerTool: vi.fn() };
    boot({ modelContext: documentContext, onDocument: true }).init();
    expect(documentContext.registerTool).toHaveBeenCalledTimes(5);

    const provideContext = { provideContext: vi.fn() };
    const fallback = boot({ modelContext: provideContext });
    fallback.init();
    expect(fallback.registered()).toBe(true);
    expect(provideContext.provideContext).toHaveBeenCalledOnce();
    expect(registeredTools(provideContext).map((tool) => tool.name)).toContain('preview_sms');
  });

  it('lists violations, looks up a station, fills the form, and previews the draft', () => {
    const modelContext = { registerTool: vi.fn() };
    boot({ modelContext }).init();
    const tools = registeredTools(modelContext);
    const preview = findTool(tools, 'preview_sms').execute();
    fillForm(tools);

    expect(findTool(tools, 'list_violation_types').execute()).toMatchObject({
      ok: true,
      violationTypes: VIOLATION_TYPES,
      districts: expect.arrayContaining([District.Taipei]),
    });
    expect(findTool(tools, 'lookup_station').execute({ address: ADDRESS })).toMatchObject({
      ok: true,
      source: 'address',
      station: {
        district: District.Taipei,
        stationName: '臺北市政府警察局',
        phoneNumber: '0911510914',
      },
    });
    expect(
      findTool(tools, 'set_report_form').execute({
        address: ADDRESS,
        district: District.Taipei,
        violation: VIOLATION,
        plates: ['abc-123'],
      }),
    ).toMatchObject({
      ok: true,
      form: {
        address: ADDRESS,
        district: District.Taipei,
        violation: VIOLATION,
        plates: ['ABC123'],
      },
    });
    const ready = findTool(tools, 'preview_sms').execute();
    expect(ready).toMatchObject({
      ok: true,
      to: '0911510914',
      body: [`${ADDRESS}，有${VIOLATION}`, '車牌號碼：ABC123', '請派員處理'].join('，'),
    });
    const warnings = (ready as { warnings?: readonly string[] }).warnings ?? [];
    for (const text of ['尚未送出', '非官方', '需使用者確認']) {
      expect(warnings.some((warning) => warning.includes(text))).toBe(true);
    }
    expect(preview).not.toMatchObject({ ok: true, to: '0911510914' });
  });

  it('reverse-geocodes supplied coordinates without requesting GPS permission', async () => {
    const reverseGeocode = vi.fn().mockResolvedValue(ADDRESS);
    const modelContext = { registerTool: vi.fn() };
    boot({ modelContext, reverseGeocode }).init();
    const result = await findTool(registeredTools(modelContext), 'lookup_station').execute({
      lat: 25.033,
      lng: 121.565,
    });
    expect(reverseGeocode).toHaveBeenCalledWith(25.033, 121.565);
    expect(result).toMatchObject({
      ok: true,
      source: 'coordinates',
      station: { district: District.Taipei },
    });
  });

  it('opens the composer only after the confirmed draft still matches', async () => {
    const cancelled = composer(vi.fn().mockResolvedValue(false));
    fillForm(cancelled.tools);
    expect(await findTool(cancelled.tools, 'open_sms_composer').execute()).toMatchObject({
      ok: true,
      opened: false,
      reason: 'user_confirmation_required',
    });
    expect(cancelled.confirmDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        stationName: '臺北市政府警察局',
        phoneNumber: '0911510914',
        message: expect.stringContaining(ADDRESS),
        warnings: expect.arrayContaining(['尚未送出']),
      }),
    );
    expect(cancelled.sms.openSmsComposer).not.toHaveBeenCalled();

    const confirmed = composer(vi.fn().mockResolvedValue(true));
    fillForm(confirmed.tools);
    expect(await findTool(confirmed.tools, 'open_sms_composer').execute()).toMatchObject({
      ok: true,
      opened: true,
      to: '0911510914',
    });
    expect(confirmed.sms.openSmsComposer).toHaveBeenCalledWith(
      '0911510914',
      expect.stringContaining('ABC123'),
    );

    let changedTools: WebMcpToolDefinition[] = [];
    const changed = composer(
      vi.fn(async () => {
        findTool(changedTools, 'set_report_form').execute({ violation: '機車於紅線停車' });
        return true;
      }),
    );
    changedTools = changed.tools;
    fillForm(changedTools);
    expect(await findTool(changedTools, 'open_sms_composer').execute()).toMatchObject({
      ok: true,
      opened: false,
      reason: 'draft_changed',
    });
    expect(changed.sms.openSmsComposer).not.toHaveBeenCalled();
  });

  it('rejects a district mismatch before preview or the composer', async () => {
    const { tools, sms, confirmDraft } = composer(vi.fn().mockResolvedValue(true));
    findTool(tools, 'set_report_form').execute({
      address: ADDRESS,
      district: District.NewTaipei,
      violation: VIOLATION,
    });
    expect(await findTool(tools, 'preview_sms').execute()).toMatchObject({
      ok: false,
      error: { code: 'district_mismatch' },
    });
    expect(await findTool(tools, 'open_sms_composer').execute()).toMatchObject({
      ok: false,
      opened: false,
      error: { code: 'district_mismatch' },
    });
    expect(confirmDraft).not.toHaveBeenCalled();
    expect(sms.openSmsComposer).not.toHaveBeenCalled();
  });

  it('leaves the form unchanged for invalid fields and ignores inherited properties', () => {
    const modelContext = { registerTool: vi.fn() };
    boot({ modelContext }).init();
    const setForm = findTool(registeredTools(modelContext), 'set_report_form');
    fillForm(registeredTools(modelContext));
    const before = setForm.execute();
    for (const input of [
      { address: 42 },
      { address: '新北市板橋區文化路1號', district: '不存在的行政區' },
      { address: '新北市板橋區文化路1號', violation: 42 },
      { address: '新北市板橋區文化路1號', plates: ['A'.repeat(11)] },
      { address: '新北市板橋區文化路1號', plates: Array(11).fill('') },
    ]) {
      expect(setForm.execute(input)).toMatchObject({ ok: false });
      expect(setForm.execute()).toEqual(before);
    }

    const inherited = Object.create({ address: ADDRESS, violation: VIOLATION });
    expect(setForm.execute(inherited)).toMatchObject({ ok: true, changed: [] });
    const accessor = Object.create(null, {
      address: {
        enumerable: true,
        get: () => {
          throw new Error('getter should not run');
        },
      },
      violation: { enumerable: true, value: VIOLATION },
    });
    expect(setForm.execute(accessor)).toMatchObject({ ok: true, changed: ['violation'] });
  });
});
