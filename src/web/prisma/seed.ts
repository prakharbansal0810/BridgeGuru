// Ports the demo data already shipped in src/frontend/screens/shared/data.js
// (REGIONS_DEFAULT / REG_FEE_DEFAULT / FEE_SEEKER_DEFAULT, and the original
// INSTRUCTORS/HOSTS mock arrays) so the app is never empty on a fresh
// install — there's a real directory to browse, a real pending application
// to approve, and real earnings to look at, without anyone having to click
// through every registration flow by hand first.
//
// Everything below the region/fee/admin section is marked `isDemo: true`
// (see the User model's comment in schema.prisma) specifically so it's
// identifiable and removable later: before a real deployment, run
//   DELETE FROM users WHERE is_demo = true;
// and every demo instructor/host/learner/seeker, their profiles, bookings,
// and payments go with them (cascades — see the schema's onDelete rules).
// Regions/fees and the admin account are NOT marked demo — those are real
// reference data and a real login this project needs regardless of
// environment, not sample content to clean up.
//
// Idempotent: re-running `npm run prisma:seed` against a database that
// already has this data updates it in place rather than erroring or
// duplicating (upsert throughout, keyed on email).
//
// Every seeded email below uses the fixed, brand-agnostic @demo.local — not
// the product name. A previous version keyed these off the product's own
// name (@demo.bridgeos.local, later @demo.bridgeguru.local) and a rename
// silently broke every seeded login: the upsert key is the email itself,
// so a renamed seed script doesn't retroactively update rows already in a
// live database, and login then fails to find a matching user. Keeping
// this domain fixed means a future rebrand never touches it again.
import path from "path";
import dotenv from "dotenv";
// Stage B: @prisma/client's env autoload only looks for a file literally
// named .env, but this project follows Next.js convention and keeps real
// config in .env.local — so unlike the old Express backend (which had a
// plain .env for this to find), a standalone `ts-node` run of this script
// (outside `next dev`/`next build`, which load .env.local themselves) needs
// it loaded explicitly, before PrismaClient is constructed below.
dotenv.config({ path: path.resolve(__dirname, "../.env.local") });

import { PrismaClient, Prisma } from "@prisma/client";
import { hashCredential } from "../lib/server/identity/password";
import { BRAND_NAME } from "../lib/brand";

const prisma = new PrismaClient();

// Every demo account (instructor, host, learner, seeker) shares this
// password so a reviewer can sign in as any of them without hunting
// through this file — printed at the end of seeding too, not just left in
// source. Never used for the admin account, which keeps its own separate
// dev-only password (see below) since that one grants real admin rights.
const DEMO_PASSWORD = "demopass123";

// `currency` is the ISO 4217 code money is actually charged in — `sym` is
// only a display glyph. Today just the INR row routes to the real Razorpay
// provider; every other region stays on the mock until that account has
// international payments enabled (ADR-003).
const REGIONS = [
  { code: "IN", name: "India", sym: "₹", currency: "INR", tz: 5.5 },
  { code: "SG", name: "Singapore", sym: "S$", currency: "SGD", tz: 8 },
  { code: "GB", name: "UK & Europe", sym: "£", currency: "GBP", tz: 0 },
  { code: "US", name: "US & rest", sym: "US$", currency: "USD", tz: -5 },
  { code: "AU", name: "Australia", sym: "A$", currency: "AUD", tz: 11 },
  { code: "AE", name: "UAE", sym: "AED", currency: "AED", tz: 4 },
  { code: "FR", name: "France", sym: "€", currency: "EUR", tz: 1 },
  { code: "PL", name: "Poland", sym: "zł", currency: "PLN", tz: 1 },
  { code: "CN", name: "China", sym: "¥", currency: "CNY", tz: 8 },
];

const REG_FEE: Record<string, number> = { IN: 500, SG: 13, GB: 8, US: 11, AU: 14, AE: 38, FR: 6, PL: 24, CN: 43 };
const FEE_SEEKER: Record<string, number> = { IN: 250, SG: 7, GB: 4, US: 6, AU: 7, AE: 19, FR: 3, PL: 12, CN: 21 };

interface DemoInstructor {
  email: string;
  name: string;
  city: string;
  country: string; // region code matching `city` — see InstructorProfile.country's schema comment
  timezone: string;
  languages: string;
  credential: string;
  bio: string;
  levels: string[];
  alsoPartner: boolean;
  modes: string[]; // "online" | "inperson"
  offlineLocations: string[];
  taught: number;
  finished: number;
  playing: number;
  years: number;
  slots: { day: string; start: number; end: number; fmt: string; cap: number; enrolled: number }[];
  rates: { region: string; one: number; grp: number }[];
  verified: boolean; // false → seeded as a pending VerificationApplication instead of a live profile
}

