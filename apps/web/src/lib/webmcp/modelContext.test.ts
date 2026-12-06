import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerTools, webMcpSupported, type WebMcpTool } from './modelContext.ts';

const tool = (name: string): WebMcpTool => ({
  name,
  description: `Outil ${name}`,
  inputSchema: { type: 'object', properties: {} },
  execute: async () => 'ok',
});

/** `modelContext` factice : garde les outils enregistrés, retirés quand leur signal est annulé. */
function fakeModelContext() {
  const tools = new Map<string, WebMcpTool>();
  return {
    tools,
    registerTool: vi.fn(async (t: WebMcpTool, options?: { signal?: AbortSignal }) => {
      if (tools.has(t.name)) throw new Error('nom déjà pris');
      tools.set(t.name, t);
      options?.signal?.addEventListener('abort', () => tools.delete(t.name));
    }),
  };
}

afterEach(() => {
  delete (document as { modelContext?: unknown }).modelContext;
  delete (navigator as { modelContext?: unknown }).modelContext;
});

describe('registerTools', () => {
  it('ne fait rien sans WebMCP dans le navigateur', () => {
    expect(webMcpSupported()).toBe(false);
    expect(registerTools([tool('a')], new AbortController().signal)).toBe(false);
  });

  it('enregistre chaque outil sur document.modelContext et les retire à l’annulation', () => {
    const mc = fakeModelContext();
    Object.assign(document, { modelContext: mc });
    const controller = new AbortController();
    expect(registerTools([tool('a'), tool('b')], controller.signal)).toBe(true);
    expect([...mc.tools.keys()]).toEqual(['a', 'b']);
    expect(mc.registerTool.mock.calls[0]![1]).toEqual({ signal: controller.signal });
    controller.abort();
    expect(mc.tools.size).toBe(0);
  });

  it('se rabat sur navigator.modelContext (navigateurs plus anciens)', () => {
    const mc = fakeModelContext();
    Object.assign(navigator, { modelContext: mc });
    expect(registerTools([tool('a')], new AbortController().signal)).toBe(true);
    expect(mc.tools.has('a')).toBe(true);
  });

  it('un outil refusé (nom déjà pris, erreur synchrone) n’empêche pas les autres', async () => {
    const mc = fakeModelContext();
    let calls = 0;
    mc.registerTool.mockImplementation(async (t: WebMcpTool) => {
      calls++;
      if (t.name === 'a') throw new Error('refusé');
      mc.tools.set(t.name, t);
    });
    Object.assign(document, { modelContext: mc });
    expect(registerTools([tool('a'), tool('b')], new AbortController().signal)).toBe(true);
    await Promise.resolve();
    expect(calls).toBe(2);
    expect(mc.tools.has('b')).toBe(true);
  });

  it('n’enregistre rien si le signal est déjà annulé', () => {
    const mc = fakeModelContext();
    Object.assign(document, { modelContext: mc });
    const controller = new AbortController();
    controller.abort();
    registerTools([tool('a')], controller.signal);
    expect(mc.registerTool).not.toHaveBeenCalled();
  });
});
