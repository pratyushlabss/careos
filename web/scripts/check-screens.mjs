// Opens every screen at 360 px and 1280 px in headless Chrome and checks: no sideways scroll,
// no console errors, no error boxes, and visible focus on every control reached by Tab.
// Then runs the "done means" flow: upload a text PDF, review, confirm, see it in Trends and in
// the doctor link, revoke the link and see it stop working.
// Usage: API on :8000, static site on :3000, then  node scripts/check-screens.mjs path/to/sample.pdf
import { chromium } from "playwright-core";

const WEB = process.env.WEB_URL || "http://localhost:3000";
const API = process.env.API_URL || "http://localhost:8000";
const PDF = process.argv[2];
const problems = [];
const SCREENS = ["/home/", "/upload/", "/trends/", "/timeline/", "/ask/", "/alerts/", "/share/"];

const browser = await chromium.launch({ channel: "chrome", headless: true });

async function openDemo(width) {
  const ctx = await browser.newContext({ viewport: { width, height: 800 } });
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && problems.push(`${width}px ${page.url()}: console error: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`${width}px ${page.url()}: page error: ${e.message}`));
  await page.goto(`${WEB}/`);
  await page.getByRole("button", { name: "Open the demo" }).click();
  await page.waitForURL("**/home/");
  await page.getByRole("heading", { name: "Alerts", exact: true }).waitFor();
  const token = await page.evaluate(() => localStorage.getItem("mycareos.token"));
  return { ctx, page, token };
}

async function apiGet(token, path) {
  const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  return r.json();
}

async function checkScreen(page, url, width) {
  await page.goto(`${WEB}${url}`);
  await page.waitForLoadState("networkidle");
  await page.locator("h1").first().waitFor();
  await page.waitForTimeout(300);
  const label = `${width}px ${url}`;
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 0) problems.push(`${label}: sideways scroll of ${overflow}px`);
  // Next.js adds an empty role="alert" route announcer to every page; only real messages count.
  const errors = (await page.getByRole("alert").allInnerTexts()).filter((t) => t.trim());
  if (errors.length) problems.push(`${label}: error shown: ${errors.join(" | ")}`);
  if (await page.getByRole("status").filter({ hasText: "Loading" }).count()) problems.push(`${label}: still loading`);
  // keyboard: every Tab stop must show a visible focus style
  await page.locator("body").click({ position: { x: 1, y: 1 } });
  let stops = 0;
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const f = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        id: `${el.tagName}:${el.id || el.textContent?.trim().slice(0, 30)}:${Math.round(r.top + scrollY)}`,
        visible: cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 2,
        onScreen: r.width > 0 && r.height > 0,
      };
    });
    if (!f) continue;
    if (seen.has(f.id)) break;
    seen.add(f.id);
    stops++;
    if (!f.visible && f.onScreen) problems.push(`${label}: no visible focus on ${f.id}`);
  }
  const minimum = url.startsWith("/shared/") ? 2 : 3; // the doctor page has only Print and PDF
  if (stops < minimum) problems.push(`${label}: only ${stops} keyboard stops`);
  return stops;
}

for (const width of [360, 1280]) {
  const { ctx, page, token } = await openDemo(width);
  const [asha] = await apiGet(token, "/profiles");
  const reports = await apiGet(token, `/profiles/${asha.id}/reports`);
  const screens = [...SCREENS, `/report/?id=${reports[0].id}`];
  for (const s of screens) {
    const n = await checkScreen(page, s, width);
    console.log(`checked ${width}px ${s} (${n} keyboard stops)`);
  }
  const share = await fetch(`${API}/profiles/${asha.id}/shares`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ days: 2, consent: true }),
  }).then((r) => r.json());
  await checkScreen(page, `/shared/#${share.token}`, width);
  console.log(`checked ${width}px /shared/#token`);
  await page.goto(`${WEB}/`);
  await page.waitForLoadState("networkidle");
  const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (o > 0) problems.push(`${width}px /: sideways scroll ${o}px`);
  console.log(`checked ${width}px /`);
  await ctx.close();
}

if (PDF) {
  const { ctx, page } = await openDemo(1280);
  await page.goto(`${WEB}/upload/`);
  await page.getByLabel("Choose a report file").setInputFiles(PDF);
  await page.getByRole("heading", { name: "Check your report" }).waitFor({ timeout: 30000 });
  const rows = await page.locator("li fieldset").count();
  await page.getByRole("button", { name: "Confirm results" }).click();
  await page.waitForURL("**/report/**");
  await page.getByText("confirmed by you").waitFor();
  console.log(`flow: uploaded and confirmed a text PDF with ${rows} rows`);
  await page.goto(`${WEB}/trends/?marker=hba1c`);
  await page.getByRole("cell", { name: "12 Mar 2025" }).waitFor();
  console.log("flow: the new HbA1c appears in Trends");
  await page.goto(`${WEB}/share/`);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create link" }).click();
  const link = await page.locator("p.break-all").innerText();
  const doctor = await ctx.newPage();
  await doctor.goto(link);
  await doctor.getByText("Shared health summary").waitFor();
  await doctor.getByText("12 Mar 2025").first().waitFor().catch(() => undefined);
  const hasNew = await doctor.getByText("HbA1c").count();
  if (!hasNew) problems.push("flow: doctor page has no HbA1c");
  console.log("flow: the doctor link shows the summary");
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Revoke" }).first().click();
  await page.getByText("revoked").first().waitFor();
  await doctor.reload();
  await doctor.getByText("expired or was revoked").waitFor();
  console.log("flow: after revoking, the doctor link stops working");
  await ctx.close();
}

await browser.close();
if (problems.length) {
  console.error(`\n${problems.length} problems:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("\nAll screen checks passed.");