// Ported from the original prototype's INSTRUCTORS mock array (see git
// history of src/frontend/screens/shared/data.js) — same people, same
// bios, same schedules, now real rows instead of a hardcoded JS array.
const DEMO_INSTRUCTORS: DemoInstructor[] = [
  {
    email: "arun.padhye@demo.local",
    name: "Arun Padhye",
    city: "Pune",
    country: "IN",
    timezone: "IST",
    languages: "English, Marathi",
    credential: "BFI 640 master points",
    bio: "I teach the way I wish I had been taught: slowly at the start, then all at once. Two of my six learners had never held a hand of cards before they started.",
    levels: ["beginner"],
    alsoPartner: false,
    modes: ["online", "inperson"],
    offlineLocations: ["Pune — Deccan Gymkhana Bridge Room"],
    taught: 6,
    finished: 5,
    playing: 3,
    years: 9,
    slots: [
      { day: "Mon", start: 19, end: 21, fmt: "group", cap: 6, enrolled: 0 },
      { day: "Wed", start: 19, end: 21, fmt: "group", cap: 6, enrolled: 0 },
      { day: "Fri", start: 19, end: 20, fmt: "1to1", cap: 1, enrolled: 0 },
      { day: "Sun", start: 10, end: 12, fmt: "group", cap: 6, enrolled: 0 },
    ],
    rates: [
      { region: "IN", one: 900, grp: 450 },
      { region: "SG", one: 24, grp: 12 },
      { region: "GB", one: 16, grp: 8 },
      { region: "US", one: 20, grp: 10 },
    ],
    verified: true,
  },
  {
    email: "david.okonkwo@demo.local",
    name: "David Okonkwo",
    city: "London",
    country: "GB",
    timezone: "GMT",
    languages: "English",
    credential: "EBU 2,100 master points",
    bio: "Twenty years of club teaching and a low tolerance for jargon. I take Indian learners in their evening, which is my afternoon.",
    levels: ["beginner", "improver"],
    alsoPartner: false,
    modes: ["online"],
    offlineLocations: [],
    taught: 54,
    finished: 47,
    playing: 29,
    years: 22,
    slots: [
      { day: "Mon", start: 14, end: 15, fmt: "1to1", cap: 1, enrolled: 0 },
      { day: "Wed", start: 14, end: 15, fmt: "1to1", cap: 1, enrolled: 0 },
      { day: "Fri", start: 14, end: 15, fmt: "1to1", cap: 1, enrolled: 0 },
    ],
    rates: [
      { region: "IN", one: 1400, grp: 0 },
      { region: "SG", one: 34, grp: 0 },
      { region: "GB", one: 28, grp: 0 },
      { region: "US", one: 36, grp: 0 },
    ],
    verified: true,
  },
  {
    email: "farida.contractor@demo.local",
    name: "Farida Contractor",
    city: "Mumbai",
    country: "IN",
    timezone: "IST",
    languages: "English, Gujarati, Hindi",
    credential: "BFI 810 master points",
    bio: "I only teach children, every day of the working week, and only in small groups. A twelve-year-old learns Bridge from other twelve-year-olds far faster than from me.",
    levels: ["beginner"],
    alsoPartner: false,
    modes: ["online", "inperson"],
    offlineLocations: ["Mumbai — Otters Club, Bandra"],
    taught: 71,
    finished: 64,
    playing: 38,
    years: 17,
    slots: [
      { day: "Mon", start: 16, end: 18, fmt: "group", cap: 8, enrolled: 0 },
      { day: "Tue", start: 16, end: 18, fmt: "group", cap: 8, enrolled: 0 },
      { day: "Wed", start: 16, end: 18, fmt: "group", cap: 8, enrolled: 0 },
      { day: "Thu", start: 16, end: 18, fmt: "group", cap: 8, enrolled: 0 },
    ],
    rates: [
      { region: "IN", one: 0, grp: 550 },
      { region: "SG", one: 0, grp: 14 },
      { region: "GB", one: 0, grp: 9 },
      { region: "US", one: 0, grp: 12 },
    ],
    verified: true,
  },
  {
    email: "meera.subramanian@demo.local",
    name: "Meera Subramanian",
    city: "Chennai",
    country: "IN",
    timezone: "IST",
    languages: "English, Tamil",
    credential: "BFI 1,480 master points",
    bio: "Bridge is my full-time work — I teach most days. I start people on real hands in the first session, not on theory.",
    levels: ["beginner", "improver"],
    alsoPartner: false,
    modes: ["online"],
    offlineLocations: [],
    taught: 38,
    finished: 33,
    playing: 21,
    years: 14,
    slots: [
      { day: "Mon", start: 18, end: 20, fmt: "group", cap: 8, enrolled: 0 },
      { day: "Wed", start: 10, end: 11, fmt: "1to1", cap: 1, enrolled: 0 },
      { day: "Sat", start: 10, end: 13, fmt: "group", cap: 4, enrolled: 0 },
    ],
    rates: [
      { region: "IN", one: 1200, grp: 600 },
      { region: "SG", one: 30, grp: 15 },
      { region: "GB", one: 20, grp: 10 },
      { region: "US", one: 26, grp: 13 },
    ],
    verified: true,
  },
  {
    email: "rukmini.menon@demo.local",
    name: "Rukmini Menon",
    city: "Bengaluru",
    country: "IN",
    timezone: "IST",
    languages: "English, Malayalam",
    credential: "ACBL 1,240 master points",
    bio: "I work with pairs who already play and want to stop losing the same board twice. Three of my pairs have placed at BFI regionals.",
    levels: ["improver", "competitive"],
    // Also seeded as a demo host below (same email) — real data for the
    // alsoInstructor/alsoHost cross-badge, not just this self-reported
    // flag (which the badge no longer trusts alone — see
    // lib/server/marketplace/{instructorService,hostService}.ts's
    // alsoHost/alsoInstructor fields).
    alsoPartner: true,
    modes: ["online"],
    offlineLocations: [],
    taught: 29,
    finished: 27,
    playing: 24,
    years: 26,
    slots: [
      { day: "Fri", start: 19, end: 21, fmt: "1to1", cap: 1, enrolled: 0 },
      { day: "Sat", start: 15, end: 17, fmt: "1to1", cap: 1, enrolled: 0 },
    ],
    rates: [
      { region: "IN", one: 2000, grp: 0 },
      { region: "SG", one: 48, grp: 0 },
      { region: "GB", one: 32, grp: 0 },
    ],
    verified: true,
  },
  {
    email: "sandeep.kulkarni@demo.local",
    name: "Sandeep Kulkarni",
    city: "Mumbai",
    country: "IN",
    timezone: "IST",
    languages: "English, Marathi, Hindi",
    credential: "",
    bio: "I have run the Tuesday beginners evening at my club for six years and taught roughly forty people there. Currently being checked by a person here.",
    levels: ["beginner", "improver"],
    alsoPartner: false,
    modes: ["online"],
    offlineLocations: [],
    taught: 0,
    finished: 0,
    playing: 0,
    years: 11,
    slots: [
      { day: "Tue", start: 19, end: 21, fmt: "group", cap: 4, enrolled: 0 },
      { day: "Sat", start: 10, end: 12, fmt: "1to1", cap: 1, enrolled: 0 },
    ],
    rates: [{ region: "IN", one: 1200, grp: 600 }],
    verified: false, // seeded as PENDING — populates the admin verification queue for real
  },
];

