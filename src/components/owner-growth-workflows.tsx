"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Check, CircleAlert, Download, Search, Sparkles } from "lucide-react";
import type { Customer, Invoice, OperationsRecord, Product } from "@/lib/db";
import { csvCell, formatMoney } from "@/lib/format";

type WorkflowView = "inventory" | "customers" | "reports" | "operations" | "team" | "settings";
type WorkflowCategory = "Daily control" | "Inventory & buying" | "Customer growth" | "Revenue & margin" | "Team & safeguards";
type WorkflowCadence = "Daily" | "Weekly" | "Monthly";

interface OwnerWorkflow {
  id: string;
  category: WorkflowCategory;
  cadence: WorkflowCadence;
  title: string;
  outcome: string;
  steps: [string, string, string];
  view: WorkflowView;
}

interface WorkflowCompletion {
  period: string;
  completedAt: number;
}

const workflows: OwnerWorkflow[] = [
  { id: "opening-check", category: "Daily control", cadence: "Daily", title: "Open the day with a till check", outcome: "Start with a clear cash and shift baseline.", steps: ["Check who is clocked in and confirm the opening cashier.", "Count the opening float before the first sale.", "Record the opening cash-close entry in shop operations."], view: "operations" },
  { id: "opening-stock", category: "Daily control", cadence: "Daily", title: "Review items at risk of selling out", outcome: "Catch shelf gaps before the busy hours.", steps: ["Review products at or below the low-stock threshold.", "Confirm the on-hand count for the most urgent items.", "Add confirmed quantities to the supplier buying plan."], view: "inventory" },
  { id: "sync-readiness", category: "Daily control", cadence: "Daily", title: "Check device and sync readiness", outcome: "Know what is saved locally and what is awaiting sync.", steps: ["Read the connection and sync status in Settings.", "If offline, confirm the till can still open the local catalog.", "When connected, confirm pending changes have cleared."], view: "settings" },
  { id: "daily-khata", category: "Daily control", cadence: "Daily", title: "Review customer balances due", outcome: "Keep credit sales visible and follow up consistently.", steps: ["Sort customers by amount due.", "Review recent khata sales and payments before contacting anyone.", "Record a payment only after it has actually been received."], view: "customers" },
  { id: "yesterday-sales", category: "Daily control", cadence: "Daily", title: "Compare yesterday's sales mix", outcome: "See which payment methods and categories carried the day.", steps: ["Open the sales report for the previous day.", "Compare cash, UPI, and khata totals against receipts.", "Note one operational change to test today."], view: "reports" },
  { id: "expense-capture", category: "Daily control", cadence: "Daily", title: "Capture every shop expense", outcome: "Avoid understating the cost of running the shop.", steps: ["Collect today's supplier, transport, and utility amounts.", "Record each expense with its category and payment mode.", "Check the expense list for duplicates or missing entries."], view: "operations" },
  { id: "shift-coverage", category: "Daily control", cadence: "Daily", title: "Confirm shift coverage", outcome: "Know who is on duty and who needs to clock out.", steps: ["Review active staff and current shifts.", "Follow up on an unexpected missing or open shift.", "Record clock-outs at the end of each person's shift."], view: "team" },
  { id: "fast-movers", category: "Daily control", cadence: "Daily", title: "Prepare today's fast movers", outcome: "Keep frequently purchased products easy to reach.", steps: ["Check recent sales for products moving quickly.", "Confirm shelf stock for the top-selling items.", "Place the fastest items in an easy-to-reach checkout area."], view: "reports" },
  { id: "receipt-audit", category: "Daily control", cadence: "Daily", title: "Spot-check today's receipts", outcome: "Catch missing customer, discount, or payment details early.", steps: ["Open recent receipts and confirm totals match the tender.", "Review any discounted tickets for the correct amount.", "Correct a transaction through the supported return or adjustment flow."], view: "reports" },
  { id: "closing-cash", category: "Daily control", cadence: "Daily", title: "Close and reconcile the cash drawer", outcome: "Make end-of-day cash variance visible.", steps: ["Review cash sales and recorded cash expenses.", "Count the drawer and compare it with expected cash.", "Record the counted amount and explain any variance."], view: "operations" },

  { id: "weekly-restock", category: "Inventory & buying", cadence: "Weekly", title: "Build a demand-based buying list", outcome: "Order from recent sales instead of guesswork.", steps: ["Review 30-day demand and current stock cover.", "Adjust quantities for supplier pack sizes and seasonality.", "Export or archive the reviewed buying round."], view: "reports" },
  { id: "weekly-count", category: "Inventory & buying", cadence: "Weekly", title: "Count high-velocity shelf stock", outcome: "Reduce stock drift on products that move often.", steps: ["Export a stock-count sheet for the fast-moving products.", "Count physical units with a second person where practical.", "Record verified differences with an adjustment reason."], view: "inventory" },
  { id: "barcode-audit", category: "Inventory & buying", cadence: "Weekly", title: "Fill barcode gaps in the catalog", outcome: "Make checkout search and scanning more reliable.", steps: ["Filter the catalog for products without barcodes.", "Match each package to its printed barcode.", "Save one unique barcode per product and test a scan."], view: "inventory" },
  { id: "price-cost-review", category: "Inventory & buying", cadence: "Weekly", title: "Review products with thin margins", outcome: "Spot prices that may no longer cover recorded costs.", steps: ["Compare selling prices with current cost prices.", "Check the latest supplier purchase cost before changing a price.", "Preview margin impact before approving price updates."], view: "inventory" },
  { id: "quiet-stock", category: "Inventory & buying", cadence: "Weekly", title: "Decide what to do with quiet stock", outcome: "Avoid tying cash up in products that are not moving.", steps: ["Review products with stock but no sales in the selected range.", "Check seasonality, shelf placement, and product availability.", "Choose to reposition, reduce the next order, or discontinue."], view: "reports" },
  { id: "supplier-plan", category: "Inventory & buying", cadence: "Weekly", title: "Group replenishment by supplier", outcome: "Reduce fragmented supplier orders.", steps: ["Add recommended quantities to a buying round.", "Group items by supplier and check minimum order requirements.", "Confirm costs and order date before marking lines ordered."], view: "reports" },
  { id: "receive-purchase", category: "Inventory & buying", cadence: "Weekly", title: "Receive and verify a supplier delivery", outcome: "Update stock from what actually arrived.", steps: ["Compare delivered quantities with the supplier bill.", "Record received quantities, unit cost, and supplier.", "Investigate any short shipment before closing the order."], view: "operations" },
  { id: "stock-adjustment-review", category: "Inventory & buying", cadence: "Weekly", title: "Review stock adjustments for patterns", outcome: "Find repeated shrinkage or counting issues.", steps: ["Filter shop activity for stock adjustments.", "Group repeated differences by product and reason.", "Set a follow-up count or process change for recurring gaps."], view: "operations" },
  { id: "category-cleanup", category: "Inventory & buying", cadence: "Weekly", title: "Clean up product categories and units", outcome: "Make reports and count sheets easier to use.", steps: ["Look for uncategorized or inconsistently named products.", "Standardize category and unit labels.", "Confirm restock and sales reports still group products correctly."], view: "inventory" },
  { id: "inventory-valuation", category: "Inventory & buying", cadence: "Weekly", title: "Review the cash tied up in stock", outcome: "Understand inventory exposure at recorded cost.", steps: ["Review the current inventory value estimate.", "Identify slow-moving items with high cost value.", "Use the next supplier order to rebalance stock where appropriate."], view: "reports" },

  { id: "vip-review", category: "Customer growth", cadence: "Weekly", title: "Recognize regular customers", outcome: "Offer consistent service to people who return often.", steps: ["Review repeat customer purchase history.", "Check names and contact details are correct.", "Use a customer's actual buying pattern to prepare a helpful reorder."], view: "customers" },
  { id: "khata-followup", category: "Customer growth", cadence: "Weekly", title: "Plan respectful khata follow-ups", outcome: "Keep credit collection clear without pressuring customers.", steps: ["Review each outstanding balance and last payment.", "Contact customers using the shop's usual, respectful process.", "Record only amounts received and share a clear receipt."], view: "customers" },
  { id: "inactive-customers", category: "Customer growth", cadence: "Weekly", title: "Find customers who have not returned", outcome: "Prepare an opt-in, service-led check-in list.", steps: ["Review customer purchase history for a longer-than-usual gap.", "Exclude people who have not agreed to be contacted.", "Use a personal, relevant message rather than repeated promotions."], view: "customers" },
  { id: "customer-data", category: "Customer growth", cadence: "Weekly", title: "Improve customer record quality", outcome: "Make receipts and account follow-ups more accurate.", steps: ["Check records with missing or malformed phone numbers.", "Confirm details with the customer before editing.", "Avoid adding customer details to walk-in sales without consent."], view: "customers" },
  { id: "basket-repeat", category: "Customer growth", cadence: "Weekly", title: "Prepare a regular customer's usual basket", outcome: "Save time on recurring household or business orders.", steps: ["Open the customer's previous purchase basket.", "Remove products they no longer need and check stock.", "Confirm quantities and prices with the customer before checkout."], view: "customers" },
  { id: "khata-concentration", category: "Customer growth", cadence: "Weekly", title: "Check concentration of outstanding credit", outcome: "Understand how much of the shop's cash is on credit.", steps: ["Review the total amount due across customers.", "Identify whether a few accounts make up most of the balance.", "Set a fair credit limit policy and explain it consistently."], view: "customers" },
  { id: "walkin-conversion", category: "Customer growth", cadence: "Weekly", title: "Improve customer identification at checkout", outcome: "Make opted-in receipts and service more useful.", steps: ["Review the share of sales linked to customer profiles.", "Ask permission before saving a name or phone number.", "Keep walk-in checkout fast when a customer declines."], view: "reports" },
  { id: "customer-payment-audit", category: "Customer growth", cadence: "Weekly", title: "Reconcile khata collections", outcome: "Make sure customer balances reflect actual collections.", steps: ["Compare recorded customer payments with cash or UPI evidence.", "Review payment notes for unclear or duplicate entries.", "Correct a mismatch with a traceable operations entry."], view: "operations" },
  { id: "loyalty-service", category: "Customer growth", cadence: "Weekly", title: "Choose one service improvement from feedback", outcome: "Turn customer conversations into practical changes.", steps: ["Write down recurring requests or complaints without sensitive details.", "Pick one change the team can test this week.", "Review whether it improved service before making it permanent."], view: "customers" },
  { id: "customer-receipts", category: "Customer growth", cadence: "Weekly", title: "Make customer receipts easy to retrieve", outcome: "Reduce friction for returns and purchase questions.", steps: ["Confirm staff know how to find recent receipts.", "Check receipts show the right customer and payment method.", "Use the original transaction when resolving a return request."], view: "reports" },

  { id: "monthly-sales-trend", category: "Revenue & margin", cadence: "Monthly", title: "Compare sales with the previous month", outcome: "Separate real changes from day-to-day noise.", steps: ["Choose the same-length comparison periods in Owner Insights.", "Compare net sales after recorded returns.", "Write down likely causes before changing prices or staffing."], view: "reports" },
  { id: "monthly-profit", category: "Revenue & margin", cadence: "Monthly", title: "Review estimated gross profit", outcome: "Focus on contribution, not sales volume alone.", steps: ["Review gross profit by product and category.", "Check cost prices against the latest supplier receipts.", "Treat the estimate as operational guidance, not tax accounting."], view: "reports" },
  { id: "discount-audit", category: "Revenue & margin", cadence: "Monthly", title: "Audit discounts and their effect", outcome: "Keep discounts deliberate and margin-aware.", steps: ["Compare discounts with subtotal for the period.", "Review unusually large discounts against receipts.", "Set clear staff guidance for when a discount is appropriate."], view: "reports" },
  { id: "average-ticket", category: "Revenue & margin", cadence: "Monthly", title: "Understand average ticket size", outcome: "Find useful basket improvements without forced upselling.", steps: ["Compare average sale value across periods.", "Review common product combinations in real receipts.", "Suggest relevant complementary products only when useful to the customer."], view: "reports" },
  { id: "peak-hour-plan", category: "Revenue & margin", cadence: "Monthly", title: "Align staffing with busy hours", outcome: "Reduce queues while avoiding unnecessary overstaffing.", steps: ["Review sales by hour and day.", "Compare peaks with recorded staff shifts.", "Adjust the roster and review the result next month."], view: "reports" },
  { id: "payment-mix", category: "Revenue & margin", cadence: "Monthly", title: "Review payment method mix", outcome: "Plan cash handling and payment availability.", steps: ["Compare cash, UPI, and khata activity.", "Check cash-close variances alongside cash sales.", "Keep payment options available without steering customers unfairly."], view: "reports" },
  { id: "expense-trend", category: "Revenue & margin", cadence: "Monthly", title: "Find changes in operating expenses", outcome: "Spot rising costs before they erode margin.", steps: ["Compare expense totals and categories over time.", "Verify large or unusual entries against bills.", "Choose one supplier or process cost to review."], view: "reports" },
  { id: "category-review", category: "Revenue & margin", cadence: "Monthly", title: "Decide where shelf space earns its keep", outcome: "Use category contribution to guide merchandising.", steps: ["Compare category revenue and estimated profit.", "Check low-performing categories against stock exposure.", "Make a small shelf or assortment change and observe results."], view: "reports" },
  { id: "returns-review", category: "Revenue & margin", cadence: "Monthly", title: "Review returns and refund reasons", outcome: "Identify preventable quality or product issues.", steps: ["Review returns and the original transaction details.", "Look for repeated products or operational causes.", "Follow up with the supplier or improve handling where supported by evidence."], view: "operations" },
  { id: "owner-monthly-review", category: "Revenue & margin", cadence: "Monthly", title: "Export a monthly owner review", outcome: "Keep a simple record of decisions and results.", steps: ["Export Owner Insights for the month.", "Record the two decisions you are making and why.", "Compare those decisions with next month's results."], view: "reports" },

  { id: "access-review", category: "Team & safeguards", cadence: "Monthly", title: "Review who can access owner tools", outcome: "Keep sensitive shop controls limited to trusted staff.", steps: ["Review active staff, roles, and PIN ownership.", "Deactivate access for people who have left the team.", "Change shared or exposed PINs and remind staff not to reuse them."], view: "team" },
  { id: "staff-hours", category: "Team & safeguards", cadence: "Weekly", title: "Review staff hours before payroll", outcome: "Resolve missing shifts before estimating gross pay.", steps: ["Review clock-ins and open shifts.", "Ask staff to verify any unusual hours before correction.", "Export attendance and label pay as an estimate until checked."], view: "team" },
  { id: "staff-rate-review", category: "Team & safeguards", cadence: "Monthly", title: "Confirm hourly rates are current", outcome: "Keep shift estimates aligned with agreed rates.", steps: ["Review each active staff member's recorded hourly rate.", "Confirm changes with the staff member and owner records.", "Recalculate gross estimates using the updated rate."], view: "team" },
  { id: "role-training", category: "Team & safeguards", cadence: "Monthly", title: "Refresh cashier operating guidance", outcome: "Keep checkout consistent while respecting staff autonomy.", steps: ["Review PIN sign-in, discounts, receipts, and return rules.", "Ask the team where checkout causes avoidable delays.", "Update the shop's own training notes and demonstrate changes."], view: "team" },
  { id: "return-controls", category: "Team & safeguards", cadence: "Weekly", title: "Check return handling is consistent", outcome: "Protect customers and inventory with traceable returns.", steps: ["Review returns against their original invoice and quantities.", "Confirm returned stock and refund mode were recorded correctly.", "Explain the same fair policy to every customer."], view: "operations" },
  { id: "cash-variance-patterns", category: "Team & safeguards", cadence: "Weekly", title: "Investigate recurring cash variances", outcome: "Find process issues without blaming staff prematurely.", steps: ["Compare cash-close variances across shifts.", "Check timing, cash expenses, and handovers before drawing conclusions.", "Agree one control improvement with the team and review it next week."], view: "operations" },
  { id: "feature-setup-review", category: "Team & safeguards", cadence: "Monthly", title: "Review enabled shop features", outcome: "Keep the workspace matched to how the shop operates.", steps: ["Review enabled tools such as khata, camera scan, and printing.", "Confirm the team has the hardware and training each feature needs.", "Disable unused features or document why they remain enabled."], view: "settings" },
  { id: "device-backup", category: "Team & safeguards", cadence: "Weekly", title: "Export a local operations backup", outcome: "Keep an owner-held copy of important operational records.", steps: ["Export attendance, sales reports, or operations data as needed.", "Store exports in the shop's approved private location.", "Do not share customer information through personal accounts."], view: "reports" },
  { id: "shop-profile", category: "Team & safeguards", cadence: "Monthly", title: "Verify shop and payment details", outcome: "Keep printed and digital customer information accurate.", steps: ["Review shop name, area, phone, and configured UPI ID.", "Confirm details with the owner before changing them.", "Run a test receipt or QR preview after an update."], view: "settings" },
  { id: "monthly-close", category: "Team & safeguards", cadence: "Monthly", title: "Complete a monthly operations close", outcome: "Bring sales, cash, stock, and staffing into one review.", steps: ["Review monthly sales, expenses, returns, and cash closes.", "Resolve open shifts and confirm inventory adjustments have reasons.", "Export the review and list any follow-up decisions."], view: "reports" },
];

