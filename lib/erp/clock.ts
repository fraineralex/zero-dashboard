const DEFAULT_DEMO_AS_OF = "2026-09-29";
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

const configuredDemoAsOf = process.env.ZERO_DASH_DEMO_AS_OF?.trim();

export const demoToday = isoDate.test(configuredDemoAsOf ?? "") ? configuredDemoAsOf! : DEFAULT_DEMO_AS_OF;
