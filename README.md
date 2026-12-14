<div align="center">

# Zero Dash

**Ask a business question. Get an interactive dashboard you can check, edit and export.**

[**Try the live demo ↗**](https://jevdash.vercel.app) · [Run locally](#run-locally) · [How it works](#how-it-works) · [Testing](#testing)

</div>

[![Three captioned voice requests generate a sales comparison, a payroll donut and a customer ranking in Zero Dash.](docs/images/zero-dash.gif)](docs/images/zero-dash.mp4)

[**Watch with sound · 30 seconds**](docs/images/zero-dash.mp4) · [Download the MP4](https://raw.githubusercontent.com/fraineralex/zero-dashboard/main/docs/images/zero-dash.mp4) · [Inspect the full comparison](docs/images/comparison.png)

The silent preview shows Vox turning three spoken requests into charts. For this recording, Windows Speech Recognition transcribed synthetic English audio using a limited vocabulary. A recording adapter replayed those transcripts through Vox. The live app uses your browser’s speech recognition.

*How do sales, purchases and payroll compare?* In the demo month, sales orders total **RD$1.11M**, purchase orders **RD$1.02M** and employer payroll costs **RD$775.4K**. The table under the chart explains why subtracting those bars would give a misleading estimate of cash flow.

## Try it in a minute

Open the [demo](https://jevdash.vercel.app) and select **EN** in the top right. Start with an empty canvas, then type, speak or pick a suggested question. The three examples work with simulated data and require no API key.

| 1 · Choose a question | 2 · Check the breakdown | 3 · Explore individual customers |
| :--- | :--- | :--- |
| [![Welcome screen with three suggested questions](docs/images/welcome.png)](docs/images/welcome.png) | [![Payroll donut and four department rows](docs/images/payroll.png)](docs/images/payroll.png) | [![Top five customers ranked by monthly billing](docs/images/customers.png)](docs/images/customers.png) |
| Pick **How is my payroll distributed?** | Compare the four department amounts with the **RD$775,420** total. | Click **Reset**, then **Who are my best customers?** Filter the table by customer name. |

Select any thumbnail in the table to enlarge it. To recreate the first chart in the walkthrough, choose *The silent preview shows Vox turning three spoken requests into charts. For this recording, Windows Speech Recognition transcribed synthetic English audio using a limited vocabulary. A recording adapter replayed those transcripts through Vox. The live app uses your browser’s speech recognition.

*How do sales, purchases and payroll compare?** on the welcome screen.

- **Edit the view.** Duplicate, resize or remove blocks. Use **Undo** to step back.
- **Share a result.** Open **Export** to save a PNG or use the print dialog to save a PDF.
- **Ask by voice.** In a compatible browser, allow microphone access and speak in English or Spanish. Press Escape to end the session. Typed input works without a microphone.
- **Inspect a request.** Press `Ctrl + Shift + D` or `Cmd + Shift + D` to see the input source, composition mode, selected components and timing.

## Run locally

Use **Node.js 24** and **pnpm 9.15.9**. The commands below use Corepack to pick up the pnpm version pinned in [package.json](package.json).

```bash
git clone https://github.com/fraineralex/zero-dashboard.git
cd zero-dashboard
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

Open [localhost:3000](http://localhost:3000). Select the payroll example and look for a donut chart followed by four department rows. The demo data ships with the repository. You can skip database setup, Odoo and AI credentials.

If Corepack is unavailable, install pnpm 9.15.9 with `npm install --global pnpm@9.15.9` and run the commands without the `corepack` prefix. If port 3000 is busy, use `corepack pnpm dev -p 3100` and open [localhost:3100](http://localhost:3100).

<details>
<summary><strong>Optional · Enable model-assisted questions</strong></summary>

Create a file named `.env.local` in the project root, add your Vercel AI Gateway key and restart the dev server.

```dotenv
AI_GATEWAY_API_KEY=your_gateway_key_here
```

Keep the key server-side and out of Git. Your gateway team needs access to the configured planning model and the `typesafe-ai/jev` evaluator. Model requests may incur charges. Voice recognition uses the browser's Web Speech API.

Without a key, prepared queries still run. A question that needs a model-generated plan can return an unavailable response. Use the inspector to see which path a request took.

</details>

## How it works

The question determines both **what to calculate** and **how to display it**. For example, “Who are my best customers?” uses monthly billing as the ranking metric. Zero Dash groups invoices by customer, sorts the totals, takes the top five and displays the same result as a chart and a table.

| Stage | What happens | Source |
| --- | --- | --- |
| Capture | Text, suggested questions and final voice transcripts enter the same request flow. | [Dashboard](components/dashboard/dashboard-app.tsx) · [Vox](lib/voice/use-vox.ts) |
| Plan | Recognized questions use prepared plans. For more complex requests, a model can propose a structured query. | [Compose route](app/api/compose/route.ts) |
| Calculate | The server validates fields and periods, runs read-only operations and computes the numbers. The model has no direct SQL or Odoo access. | [Business queries](lib/erp/business-question.ts) |
| Verify | Checks compare the requested metric, grouping and visualization against the proposed result. Missing data can produce an explicit empty or unavailable view. | [Fidelity checks](lib/dashboard/fidelity.ts) |
| Render | The client receives a JSON specification and renders registered React components. The current view stays visible while the next one is prepared. | [Dashboard components](components/dashboard) |

**Built with** Next.js App Router, React, TypeScript, Tailwind CSS, Recharts, Zustand and json-render. The [vendored json-render packages](vendor/README.md) share a pinned source revision so the experimental Jev composer and React renderer stay compatible.

### What the data represents

The screenshots use a **fictional Dominican company**. Its ERP records cover sales, purchasing, payroll, invoices, credit notes, inventory and point-of-sale tickets. The demo clock can differ from today's date. Read the period shown above each chart.

A separate [seeded SaaS dataset](lib/dataset/seed.ts) contains 2,481 customers and 12 months of history for recurring revenue, churn and retention analysis. These metrics stay separate from ERP billing.

There is no live Odoo connection. A production integration would need authenticated, company-scoped data access, record permissions and agreed accounting definitions. See the [audit and scenario matrix](AUDIT.md) for coverage and limitations.

## Testing

From the repository root, run these checks independently.

| Command | Purpose |
| --- | --- |
| `corepack pnpm test` | Run the Vitest suite, including calculations, query validation and chart contracts. |
| `corepack pnpm test:watch` | Rerun affected tests while editing. |
| `corepack pnpm lint` | Check the source with ESLint. |
| `corepack pnpm exec tsc --noEmit` | Check TypeScript types. |
| `corepack pnpm build` | Create a production build. |
| `corepack pnpm start` | Serve the completed build locally. Stop the dev server first if it uses the same port. |

To exercise the running API, keep the dev server open and run this in a second terminal.

```bash
corepack pnpm eval:production http://localhost:3000
```

Despite the script name, this command targets your local server. It sends business questions to the compose endpoint and checks the returned charts and tables. Model-backed scenarios can use gateway credits when a key is configured.
