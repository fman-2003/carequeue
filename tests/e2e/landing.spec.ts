import { expect, test, type Page } from "@playwright/test";

/*
 * The public pages: menu links jump to places on the home page (on wide
 * screens and phones), and the main button takes turns between patient,
 * doctor and clinic owner, each opening sign-up with that role chosen.
 */

// Firefox and WebKit are slow to hydrate under `next dev`, and a page's
// first visit compiles it, so page changes get more time than the default.
test.beforeEach(({ browserName }) => test.slow(browserName !== "chromium"));
const PAGE_CHANGE = { timeout: 30_000 };

/**
 * Opens a page and waits until React has taken it over (hydrated). A link
 * clicked before that can be lost under a busy dev server. React marks each
 * element it has taken over with a "__reactFiber..." key.
 */
async function visit(page: Page, path: string) {
  await page.goto(path);
  await page.waitForFunction(() => {
    const link = document.querySelector("header a");
    return !!link && Object.keys(link).some((key) => key.startsWith("__reactFiber"));
  });
}

/** Scrolling up a little brings back the top bar, which hides while reading down. */
async function showTopBar(page: Page) {
  await page.evaluate(() => window.scrollBy({ top: -150, behavior: "instant" }));
  // Wait until it has (nearly) slid back in, so a click lands on the link.
  await expect
    .poll(() => page.locator("header").first().evaluate((el) => el.getBoundingClientRect().top), { timeout: 10_000 })
    .toBeGreaterThan(-10);
}

/** Clicks a menu link: in the top bar on wide screens, in the side menu on phones. */
async function clickMenuLink(page: Page, name: string) {
  await showTopBar(page);
  const openMenu = page.getByRole("button", { name: "Open menu" });
  if (await openMenu.isVisible()) {
    await openMenu.click();
    await page.getByRole("dialog").getByRole("link", { name }).click();
  } else {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name }).click();
  }
}

/**
 * The section has reached the top of the screen, just under the top bar,
 * and the page has stopped moving. Retried, because the page scrolls
 * smoothly (up or down) to get there.
 */
async function expectScrolledTo(page: Page, id: string) {
  // A link from another page loads the whole home page; let it finish.
  await page.waitForLoadState("load");
  const top = () => page.locator(`#${id}`).evaluate((el) => Math.round(el.getBoundingClientRect().top));
  await expect(async () => {
    const first = await top();
    await page.waitForTimeout(150);
    const settled = await top();
    expect(settled).toBe(first);
    expect(settled).toBeGreaterThan(-10);
    expect(settled).toBeLessThan(160);
  }).toPass({ timeout: 10_000 });
}

test.describe("landing page links", () => {
  test("a menu link replaces the place in the URL and scrolls to it", async ({ page }) => {
    await visit(page, "/");

    await clickMenuLink(page, "How it works");
    await expect(page).toHaveURL(/\/#how-it-works$/);
    await expectScrolledTo(page, "how-it-works");

    // The bug: the second link stacked up as /#how-it-works#why.
    await clickMenuLink(page, "Why CareQueue");
    await expect(page).toHaveURL(/\/#why$/);
    await expectScrolledTo(page, "why");

    await clickMenuLink(page, "By the numbers");
    await expect(page).toHaveURL(/\/#numbers$/);
    await expectScrolledTo(page, "numbers");
  });

  test("a link from another page lands on the place", async ({ page }) => {
    await visit(page, "/product");
    await clickMenuLink(page, "How it works");
    await expect(page).toHaveURL(/\/#how-it-works$/, PAGE_CHANGE);
    await expectScrolledTo(page, "how-it-works");
  });

  test("a URL with a place in it opens there", async ({ page }) => {
    await visit(page, "/#numbers");
    await expectScrolledTo(page, "numbers");
  });

  test("sign in opens the login page", async ({ page }) => {
    await visit(page, "/");
    await clickMenuLink(page, "Sign in");
    await expect(page).toHaveURL(/\/login$/, PAGE_CHANGE);
  });
});

test.describe("main button", () => {
  test("takes turns between the three kinds of user", async ({ page }) => {
    await page.goto("/");
    const hero = page.locator('section[aria-labelledby="hero-title"]');
    await expect(hero.getByRole("link", { name: "Book an appointment" })).toHaveAttribute("href", "/signup?role=patient");
    // A turn every few seconds, once the page has hydrated.
    await expect(hero.getByRole("link", { name: "Join as a doctor" })).toHaveAttribute("href", "/signup?role=doctor", { timeout: 15_000 });
    await expect(hero.getByRole("link", { name: "Register your clinic" })).toHaveAttribute("href", "/signup?role=admin", { timeout: 10_000 });
  });

  test("sign-up starts on the role from the link, and only a real one", async ({ page }) => {
    await page.goto("/signup?role=doctor");
    await expect(page.getByRole("radio", { name: "Doctor" })).toBeChecked();

    await page.goto("/signup?role=superuser");
    await expect(page.getByRole("radio", { name: "Patient" })).toBeChecked();
  });
});