const categories: WorkflowCategory[] = ["Daily control", "Inventory & buying", "Customer growth", "Revenue & margin", "Team & safeguards"];
const cadenceFor: Record<WorkflowCadence, string> = { Daily: "day", Weekly: "week", Monthly: "month" };
const storageVersion = 1;
const workflowStorageKey = (storeId: string) => `kokan-owner-workflows:v${storageVersion}:${encodeURIComponent(storeId)}`;

export function resetOwnerWorkflowProgress(storeId: string): void {
  window.localStorage.removeItem(workflowStorageKey(storeId));
}

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function periodKey(cadence: WorkflowCadence, timestamp: number): string {
  const date = new Date(timestamp);
  if (cadence === "Daily") return localDateKey(date);
  if (cadence === "Monthly") return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return localDateKey(monday);
}

function readCompletions(key: string): Record<string, WorkflowCompletion> {
  const raw = window.localStorage.getItem(key);
  if (!raw) return {};
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Saved workflow progress is not in the expected format.");
  }
  const entries = Object.entries(parsed);
  return Object.fromEntries(entries.filter(([, value]) =>
    Boolean(value)
    && typeof value === "object"
    && typeof (value as WorkflowCompletion).period === "string"
    && typeof (value as WorkflowCompletion).completedAt === "number",
  )) as Record<string, WorkflowCompletion>;
}

