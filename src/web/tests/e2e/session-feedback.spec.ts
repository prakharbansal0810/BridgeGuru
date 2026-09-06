import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import {
  E2E_INSTRUCTOR_EMAIL,
  E2E_INSTRUCTOR_NAME,
  E2E_LEARNER_EMAIL,
  E2E_LEARNER_NAME,
  E2E_PASSWORD,
} from "./global.setup";

const prisma = new PrismaClient();

async function login(page: Page, email: string): Promise<void> {
  await page.goto("/auth");
  await page.getByRole("button", { name: /Returning Sign in/ }).click();
  await page.getByLabel(/Email, phone, or child username/).fill(email);
  await page.getByLabel(/Password or PIN/).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: /Sign in/ }).last().click();
  await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible();
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1
  )).toBe(true);
}

test.beforeEach(async () => {
  await prisma.sessionFeedback.deleteMany();
  await prisma.session.deleteMany();
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("learner feedback reaches only the booked instructor dashboard", async ({ page }, testInfo) => {
  await login(page, E2E_LEARNER_EMAIL);
  await page.goto("/learner-dashboard");
  await expect(page.getByRole("heading", { name: "Your learning journey" })).toBeVisible();
  await expect(page.getByText(E2E_INSTRUCTOR_NAME).first()).toBeVisible();
  // The feedback form is progressive disclosure, not shown eagerly (see
  // feat(web): streamline learner dashboard feedback) — the learner opens it
  // for a specific session rather than it appearing unprompted on load.
  await page.getByRole("button", { name: "Give feedback" }).first().click();
  await expect(page.getByText("After this session")).toBeVisible();
  await expectNoHorizontalOverflow(page);

  const note = `Please revisit opening bids in the ${testInfo.project.name} lesson.`;
  await page.getByLabel("Overall session").selectOption("4");
  await page.getByLabel("Confidence after the class").selectOption("higher");
  await page.getByLabel("Teaching pace").selectOption("about_right");
  await page.getByLabel("Would you continue after this term?").selectOption("likely");
  await page.getByLabel(/Note for your instructor/).fill(note);
  await page.getByRole("button", { name: /Save feedback/ }).click();
  await expect(page.getByRole("heading", { name: "Your session feedback" })).toBeVisible();
  await expect(page.getByText("4/5")).toBeVisible();

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("heading", { name: "Continue your Bridge journey" })).toBeVisible();

  await login(page, E2E_INSTRUCTOR_EMAIL);
  await page.goto("/instructor-dashboard");
  await expect(page.getByRole("heading", { name: "Teaching workspace" })).toBeVisible();
  await expect(page.getByText(`Learner feedback · ${E2E_LEARNER_NAME}`)).toBeVisible();
  await expect(page.getByRole("heading", { name: "4/5 · more confident" })).toBeVisible();
  await expect(page.getByText(note)).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
