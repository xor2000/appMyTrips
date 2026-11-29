import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ImportMyMapsDialog from './ImportMyMapsDialog.svelte';

const CSV = [
  'WKT,nom,description',
  '"POINT (4.3424 50.8464)",Astérix et Obélix,',
  '"POINT (4.3456 50.8376)",Boule et Bill,{{http://example.test/boule.jpg|200}}',
  '"LINESTRING (4.3 50.8, 4.4 50.9)",Trajet,',
].join('\n');

function setup(overrides: Record<string, unknown> = {}) {
  const props = {
    groups: [
      { id: 'g1', name: 'À trier' },
      { id: 'g2', name: 'Musées' },
    ],
    onImport: vi.fn().mockResolvedValue(undefined),
    onClose: vi.fn(),
    ...overrides,
  };
  render(ImportMyMapsDialog, { props });
  return props;
}

async function chooseFile(name: string, content: string) {
  const input = screen.getByLabelText(/Fichier exporté/) as HTMLInputElement;
  const file = new File([content], name, { type: 'text/plain' });
  await fireEvent.change(input, { target: { files: [file] } });
}

const importButton = () => screen.getByRole('button', { name: /^Importer$/ });

describe('ImportMyMapsDialog', () => {
  it('fenêtre d’import : choix du fichier, « Importer » inactif tant qu’aucun fichier n’est lu', () => {
    setup();
    expect(screen.getByRole('dialog', { name: 'Importer depuis Google My Maps' })).toBeTruthy();
    const input = screen.getByLabelText(/Fichier exporté/) as HTMLInputElement;
    expect(input.type).toBe('file');
    expect(input.accept).toContain('.csv');
    expect(input.accept).toContain('.kml');
    expect((importButton() as HTMLButtonElement).disabled).toBe(true);
  });

  it('fichier lu : nombre de lieux et d’éléments ignorés ; nouveau dossier nommé d’après le fichier', async () => {
    const props = setup();
    await chooseFile('Bruxelles- Parcours BD.csv', CSV);
    expect(await screen.findByText(/2 lieux trouvés/)).toBeTruthy();
    expect(screen.getByText(/1 élément ignoré/)).toBeTruthy();
    const destination = screen.getByLabelText('Importer dans') as HTMLSelectElement;
    expect([...destination.options].map((o) => o.textContent?.trim())).toEqual([
      'Un nouveau dossier',
      'Les idées, sans dossier',
      'Dossier « À trier »',
      'Dossier « Musées »',
    ]);
    expect((screen.getByLabelText('Nom du nouveau dossier') as HTMLInputElement).value).toBe(
      'Bruxelles- Parcours BD',
    );
    await fireEvent.click(importButton());
    await waitFor(() => expect(props.onImport).toHaveBeenCalled());
    expect(props.onImport).toHaveBeenCalledWith({
      newGroup: { name: 'Bruxelles- Parcours BD' },
      places: [
        { name: 'Astérix et Obélix', lat: 50.8464, lng: 4.3424, notes: '' },
        {
          name: 'Boule et Bill',
          lat: 50.8376,
          lng: 4.3456,
          notes: 'http://example.test/boule.jpg',
        },
      ],
    });
  });

  it('dans un dossier d’idées existant, ou sans dossier', async () => {
    const props = setup();
    await chooseFile('calque.csv', CSV);
    await screen.findByText(/2 lieux trouvés/);
    const destination = screen.getByLabelText('Importer dans');
    await fireEvent.change(destination, { target: { value: 'g2' } });
    expect(screen.queryByLabelText('Nom du nouveau dossier')).toBeNull();
    await fireEvent.click(importButton());
    await waitFor(() => expect(props.onImport).toHaveBeenCalledTimes(1));
    expect(props.onImport.mock.calls[0]![0]).toMatchObject({ parentId: 'g2' });

    await fireEvent.change(destination, { target: { value: 'root' } });
    await fireEvent.click(importButton());
    await waitFor(() => expect(props.onImport).toHaveBeenCalledTimes(2));
    expect(props.onImport.mock.calls[1]![0]).toMatchObject({ parentId: null });
    expect(props.onImport.mock.calls[1]![0].newGroup).toBeUndefined();
  });

  it('import dans un jour : sous-titre et choix du jour, dayId envoyé', async () => {
    const props = setup({
      day: { id: 'd2', label: 'samedi 11 juillet' },
      groups: [{ id: 'g9', name: 'Matin' }],
    });
    expect(screen.getByText(/ajoutés à la fin de samedi 11 juillet/)).toBeTruthy();
    await chooseFile('calque.csv', CSV);
    await screen.findByText(/2 lieux trouvés/);
    const destination = screen.getByLabelText('Importer dans') as HTMLSelectElement;
    expect([...destination.options].map((o) => o.textContent?.trim())).toEqual([
      'Un nouveau dossier',
      'Le jour, sans dossier',
      'Dossier « Matin »',
    ]);
    await fireEvent.change(destination, { target: { value: 'root' } });
    await fireEvent.click(importButton());
    await waitFor(() => expect(props.onImport).toHaveBeenCalledTimes(1));
    expect(props.onImport.mock.calls[0]![0]).toMatchObject({ dayId: 'd2', parentId: null });

    await fireEvent.change(destination, { target: { value: 'new' } });
    await fireEvent.click(importButton());
    await waitFor(() => expect(props.onImport).toHaveBeenCalledTimes(2));
    expect(props.onImport.mock.calls[1]![0]).toMatchObject({
      dayId: 'd2',
      newGroup: { name: 'calque' },
    });
  });

  it('nouveau dossier sans nom : message, rien n’est importé', async () => {
    const props = setup();
    await chooseFile('calque.csv', CSV);
    await screen.findByText(/2 lieux trouvés/);
    await fireEvent.input(screen.getByLabelText('Nom du nouveau dossier'), {
      target: { value: '  ' },
    });
    await fireEvent.click(importButton());
    expect(screen.getByRole('alert').textContent).toMatch(/nom/i);
    expect(props.onImport).not.toHaveBeenCalled();
  });

  it('fichier illisible ou KMZ : message explicite, « Importer » reste inactif', async () => {
    setup();
    await chooseFile('notes.csv', 'nom,description\nA,B\n');
    expect((await screen.findByRole('alert')).textContent).toMatch(/coordonnées/);
    expect((importButton() as HTMLButtonElement).disabled).toBe(true);

    await chooseFile('carte.kmz', 'PK\u0003\u0004');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/KML/));
    expect((importButton() as HTMLButtonElement).disabled).toBe(true);
  });

  it('fichier trop gros (plus de 10 Mo) : refusé sans être lu', async () => {
    setup();
    const input = screen.getByLabelText(/Fichier exporté/) as HTMLInputElement;
    const file = new File(['x'], 'enorme.csv');
    Object.defineProperty(file, 'size', { value: 11 * 1024 * 1024 });
    const text = vi.spyOn(file, 'text');
    await fireEvent.change(input, { target: { files: [file] } });
    expect((await screen.findByRole('alert')).textContent).toMatch(/10 Mo/);
    expect(text).not.toHaveBeenCalled();
    expect((importButton() as HTMLButtonElement).disabled).toBe(true);
  });

  it('échec de l’enregistrement : message dans la fenêtre', async () => {
    setup({ onImport: vi.fn().mockRejectedValue(new Error('Hors ligne')) });
    await chooseFile('calque.csv', CSV);
    await screen.findByText(/2 lieux trouvés/);
    await fireEvent.click(importButton());
    expect((await screen.findByRole('alert')).textContent).toBe('Hors ligne');
  });
});
