<script lang="ts">
  import FileDown from 'lucide-svelte/icons/file-down';
  import FileUp from 'lucide-svelte/icons/file-up';
  import MapIcon from 'lucide-svelte/icons/map';
  import ContextMenu, { type MenuEntry } from '../ContextMenu.svelte';

  interface Props {
    /** Import d'un fichier My Maps ; absent en lecture seule (seul l'export reste). */
    onImport?: () => void;
    onExport: () => void;
    /** Classe du bouton : `tool` dans l'encart du jour, `icon-btn` dans l'en-tête des idées. */
    buttonClass?: string;
    /** Taille de l'icône. */
    iconSize?: number;
  }

  let { onImport, onExport, buttonClass = 'icon-btn', iconSize = 16 }: Props = $props();

  /** Menu ouvert : position sous le bouton (coordonnées de l'écran, comme un clic droit). */
  let menu = $state<{ x: number; y: number } | null>(null);

  /**
   * Taille d'affichage (`zoom` CSS de `<html>`) : `getBoundingClientRect` donne des pixels CSS de
   * la page zoomée, le menu attend des pixels de l'écran (il redivise par le zoom).
   */
  function zoom() {
    const z = Number(document.documentElement.style.getPropertyValue('--zoom'));
    return z > 0 ? z : 1;
  }

  function open(event: MouseEvent) {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const z = zoom();
    menu = { x: rect.left * z, y: (rect.bottom + 4) * z };
  }

  const entries = $derived<MenuEntry[]>([
    ...(onImport
      ? [
          {
            kind: 'action' as const,
            label: 'Importer depuis Google My Maps…',
            icon: FileUp,
            run: onImport,
          },
        ]
      : []),
    { kind: 'action', label: 'Exporter vers Google My Maps…', icon: FileDown, run: onExport },
  ]);
</script>

<button
  type="button"
  class={buttonClass}
  aria-label="Google My Maps"
  title="Google My Maps : importer ou exporter"
  aria-haspopup="menu"
  aria-expanded={menu !== null}
  onclick={open}><MapIcon size={iconSize} aria-hidden="true" /></button
>
{#if menu}
  <ContextMenu
    x={menu.x}
    y={menu.y}
    label="Google My Maps"
    {entries}
    onClose={() => (menu = null)}
  />
{/if}