interface DemoHost {
  email: string;
  name: string;
  city: string;
  country: string; // region code matching `city` — see HostProfile.country's schema comment
  timezone: string;
  credential: string;
  bio: string;
  standard: string;
  system: string;
  modes: string[];
  slots: { day: string; start: number; end: number; cap: number; enrolled: number }[];
  rates: { region: string; fee: number }[];
  verified: boolean;
}

const DEMO_HOSTS: DemoHost[] = [
  {
    email: "anjali.desai@demo.local",
    name: "Anjali Desai",
    city: "Mumbai",
    country: "IN",
    timezone: "IST",
    credential: "BFI 1,150 master points",
    bio: "Looking for one partner for the BFI Nationals in November and the two regionals before it. Steady rather than flashy.",
    standard: "competitive",
    system: "Precision, Italian carding",
    modes: ["inperson", "online"],
    slots: [
      { day: "Sat", start: 16, end: 18, cap: 1, enrolled: 0 },
      { day: "Sun", start: 10, end: 12, cap: 1, enrolled: 0 },
      { day: "Wed", start: 19, end: 21, cap: 1, enrolled: 0 },
    ],
    rates: [
      { region: "IN", fee: 600 },
      { region: "SG", fee: 16 },
      { region: "GB", fee: 11 },
    ],
    verified: true,
  },
  {
    email: "priya.raman@demo.local",
    name: "Priya Raman",
    city: "Chennai",
    country: "IN",
    timezone: "IST",
    credential: "BFI 2,100 master points",
    bio: "I teach during the week and play on Thursdays. Would like a partner who treats a club night as practice.",
    standard: "competitive",
    system: "2/1 Game Force, Lavinthal",
    modes: ["inperson"],
    slots: [
      { day: "Thu", start: 19, end: 21, cap: 1, enrolled: 0 },
      { day: "Sat", start: 15, end: 17, cap: 1, enrolled: 0 },
    ],
    rates: [
      { region: "IN", fee: 800 },
      { region: "SG", fee: 22 },
    ],
    verified: true,
  },
  {
    email: "tan.weiming@demo.local",
    name: "Tan Wei Ming",
    city: "Singapore",
    country: "SG",
    timezone: "SGT",
    credential: "WBF registered",
    bio: "Online only, twice a week, same time each week. Rebuilding after a long gap.",
    standard: "improver",
    system: "SAYC, standard signals",
    modes: ["online"],
    slots: [
      { day: "Mon", start: 20, end: 21, cap: 1, enrolled: 0 },
      { day: "Thu", start: 20, end: 21, cap: 1, enrolled: 0 },
    ],
    rates: [
      { region: "SG", fee: 18 },
      { region: "IN", fee: 550 },
    ],
    verified: true,
  },
  {
    email: "vikram.rao@demo.local",
    name: "Vikram Rao",
    city: "Bengaluru",
    country: "IN",
    timezone: "IST",
    credential: "ACBL 480 master points",
    bio: "Steady rather than flashy. Want the same pairs event every fortnight for a year. Currently being checked by a person here.",
    standard: "improver",
    system: "2/1 Game Force, Bergen raises, standard carding",
    modes: ["inperson", "online"],
    slots: [
      { day: "Tue", start: 19, end: 20, cap: 1, enrolled: 0 },
      { day: "Sun", start: 16, end: 17, cap: 1, enrolled: 0 },
    ],
    rates: [{ region: "IN", fee: 400 }],
    verified: false, // pending — second entry in the admin queue
  },
  {
    // Same email as the demo instructor above — one person, two live
    // profiles. Real data for the alsoInstructor/alsoHost cross-badge
    // (see lib/server/marketplace/{instructorService,hostService}.ts's
    // alsoHost/alsoInstructor fields), not just a self-reported
    // flag with nothing behind it.
    email: "rukmini.menon@demo.local",
    name: "Rukmini Menon",
    city: "Bengaluru",
    country: "IN",
    timezone: "IST",
    credential: "ACBL 1,240 master points",
    bio: "I also play — looking for a regular partner for weekend club sessions between teaching slots.",
    standard: "competitive",
    system: "2/1 Game Force",
    modes: ["online", "inperson"],
    slots: [{ day: "Sun", start: 11, end: 13, cap: 1, enrolled: 0 }],
    rates: [{ region: "IN", fee: 500 }],
    verified: true,
  },
];

