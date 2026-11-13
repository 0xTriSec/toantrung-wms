import 'reflect-metadata';
import { PERMISSIONS_KEY } from '../../../common/require-permissions.decorator';
import { Reflector } from '@nestjs/core';
import { AiAssistantController } from './ai-assistant.controller';
import { AI_CONFIG_PERMISSION, AI_USAGE_VIEW_PERMISSION, AI_USE_PERMISSION } from '../ai-config-permission';

describe('AiAssistantController quyen theo AI-03 muc 4', () => {
  const reflector = new Reflector();
  const proto: any = AiAssistantController.prototype;

  function permsOf(method: string): string[] {
    return reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [proto[method], AiAssistantController]) ?? [];
  }

  it('GET /ai/status, POST /ai/chat va POST /ai/reports doi ai:use', () => {
    expect(permsOf('status')).toEqual([AI_USE_PERMISSION]);
    expect(permsOf('chat')).toEqual([AI_USE_PERMISSION]);
    expect(permsOf('createReport')).toEqual([AI_USE_PERMISSION]);
    expect(AI_USE_PERMISSION).toBe('ai:use');
  });

  it('GET/PATCH /ai/settings va reindex dung MỘT hang so AI_CONFIG_PERMISSION', () => {
    expect(permsOf('getSettings')).toEqual([AI_CONFIG_PERMISSION]);
    expect(permsOf('updateSettings')).toEqual([AI_CONFIG_PERMISSION]);
    expect(permsOf('reindex')).toEqual([AI_CONFIG_PERMISSION]);
    expect(AI_CONFIG_PERMISSION).toBe('user:manage');
  });

  it('GET /ai/usage doi history:view', () => {
    expect(permsOf('usageStats')).toEqual([AI_USAGE_VIEW_PERMISSION]);
    expect(AI_USAGE_VIEW_PERMISSION).toBe('history:view');
  });

  it('3 route GĐ4 dung ai:use', () => {
    expect(permsOf('lowStock')).toEqual([AI_USE_PERMISSION]);
    expect(permsOf('reusable')).toEqual([AI_USE_PERMISSION]);
    expect(permsOf('auditSearch')).toEqual([AI_USE_PERMISSION]);
  });

  it('moi route co dung mot decorator quyen', () => {
    for (const m of ['status', 'chat', 'createReport', 'lowStock', 'reusable', 'auditSearch', 'getSettings', 'updateSettings', 'reindex', 'usageStats']) {
      expect(permsOf(m).length).toBeGreaterThan(0);
    }
  });
});
