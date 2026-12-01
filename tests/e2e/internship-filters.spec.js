import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

test('branch selector preserves legacy results and URL values', async ({ page }) => {
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });

  await page.goto('/#internships');
  const branchButton = page.locator('#filter-branch');
  await branchButton.click();
  await expect(page.locator('#filter-branch-listbox')).toBeVisible();
  await page.getByRole('option', { name: 'Computer Science & Engineering (CSE)' }).click();
  await page.getByRole('option', { name: 'Mechanical' }).click();
  await expect(page.locator('#internships-result-count')).toHaveText('Showing 3 of 21 internships');
  await expect(page).toHaveURL(/branch=computer-science-engineering%2Cmechanical/);
  await expect(branchButton).toHaveText(/2 selected/);
  await page.reload();
  await expect(page.locator('#internships-result-count')).toHaveText('Showing 3 of 21 internships');
  await expect(branchButton).toHaveText(/2 selected/);

  await branchButton.click();
  await page.locator('#filter-branch-control .multi-select-search').fill('cyber');
  await expect(page.locator('#filter-branch-listbox [role="option"]')).toHaveCount(1);
  await expect(page.getByRole('option', { name: 'Cybersecurity' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(branchButton).toHaveAttribute('aria-expanded', 'false');

  await page.locator('[data-clear-filter="branch"][data-filter-value="computer-science-engineering"]').click();
  await expect(page).toHaveURL(/branch=mechanical/);
  await expect(page.locator('#active-filter-chips [data-filter-value="computer-science-engineering"]')).toHaveCount(0);
  await page.locator('#filter-degree').selectOption('be-btech');
  await page.locator('#filter-state').selectOption('Karnataka');
  await expect(page.locator('#internships-result-count')).toHaveText('Showing 0 of 21 internships');
  await expect(page).toHaveURL(/branch=mechanical.*degree=be-btech.*state=Karnataka/);
  await expect(pageErrors).toEqual([]);
  await expect(consoleErrors).toEqual([]);
});

test('filter panel supports keyboard, contextual controls, active chips, and reset', async ({ page }) => {
  await page.goto('/#internships');
  const branchButton = page.locator('#filter-branch');
  await branchButton.focus();
  await branchButton.press('ArrowDown');
  await expect(branchButton).toHaveAttribute('aria-expanded', 'true');
  const options = page.locator('#filter-branch-listbox [role="option"]');
  await expect(options.first()).toBeFocused();
  await page.keyboard.press('End');
  await expect(options.last()).toBeFocused();
  await page.keyboard.press('Home');
  await expect(options.first()).toBeFocused();
  await page.keyboard.press('Space');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(branchButton).toHaveAttribute('aria-expanded', 'false');
  await expect(branchButton).toContainText('Computer Science & Engineering (CSE)');
  await branchButton.click();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(branchButton).toHaveAttribute('aria-expanded', 'false');
  await branchButton.click();
  await page.locator('#filter-branch-control [data-select-all]').click();
  await expect(branchButton).toContainText(/selected/);
  await page.locator('#filter-branch-control [data-clear-selection]').click();
  await expect(branchButton).toContainText('All branches');
  await expect(page).not.toHaveURL(/branch=/);
  await branchButton.click();
  await branchButton.click();
  await page.locator('#internships-page-title').click();
  await expect(branchButton).toHaveAttribute('aria-expanded', 'false');

  await page.locator('#filter-degree').selectOption('mba-pgdm');
  await expect(page.locator('#filter-branch-group')).toBeHidden();
  await expect(page.locator('#filter-specialization-group')).toBeVisible();
  await expect(page).not.toHaveURL(/branch=/);
  await page.locator('#filter-specialization').click();
  await page.locator('#filter-specialization-control .multi-select-search').fill('Finance');
  await page.getByRole('option', { name: 'Finance' }).click();
  await expect(page).toHaveURL(/specialization=finance/);
  await page.locator('#filter-degree').selectOption('be-btech');
  await expect(page.locator('#filter-specialization-group')).toBeHidden();
  await expect(page).not.toHaveURL(/specialization=/);
  await expect(branchButton).toBeVisible();

  await page.locator('#btn-more-filters').click();
  await expect(page.locator('#filter-more-content')).toBeVisible();
  await page.locator('#filter-field').selectOption('Software Engineering');
  await expect(page.locator('#more-filters-count')).toHaveText('1');
  await expect(page.getByRole('button', { name: 'Remove Field filter' })).toBeVisible();
  await page.locator('#filter-include-demo').check();
  await expect(page.locator('#more-filters-count')).toHaveText('2');
  await page.locator('#btn-clear-filters').click();
  await expect(page.locator('#internship-search-input')).toHaveValue('');
  await expect(page.locator('#filter-degree')).toHaveValue('all');
  await expect(branchButton).toContainText('All branches');
  await expect(page.locator('#filter-specialization')).toContainText('All MBA specializations');
  await expect(page.locator('#filter-include-demo')).not.toBeChecked();
  await expect(page.locator('#filter-more-content')).toBeHidden();
  await expect(page.locator('#active-filter-chips')).toBeEmpty();
  await expect(page).not.toHaveURL(/(?:q|field|degree|branch|specialization|demo)=/);
});

test('filter query is restored on browser back and forward', async ({ page }) => {
  await page.goto('/?branch=computer-science-engineering#internships');
  await expect(page.locator('#filter-branch')).toContainText('Computer Science & Engineering (CSE)');
  await page.goto('/?branch=mechanical#internships');
  await expect(page.locator('#filter-branch')).toContainText('Mechanical');
  await page.goBack();
  await expect(page).toHaveURL(/branch=computer-science-engineering/);
  await expect(page.locator('#filter-branch')).toContainText('Computer Science & Engineering (CSE)');
  await page.goForward();
  await expect(page).toHaveURL(/branch=mechanical/);
  await expect(page.locator('#filter-branch')).toContainText('Mechanical');
});

test('multi-select opens and closes with touch on mobile without horizontal overflow', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 900 },
    isMobile: true,
    hasTouch: true
  });
  const page = await context.newPage();
  try {
    await page.goto('/#internships');
    const branchButton = page.locator('#filter-branch');
    await branchButton.tap();
    const panel = page.locator('#filter-branch-control [data-multi-select-panel]');
    await expect(panel).toBeVisible();
    await expect(panel).toHaveCSS('position', 'fixed');
    await page.getByRole('option', { name: 'Computer Science & Engineering (CSE)' }).tap();
    await expect(branchButton).toContainText('Computer Science & Engineering (CSE)');
    await page.locator('#filter-branch-control [data-done]').tap();
    await expect(panel).toBeHidden();
    expect(await page.locator('html').evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(360);
  } finally {
    await context.close();
  }
});

test('capture filter panels at requested viewport sizes and themes', async ({ page }) => {
  const reportDirectory = resolve('reports', 'filters-after');
  await mkdir(reportDirectory, { recursive: true });

  for (const width of [360, 768, 1280, 1920]) {
    await page.setViewportSize({ width, height: 1400 });
    for (const theme of ['dark', 'light']) {
      await page.goto('/');
      await page.evaluate(value => localStorage.setItem('skillbridge_theme', JSON.stringify(value)), theme);
      await page.reload();
      await page.goto('/#internships');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(page.locator('#view-internships .filter-toolbar')).toBeVisible();
      await page.locator('#view-internships .filter-toolbar').screenshot({
        path: resolve(reportDirectory, `${theme}-${width}.png`)
      });
      expect(await page.locator('html').evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});