/**
 * Creates (or finds) a demo user, then upserts the given role grant onto
 * them — idempotent on email, and safe to call more than once for the same
 * email with a *different* role (see Rukmini Menon below, seeded as both
 * an instructor and a host to demonstrate the alsoInstructs/alsoPartner
 * cross-badge on real data). The role grant is upserted separately from
 * the user row, not nested in `create`, specifically so a second call
 * against an already-existing user still grants the new role — a nested
 * `roles: { create: { role } } }` only ever fires on the `create` branch
 * and would silently no-op the second role otherwise.
 */
async function upsertDemoUser(email: string, displayName: string, role: "learner" | "instructor" | "host" | "seeker") {
  const credentialHash = await hashCredential(DEMO_PASSWORD);
  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      displayName,
      credentialHash,
      isDemo: true,
      emailVerifiedAt: new Date(), // demo accounts start pre-verified — nobody's inbox to click a link in
    },
  });
  await prisma.roleGrant.upsert({
    where: { userId_role: { userId: user.id, role } },
    update: {},
    create: { userId: user.id, role },
  });
  return user;
}

async function seedInstructors() {
  // Total count of designed-pending demo instructors, not "created this
  // run" — the loop below skips re-creating an application that already
  // exists (idempotency), which would otherwise make a second `npm run
  // prisma:seed` misreport "0 pending" even though one genuinely still is.
  const pendingCount = DEMO_INSTRUCTORS.filter((x) => !x.verified).length;
  for (const x of DEMO_INSTRUCTORS) {
    const user = await upsertDemoUser(x.email, x.name, "instructor");
    const slots = x.slots as unknown as Prisma.InputJsonValue;
    const rates = x.rates as unknown as Prisma.InputJsonValue;

    if (x.verified) {
      await prisma.instructorProfile.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          city: x.city,
          country: x.country,
          timezone: x.timezone,
          languages: x.languages,
          credential: x.credential,
          bio: x.bio,
          levels: x.levels,
          alsoPartner: x.alsoPartner,
          modes: x.modes,
          offlineLocations: x.offlineLocations,
          taught: x.taught,
          finished: x.finished,
          playing: x.playing,
          years: x.years,
          scheduleFrom: new Date("2026-08-01"),
          scheduleTo: new Date("2027-08-01"),
          holidays: [],
          slots,
          rates,
        },
      });
    } else {
      const alreadyApplied = await prisma.verificationApplication.findFirst({
        where: { applicantId: user.id, kind: "instructor" },
      });
      if (!alreadyApplied) {
        await prisma.verificationApplication.create({
          data: {
            applicantId: user.id,
            kind: "instructor",
            status: "pending",
            evidence: "2 references, local bridge club",
            draftData: {
              city: x.city,
              country: x.country,
              timezone: x.timezone,
              languages: x.languages,
              credential: x.credential,
              bio: x.bio,
              levels: x.levels,
              alsoPartner: x.alsoPartner,
              modes: x.modes,
              offlineLocations: x.offlineLocations,
              years: x.years,
              scheduleFrom: "2026-08-01",
              scheduleTo: "2027-08-01",
              holidays: [],
              slots: x.slots,
              rates: x.rates,
            } as unknown as Prisma.InputJsonValue,
          },
        });
      }
    }
  }
  return pendingCount;
}

