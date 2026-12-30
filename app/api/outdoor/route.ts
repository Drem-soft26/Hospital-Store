import { NextRequest, NextResponse, connection } from "next/server";
import sql from "mssql";
import { getPool } from "@/lib/db";

type Row = Record<string, unknown>;
type Line = { serialNo: number | ""; naration: string; note: string; income: number; cost: number };

const num = (v: unknown) => Number(v) || 0;

// only positive values are added (same as the VB logic)
const positive = (rows: Row[], key = "Amount") =>
  rows.reduce((total, r) => total + Math.max(num(r[key]), 0), 0);

// "2026-12-28" -> 20261228, null if invalid
function toIntDate(text: string | null) {
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const d = new Date(`${text}T00:00:00Z`);
  const valid = !Number.isNaN(d.getTime()) && d.toISOString().startsWith(text);
  return valid ? Number(text.replaceAll("-", "")) : null;
}

async function buildReport(start: number, end: number) {
  const pool = await getPool();

  const query = async (text: string) =>
    (
      await pool
        .request()
        .input("start", sql.Int, start)
        .input("end", sql.Int, end)
        .query<Row>(text)
    ).recordset;

  const range = "BETWEEN @start AND @end";

  // SUM grouped by name, or by date when no name is given
  const sum = (table: string, date: string, expr: string, name?: string, extra = "") =>
    query(`SELECT ${name ? `${name} AS Name,` : ""} SUM(${expr}) AS Amount
           FROM ${table} WHERE ${date} ${range} ${extra} GROUP BY ${name ?? date}`);

  const payment = (table: string) =>
    query(`SELECT DiagnosisId, PaymentStatus, SUM(Amount) AS Amount
           FROM ${table} WHERE DateOfPayment ${range}
           GROUP BY DiagnosisId, DateOfPayment, PaymentStatus ORDER BY DiagnosisId`);

  const [
    opening,
    diagnosis,
    misc,
    withdraw,
    opd,
    fnfIn,
    bp,
    money,
    testReturn,
    referFee,
    invest,
    expense,
    referrer,
    salary,
    fnfOut,
    handover,
    deposit,
    opdReturn,
    bankBefore,
  ] = await Promise.all([
    query(`SELECT Amount FROM DailyOpeningBalanceC WHERE Date = @start`),
    payment("D_DiagnosisCostPaymentOrDueReceived"),
    query(`SELECT MiscRevenueHead AS Name, SUM(Amount) AS Amount
           FROM MiscRevenueHead H, MiscRevenueReceived R
           WHERE H.MiscRevenueId = R.MiscRevenueId AND DateOfAdd ${range}
           GROUP BY DateOfAdd, MiscRevenueHead`),
    query(`SELECT WithdrawAmount FROM B_BankDepositWithdraw
           WHERE SourceOfDW = 0 AND Status = 1 AND DateOfDepositCheckIssue ${range}`),
    payment("Opd_OpdServiceCostPaymentOrDueReceived"),
    sum("FNFLoanGiveNReceived", "Date", "LoanAmountReceived", "FNFName"),
    query(`SELECT ReceivedAmount FROM Bp_SalesLedger
           WHERE DateOfTransaction ${range} AND PaidCondition = 1 AND TransactionStatus = 2`),
    sum("D_MoneyDistribution", "Date", "Path + USG + Echo + XRay + PC + Others"),
    sum("D_ReturnAmountCashOrAdjust", "DateOfReturn", "CashAmountReturn"),
    sum("D_ReferenceCostPaid", "DateOfPaid", "PaidAmount"),
    sum("D_InvestigationExpensesPayment", "DateOfPaid", "PaidAmount", "DName"),
    sum(
      "Ex_ExpensesHead H, Ex_SubExpensesPaid P",
      "DateOfExpenses",
      "Cost",
      "ExpensesHead",
      "AND H.ExpensesId = P.ExpensesId",
    ),
    sum("ReferrerLedger", "Date", "AmountDr", "PatientName", "AND Status = 0"),
    sum(
      "Ex_SalaryExpensesHead H, Ex_SalaryExpensesPaid P",
      "DateOfExpenses",
      "PaidCost",
      "SalaryExpensesHead",
      "AND H.SalaryExpensesId = P.SalaryExpensesId",
    ),
    sum("FNFLoanGiveNReceived", "Date", "LoanAmountGive", "FNFName"),
    sum("CashHandoverManagerToDirector", "DateOfPayment", "TotalAmount"),
    sum(
      "B_BankDepositWithdraw",
      "DateOfDepositCheckIssue",
      "DepositAmount",
      undefined,
      "AND SourceOfDW = 0",
    ),
    sum("Opd_ReturnAmountCashOrAdjust", "DateOfReturn", "CashAmountReturn"),
    query(`SELECT SUM(DepositAmount) - SUM(WithdrawAmount) AS OBalance FROM B_BankDepositWithdraw
           WHERE DateOfDepositCheckIssue < @start GROUP BY DateOfDepositCheckIssue`),
  ]);

  const rows: Line[] = [];
  const add = (naration: unknown, income = 0, cost = 0, note = "") =>
    rows.push({ serialNo: "", naration: String(naration ?? ""), note, income, cost });

  const incomeLine = (label: string, total: number) => total > 0 && add(label, total);
  const costLine = (label: string, total: number) => total > 0 && add(label, 0, total);
  const costList = (list: Row[], suffix = "") =>
    list.forEach((r) => add(`${r.Name ?? ""}${suffix}`, 0, num(r.Amount)));

  // PaymentStatus 0 = cash sales, 1 = due collection
  const payments = (list: Row[], tag: string, cash: string, due: string) =>
    [cash, due].forEach((label, status) => {
      const found = list.filter((r) => num(r.PaymentStatus) === status);
      if (!found.length) return;
      const note = status
        ? ""
        : `${tag} : ${list.length} =  ( ${list[0].DiagnosisId} - ${list.at(-1)?.DiagnosisId} ) `;
      add(
        label,
        found.reduce((total, r) => total + num(r.Amount), 0),
        0,
        note,
      );
    });

  const withdrawTotal = positive(withdraw, "WithdrawAmount");
  const depositTotal = positive(deposit);

  add("INCOME : ");
  if (opening.length) add("Opening Balance : ", positive(opening));
  payments(diagnosis, "T.I", "Invstigation's Cash Sales Income ", "Invstigation's Due Collection");
  misc.forEach((r) => add(r.Name, num(r.Amount)));
  incomeLine("Bank Withdraw", withdrawTotal);

  add("");
  add("OPD INCOME : ");
  payments(opd, "T.O.P.D", "Opd's Cash Sales Income", "Opd's Due Collection");
  fnfIn.forEach((r) => add(r.Name, num(r.Amount)));
  incomeLine("Belt/Pad Income", positive(bp, "ReceivedAmount"));

  add("");
  add("EXPENSES : ");
  costLine("Money Distribution Of Diagnosis", positive(money));
  costLine("Cash Return For Sales Test Return", positive(testReturn));
  costLine("Referer Fee Paid", positive(referFee));
  costList(invest, " // (Inves. Expe.)");
  [expense, referrer, salary, fnfOut].forEach((list) => costList(list));
  costLine("Cash Handover", positive(handover));
  costLine("Bank Deposite", depositTotal);
  costLine("Cash Return For Sales Opd Service Return", positive(opdReturn));

  let serial = 0;
  let totalIncome = 0;
  let totalExpenses = 0;

  for (const r of rows) {
    if (r.income > 0 || r.cost > 0) {
      r.serialNo = ++serial;
      totalIncome += r.income;
      totalExpenses += r.cost;
    }
  }

  const bankOpening = positive(bankBefore, "OBalance");

  return {
    rows,
    totalIncome,
    totalExpenses,
    netSale: totalIncome - totalExpenses,
    bankOpening,
    bankClosing: bankOpening + depositTotal - withdrawTotal,
  };
}

export async function GET(req: NextRequest) {
  await connection(); // Next.js 16: handle at request time

  const start = toIntDate(req.nextUrl.searchParams.get("start"));
  const end = toIntDate(req.nextUrl.searchParams.get("end"));

  if (!start || !end || start > end) {
    return NextResponse.json({ message: "Use ?start=YYYY-MM-DD&end=YYYY-MM-DD" }, { status: 400 });
  }

  try {
    return NextResponse.json(await buildReport(start, end));
  } catch (err) {
    console.error("DailyReceiveAndPaymentBook Outdoor error:", err);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}