function exportProgress(rows: { workflow: OwnerWorkflow; done: boolean; period: string }[]) {
  const content = [
    ["Workflow", "Category", "Cadence", "Status", "Current period"],
    ...rows.map(({ workflow, done, period }) => [workflow.title, workflow.category, workflow.cadence, done ? "Complete" : "Open", period]),
  ].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([`\uFEFF${content}`], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `kokan-owner-workflows-${localDateKey(new Date())}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function OwnerGrowthWorkflows({
  storeId,
  products,
  customers,
  invoices,
  operations,
  onNavigate,
}: {
  storeId: string;
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  operations: OperationsRecord[];
  onNavigate: (view: WorkflowView) => void;
}) {
  const storageKey = workflowStorageKey(storeId);
  const [completionState, setCompletionState] = useState<Record<string, WorkflowCompletion>>({});
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<WorkflowCategory | "All">("All");
  const [status, setStatus] = useState<"Open" | "All" | "Complete">("Open");
  const [asOf, setAsOf] = useState<number | null>(null);
  const lowStockCount = products.filter((product) => product.stockQty <= 5).length;
  const outstandingBalance = customers.reduce((sum, customer) => sum + Math.max(0, customer.currentBalance), 0);
  const recentSalesCount = asOf === null ? 0 : invoices.filter((invoice) => invoice.createdAt >= asOf - 7 * 24 * 60 * 60 * 1000).length;
  const expenseCount = operations.filter((operation) => operation.payload.kind === "expense").length;

  useEffect(() => {
    const timer = window.setTimeout(() => setAsOf(Date.now()), 0);
    const refresh = () => setAsOf(Date.now());
    const interval = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setCompletionState(readCompletions(storageKey));
        setStorageReady(true);
        setStorageError(null);
      } catch (loadError) {
        setCompletionState({});
        setStorageReady(false);
        setStorageError(loadError instanceof Error ? loadError.message : "Workflow progress could not be read.");
      }
      setLoadedKey(storageKey);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [storageKey]);

  useEffect(() => {
    if (loadedKey !== storageKey || !storageReady) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(completionState));
        setStorageError(null);
      } catch (saveError) {
        setStorageError(saveError instanceof Error ? `Workflow progress could not be saved: ${saveError.message}` : "Workflow progress could not be saved.");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [completionState, loadedKey, storageKey, storageReady]);

  const workflowRows = useMemo(() => workflows.map((workflow) => {
    const key = asOf === null ? "…" : periodKey(workflow.cadence, asOf);
    const completion = loadedKey === storageKey ? completionState[workflow.id] : undefined;
    return { workflow, period: key, done: asOf !== null && completion?.period === key };
  }), [asOf, completionState, loadedKey, storageKey]);
  const doneCount = workflowRows.filter((row) => row.done).length;
  const filteredRows = workflowRows.filter(({ workflow, done }) =>
    (category === "All" || workflow.category === category)
    && (status === "All" || (status === "Complete" ? done : !done))
    && `${workflow.title} ${workflow.outcome} ${workflow.category}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );

  const toggleComplete = (id: string, done: boolean) => {
    const workflow = workflows.find((item) => item.id === id);
    if (!workflow) return;
    const timestamp = Date.now();
    const key = periodKey(workflow.cadence, timestamp);
    setCompletionState((current) => {
      if (!done) {
        const next = { ...current };
        delete next[id];
        return next;
      }
      return { ...current, [id]: { period: key, completedAt: timestamp } };
    });
  };

  return (
    <section className="owner-growth-page">
      <header className="owner-growth-hero">
        <div className="owner-growth-hero-copy">
          <span className="section-eyebrow"><Sparkles size={13} /> GROWTH PLAYBOOK</span>
          <h2>Small, useful improvements. On your terms.</h2>
          <p>50 practical workflows for daily control, healthier stock, stronger customer service, and better decisions. Pick what helps; there are no streaks or pressure prompts.</p>
        </div>
        <div className="owner-growth-progress">
          <span>CURRENT CYCLE</span>
          <strong>{doneCount}<small> / {workflows.length}</small></strong>
          <div className="owner-growth-progress-track"><span style={{ width: `${doneCount / workflows.length * 100}%` }} /></div>
          <small>{workflows.length - doneCount} workflows open across their own cadence</small>
        </div>
      </header>

      <div className="owner-growth-snapshot">
        <article><span>Low-stock products</span><strong>{lowStockCount}</strong><small>Check counts before ordering</small></article>
        <article><span>Customer balances</span><strong>{formatMoney(outstandingBalance)}</strong><small>Follow up fairly and accurately</small></article>
        <article><span>Sales · last 7 days</span><strong>{recentSalesCount}</strong><small>Receipts in local history</small></article>
        <article><span>Expense entries</span><strong>{expenseCount}</strong><small>Recorded operations so far</small></article>
      </div>

      <section className="data-card owner-growth-workbench">
        <div className="owner-growth-toolbar">
          <label className="owner-growth-search"><Search size={16} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a workflow…" aria-label="Search owner workflows" /></label>
          <label className="owner-growth-select"><span className="sr-only">Workflow category</span><select value={category} onChange={(event) => setCategory(event.target.value as WorkflowCategory | "All")}><option value="All">All categories</option>{categories.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
          <label className="owner-growth-select"><span className="sr-only">Workflow completion status</span><select value={status} onChange={(event) => setStatus(event.target.value as typeof status)}><option value="Open">Open workflows</option><option value="All">All workflows</option><option value="Complete">Completed this period</option></select></label>
          <button className="button button-secondary owner-growth-export" type="button" onClick={() => exportProgress(workflowRows)}><Download size={14} /> Export progress</button>
        </div>
        {storageError && <p className="owner-growth-storage-error" role="status">{storageError}{!storageReady && <button className="text-button" type="button" onClick={() => { setCompletionState({}); setStorageReady(true); setStorageError(null); }}>Start fresh progress</button>}</p>}
        <div className="owner-growth-list" aria-live="polite">
          {filteredRows.map(({ workflow, period, done }) => (
            <article className={`owner-workflow-card${done ? " owner-workflow-done" : ""}`} key={workflow.id}>
              <div className="owner-workflow-main">
                <div className="owner-workflow-meta"><span>{workflow.category}</span><span>{workflow.cadence}</span>{done && <span className="owner-workflow-complete-label"><Check size={11} /> Complete</span>}</div>
                <h3>{workflow.title}</h3>
                <p>{workflow.outcome}</p>
                <details>
                  <summary>View 3 steps</summary>
                  <ol>{workflow.steps.map((step) => <li key={step}>{step}</li>)}</ol>
                  <div className="owner-workflow-actions">
                    <button className="button button-secondary" type="button" onClick={() => onNavigate(workflow.view)}>Open {workflow.view === "reports" ? "reports" : workflow.view}<ArrowUpRight size={13} /></button>
                    <button className={`button ${done ? "button-secondary" : "button-primary"}`} type="button" onClick={() => toggleComplete(workflow.id, !done)} disabled={!storageReady}>{done ? "Reopen" : "Mark complete"}</button>
                  </div>
                </details>
                <span className="owner-workflow-period">Progress resets each {cadenceFor[workflow.cadence]} · {period}</span>
              </div>
            </article>
          ))}
          {!filteredRows.length && <div className="owner-growth-empty"><Search size={19} /><strong>No matching workflows</strong><span>Try a different search or filter.</span></div>}
        </div>
      </section>
      <p className="owner-growth-disclaimer">Workflow progress is stored locally for this shop on this device. These playbooks guide decisions; they do not replace verified accounts, customer consent, or professional tax and payroll advice.</p>
    </section>
  );
}

export function OwnerWorkflowPulse({
  storeId,
  products,
  customers,
  invoices,
  isOnline,
  onNavigate,
}: {
  storeId: string;
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  isOnline: boolean;
  onNavigate: (view: WorkflowView | "growth") => void;
}) {
  const [completionState, setCompletionState] = useState<Record<string, WorkflowCompletion>>({});
  const [asOf, setAsOf] = useState<number | null>(null);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const storageKey = workflowStorageKey(storeId);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setCompletionState(readCompletions(storageKey));
        setProgressError(null);
      } catch (loadError) {
        setCompletionState({});
        setProgressError(loadError instanceof Error ? loadError.message : "Workflow status could not be read.");
      }
      setAsOf(Date.now());
      setLoadedKey(storageKey);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [storageKey]);

  const lowStockCount = products.filter((product) => product.stockQty <= 5).length;
  const customersWithBalance = customers.filter((customer) => customer.currentBalance > 0);
  const outstandingBalance = customersWithBalance.reduce((sum, customer) => sum + customer.currentBalance, 0);
  const startOfDay = asOf === null ? 0 : new Date(new Date(asOf).setHours(0, 0, 0, 0)).getTime();
  const todaySalesCount = asOf === null ? null : invoices.filter((invoice) => invoice.createdAt >= startOfDay && invoice.createdAt <= asOf).length;
  const currentDay = asOf === null ? null : periodKey("Daily", asOf);
  const suggestions = [
    lowStockCount > 0 ? {
      id: "opening-stock",
      title: "Count and review low-stock items",
      detail: `${lowStockCount} product${lowStockCount === 1 ? "" : "s"} at or below 5 units`,
      view: "inventory" as const,
    } : null,
    outstandingBalance > 0 ? {
      id: "daily-khata",
      title: "Review customer balances",
      detail: `${customersWithBalance.length} customers · ${formatMoney(outstandingBalance)} outstanding`,
      view: "customers" as const,
    } : null,
    {
      id: "closing-cash",
      title: "Reconcile today's cash drawer",
      detail: todaySalesCount === null ? "Checking today’s sales…" : `${todaySalesCount} sales recorded today`,
      view: "operations" as const,
    },
    !isOnline ? {
      id: "sync-readiness",
      title: "Check offline and sync readiness",
      detail: "Review local changes and connection status",
      view: "settings" as const,
    } : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);
  const openSuggestions = suggestions.filter(({ id }) =>
    currentDay === null || loadedKey !== storageKey || completionState[id]?.period !== currentDay,
  );

  return (
    <section className="data-card owner-workflow-pulse">
      <div className="owner-workflow-pulse-heading">
        <div><span className="section-eyebrow"><Sparkles size={12} /> OWNER DAILY PLAYBOOK</span><h3>Useful checks from your live shop data</h3><p>Suggestions only; nothing is changed automatically.</p></div>
        <button className="button button-secondary" type="button" onClick={() => onNavigate("growth")}>View all 50 <ArrowUpRight size={14} /></button>
      </div>
      {progressError && <p className="owner-growth-storage-error" role="status">{progressError}</p>}
      {openSuggestions.length ? (
        <div className="owner-workflow-pulse-list">
          {openSuggestions.map((item) => (
            <article key={item.id}>
              <span className="owner-workflow-pulse-icon"><CircleAlert size={15} /></span>
              <span className="owner-workflow-pulse-copy"><strong>{item.title}</strong><small>{item.detail}</small></span>
              <button type="button" className="owner-workflow-pulse-link" onClick={() => onNavigate(item.view)}>Review <ArrowUpRight size={13} /></button>
            </article>
          ))}
        </div>
      ) : (
        <div className="owner-workflow-pulse-clear"><Check size={15} /> Today&apos;s suggested checks are complete.</div>
      )}
    </section>
  );
}