async function seedHosts() {
  // Same reasoning as seedInstructors' pendingCount — total designed-pending
  // count, not "created this run".
  const pendingCount = DEMO_HOSTS.filter((x) => !x.verified).length;
  for (const x of DEMO_HOSTS) {
    const user = await upsertDemoUser(x.email, x.name, "host");
    const slots = x.slots as unknown as Prisma.InputJsonValue;
    const rates = x.rates as unknown as Prisma.InputJsonValue;

    if (x.verified) {
      await prisma.hostProfile.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          city: x.city,
          country: x.country,
          timezone: x.timezone,
          credential: x.credential,
          bio: x.bio,
          standard: x.standard,
          system: x.system,
          modes: x.modes,
          scheduleFrom: new Date("2026-08-01"),
          scheduleTo: new Date("2027-08-01"),
          holidays: [],
          slots,
          rates,
        },
      });
    } else {
      const alreadyApplied = await prisma.verificationApplication.findFirst({
        where: { applicantId: user.id, kind: "host" },
      });
      if (!alreadyApplied) {
        await prisma.verificationApplication.create({
          data: {
            applicantId: user.id,
            kind: "host",
            status: "pending",
            evidence: "club membership since 2015",
            draftData: {
              city: x.city,
              country: x.country,
              timezone: x.timezone,
              credential: x.credential,
              bio: x.bio,
              standard: x.standard,
              system: x.system,
              modes: x.modes,
              scheduleFrom: "2026-08-01",
              scheduleTo: "2027-08-01",
              holidays: [],
              slots: x.slots,
              rates: x.rates,
            } as unknown as Prisma.InputJsonValue,
          },
        });
      }
    }
  }
  return pendingCount;
}

/**
 * A couple of sample learners already booked into Arun's and Meera's
 * classes, with a real (simulated) Payment behind each booking — so the
 * instructor dashboards, attendance flow, and earnings ledger all have
 * something to show immediately instead of looking empty until a real
 * reviewer clicks through the whole booking flow by hand first.
 */
async function seedSampleBookingsAndPayments() {
  const arun = await prisma.user.findUnique({ where: { email: "arun.padhye@demo.local" } });
  const meera = await prisma.user.findUnique({ where: { email: "meera.subramanian@demo.local" } });
  if (!arun || !meera) return; // instructors weren't seeded (shouldn't happen) — skip rather than crash

  const learner1 = await upsertDemoUser("dev.sharma@demo.local", "Dev Sharma", "learner");
  const learner2 = await upsertDemoUser("ananya.iyer@demo.local", "Ananya Iyer", "learner");

  await seedOneBookingWithPayment(learner1.id, arun.id, [0], 1, 900);
  await seedOneBookingWithPayment(learner2.id, meera.id, [0], 2, 1200);
}

