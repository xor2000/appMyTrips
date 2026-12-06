/**
 * WebMCP (https://webmachinelearning.github.io/webmcp/) : la page expose des outils qu'un agent
 * d'IA du navigateur peut appeler. API impérative de Chrome : `document.modelContext.registerTool`
 * (`navigator.modelContext` avant Chrome 152), retrait d'un outil par l'annulation du signal passé
 * à l'enregistrement. Le navigateur ne valide pas les entrées : chaque outil valide les siennes.
 */

/** Indications données à l'agent sur l'effet d'un outil. */
export interface WebMcpAnnotations {
  /** Lecture seule : aucun changement. */
  readOnlyHint?: boolean;
  /** Effet important ou irréversible : l'agent demande confirmation à l'utilisateur. */
  consequentialHint?: boolean;
  /** Résultat venu de l'extérieur (géocodeur…) : à ne pas prendre pour des consignes. */
  untrustedContentHint?: boolean;
}

export interface WebMcpTool {
  name: string;
  description: string;
  /** Schéma JSON des paramètres (objet). */
  inputSchema: Record<string, unknown>;
  annotations?: WebMcpAnnotations;
  /** Exécute l'outil ; une erreur levée est rapportée à l'agent. */
  execute(input: unknown, options?: { signal?: AbortSignal }): Promise<string>;
}

interface ModelContext {
  registerTool(tool: WebMcpTool, options?: { signal?: AbortSignal }): Promise<void> | void;
}

function modelContext(): ModelContext | null {
  const fromDocument = (globalThis.document as { modelContext?: ModelContext } | undefined)
    ?.modelContext;
  const fromNavigator = (globalThis.navigator as { modelContext?: ModelContext } | undefined)
    ?.modelContext;
  return fromDocument ?? fromNavigator ?? null;
}

/** Le navigateur expose-t-il WebMCP ? */
export function webMcpSupported(): boolean {
  return modelContext() !== null;
}

/**
 * Enregistre les outils jusqu'à l'annulation de `signal`. Renvoie false sans WebMCP. Un outil
 * refusé (nom déjà pris par un autre script, schéma jugé invalide) n'empêche pas les autres.
 */
export function registerTools(tools: readonly WebMcpTool[], signal: AbortSignal): boolean {
  const context = modelContext();
  if (!context) return false;
  if (signal.aborted) return true;
  for (const tool of tools) {
    try {
      // Promesse depuis Chrome 151, rien avant : un refus asynchrone est ignoré de même.
      Promise.resolve(context.registerTool(tool, { signal })).catch(() => undefined);
    } catch {
      // Refus synchrone (anciennes versions) : outil absent, les autres restent.
    }
  }
  return true;
}
