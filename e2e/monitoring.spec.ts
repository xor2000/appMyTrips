import { expect, test } from '@playwright/test';

test('suivi : la visite est envoyée sans le jeton de l’adresse, l’erreur une seule fois', async ({
  page,
}) => {
  const sent: { url: string; body: string }[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/monitoring/')) sent.push({ url: r.url(), body: r.postData() ?? '' });
  });
  const answer = page.waitForResponse('**/api/monitoring/view');
  await page.goto('/reinitialisation/jeton-secret');
  expect((await answer).status()).toBe(204);
  expect(JSON.parse(sent[0]!.body).route).toBe('/reinitialisation/:token');

  const error = page.waitForResponse('**/api/monitoring/error');
  await page.evaluate(() => {
    for (let i = 0; i < 2; i++) {
      setTimeout(() => {
        throw new Error('erreur volontaire');
      });
    }
  });
  expect((await error).status()).toBe(204);
  expect(sent.filter((s) => s.url.endsWith('/error'))).toHaveLength(1);
  expect(JSON.stringify(sent)).not.toContain('jeton-secret');
});