async function seedOneBookingWithPayment(learnerId: string, instructorId: string, slotIndices: number[], termMonths: number, amount: number) {
  const existing = await prisma.booking.findFirst({ where: { learnerId, instructorId } });
  if (existing) return; // idempotent — don't double-book on repeated seed runs

  await prisma.$transaction(async (tx) => {
    const profile = await tx.instructorProfile.findUniqueOrThrow({ where: { userId: instructorId } });
    const slots = profile.slots as unknown as { enrolled: number }[];
    const updatedSlots = slots.map((s, i) => (slotIndices.includes(i) ? { ...s, enrolled: s.enrolled + 1 } : s));
    await tx.instructorProfile.update({ where: { userId: instructorId }, data: { slots: updatedSlots as unknown as Prisma.InputJsonValue } });

    const booking = await tx.booking.create({
      data: {
        learnerId,
        instructorId,
        slotIndices,
        format: "group",
        perWeek: slotIndices.length,
        termMonths,
        totalSessions: slotIndices.length * termMonths * 4,
        paymentMethod: "Card",
        region: "IN",
        startDate: new Date("2026-08-03"),
      },
    });

    const commissionAmount = Math.round(amount * 0.1);
    await tx.payment.create({
      data: {
        payerId: learnerId,
        purpose: "instructor_booking",
        amount,
        region: "IN",
        status: "completed",
        provider: "mock",
        bookingId: booking.id,
        commissionAmount,
        netAmount: amount - commissionAmount,
      },
    });
  });
}

async function main() {
  for (const region of REGIONS) {
    await prisma.region.upsert({
      where: { code: region.code },
      update: { name: region.name, sym: region.sym, currency: region.currency, tz: region.tz },
      create: region,
    });

    const providerFee = REG_FEE[region.code];
    const seekerFee = FEE_SEEKER[region.code];
    if (providerFee === undefined || seekerFee === undefined) {
      // Every REGIONS entry must have a matching fee row — a mismatch here
      // means the two tables drifted, which is a seed data bug worth failing
      // loudly on rather than silently seeding a wrong amount.
      throw new Error(`Missing fee data for region ${region.code}`);
    }

    await prisma.fee.upsert({
      where: { regionCode_feeType: { regionCode: region.code, feeType: "provider" } },
      update: { amount: providerFee },
      create: { regionCode: region.code, feeType: "provider", amount: providerFee },
    });
    await prisma.fee.upsert({
      where: { regionCode_feeType: { regionCode: region.code, feeType: "seeker" } },
      update: { amount: seekerFee },
      create: { regionCode: region.code, feeType: "seeker", amount: seekerFee },
    });
  }
  console.log(`Seeded ${REGIONS.length} regions with provider + seeker fees.`);

  // One admin account for local testing — password is dev-only, never used
  // outside a local seed. Change or remove before any shared/deployed
  // environment. Not marked isDemo — a real admin login is needed in every
  // environment, it's not sample content.
  const adminEmail = "admin@demo.local";
  const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!existingAdmin) {
    await prisma.user.create({
      data: {
        email: adminEmail,
        displayName: `${BRAND_NAME} Admin`,
        credentialHash: await hashCredential("dev-admin-password"),
        roles: { create: { role: "admin" } },
      },
    });
    console.log(`Seeded admin user: ${adminEmail} / dev-admin-password (local dev only)`);
  }

  const pendingInstructors = await seedInstructors();
  console.log(`Seeded ${DEMO_INSTRUCTORS.length} demo instructors (${DEMO_INSTRUCTORS.length - pendingInstructors} verified, ${pendingInstructors} pending review).`);

  const pendingHosts = await seedHosts();
  console.log(`Seeded ${DEMO_HOSTS.length} demo hosts (${DEMO_HOSTS.length - pendingHosts} verified, ${pendingHosts} pending review).`);

  await seedSampleBookingsAndPayments();
  console.log("Seeded 2 demo learners with a sample booking + simulated payment each.");

  console.log(`\nAll demo accounts (instructors, hosts, learners) share the password: ${DEMO_PASSWORD}`);
  console.log("Demo rows are marked isDemo=true — see prisma/seed.ts's header comment for how to remove them before a real deployment.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
