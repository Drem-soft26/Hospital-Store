import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getPool } from "@/lib/db";

type Row = Record<string, unknown>;
type Line = { serialNo: number | ""; naration: string; note: string; income: number; cost: number };

const num = (v: unknown) => Number(v) || 0;
const total = (rows: Row[], key = "Amount") => rows.reduce((t, r) => t + num(r[key]), 0);

// only positive values are added (same as the VB logic)
const positive = (rows: Row[], key = "Amount") =>
  rows.reduce((t, r) => t + Math.max(num(r[key]), 0), 0);

// "2026-12-28" -> 20261228, null if invalid
function toIntDate(text: string | null) {
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const d = new Date(`${text}T00:00:00Z`);
  const valid = !Number.isNaN(d.getTime()) && d.toISOString().startsWith(text);
  return valid ? Number(text.replaceAll("-", "")) : null;
}

// like Promise.all, but each result keeps its name
async function named<K extends string>(jobs: Record<K, Promise<Row[]>>) {
  const entries = await Promise.all(
    Object.entries<Promise<Row[]>>(jobs).map(async ([key, job]) => [key, await job] as const),
  );
  return Object.fromEntries(entries) as Record<K, Row[]>;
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

  // every matching row
  const list = (cols: string, table: string, date: string, extra = "") =>
    query(`SELECT ${cols} FROM ${table} WHERE ${date} ${range} ${extra}`);

  // SUM grouped by name, or by date when no name is given
  const sum = (table: string, date: string, expr: string, name?: string, extra = "") =>
    query(`SELECT ${name ? `${name} AS Name,` : ""} SUM(${expr}) AS Amount
           FROM ${table} WHERE ${date} ${range} ${extra} GROUP BY ${name ?? date}`);

  const opening = (type: "B" | "C") =>
    query(`SELECT Amount FROM DailyOpeningBalance${type} WHERE Date = @start`);

  const payment = (table: string) =>
    query(`SELECT PaymentStatus, SUM(Amount) AS Amount FROM ${table}
           WHERE DateOfPayment ${range} GROUP BY DiagnosisId, DateOfPayment, PaymentStatus`);

  const bill = "I_BillPreparatedAndPaid";

  const doctor = (to: string) =>
    sum(`I_MD_DistrbuteMoneyPaymentTo${to}`, "DateOfPaid", "PaidAmount", "DName");

  const d = await named({
    outdoorOpening: opening("C"),
    indoorOpening: opening("B"),
    diagnosis: payment("D_DiagnosisCostPaymentOrDueReceived"),
    admissionFee: list("Amount", bill, "DateOfPayment", "AND PaymentStatus = 0"),
    admissions: list("PatientRegeNo", "I_PatientAdmission", "DateOfAdmission"),
    advance: sum(bill, "DateOfPayment", "Amount", undefined, "AND PaymentStatus = 1"),
    collection: sum(bill, "DateOfPayment", "Amount", undefined, "AND PaymentStatus = 2"),
    misc: query(`SELECT MiscRevenueHead AS Name, SUM(Amount) AS Amount
                 FROM MiscRevenueHead H, MiscRevenueReceived R
                 WHERE H.MiscRevenueId = R.MiscRevenueId AND DateOfAdd ${range}
                 GROUP BY DateOfAdd, MiscRevenueHead`),
    withdraw: list(
      "WithdrawAmount",
      "B_BankDepositWithdraw",
      "DateOfDepositCheckIssue",
      "AND SourceOfDW = 0 AND Status = 1",
    ),
    opd: payment("Opd_OpdServiceCostPaymentOrDueReceived"),
    fnfIn: sum("FNFLoanGiveNReceived", "Date", "LoanAmountReceived", "FNFName"),
    beltPad: list(
      "ReceivedAmount",
      "Bp_SalesLedger",
      "DateOfTransaction",
      "AND PaidCondition = 1 AND TransactionStatus = 2",
    ),
    money: sum("D_MoneyDistribution", "Date", "Path + USG + Echo + XRay + PC + Others"),
    testReturn: sum("D_ReturnAmountCashOrAdjust", "DateOfReturn", "CashAmountReturn"),
    referFee: list("PaidAmount AS Amount", "D_ReferenceCostPaid", "DateOfPaid"),
    invest: sum("D_InvestigationExpensesPayment", "DateOfPaid", "PaidAmount", "DName"),
    admissionReturn: sum("I_AdmissionFeeReceived", "DateOfReturn", "ReturnAmount"),
    patientReturn: sum("I_PaymentReturn", "DateOfReturn", "Amount"),
    expense: list("Cost AS Amount", "Ex_SubExpensesPaid", "DateOfExpenses"),
    indoorExpense: sum(
      "IEx_SubExpensesPaid P, IEx_SubExpensesHead H",
      "DateOfExpenses",
      "Cost",
      "SubExpensesHead",
      "AND P.SubExpensesId = H.SubExpensesId",
    ),
    referrer: sum("ReferrerLedger", "Date", "AmountDr", "PatientName", "AND Status = 0"),
    salary: sum(
      "Ex_SalaryExpensesHead H, Ex_SalaryExpensesPaid P",
      "DateOfExpenses",
      "PaidCost",
      "SalaryExpensesHead",
      "AND H.SalaryExpensesId = P.SalaryExpensesId",
    ),
    fnfOut: sum("FNFLoanGiveNReceived", "Date", "LoanAmountGive", "FNFName"),
    handover: sum("CashHandoverManagerToDirector", "DateOfPayment", "TotalAmount"),
    deposit: sum(
      "B_BankDepositWithdraw",
      "DateOfDepositCheckIssue",
      "DepositAmount",
      undefined,
      "AND SourceOfDW = 0",
    ),
    consultant: doctor("ConsultantDoctor"),
    surgeon: doctor("SurgeonDoctor"),
    anaesthetist: doctor("AnaesthetistDoctor"),
    dutyDoctor: doctor("DutyDoctor"),
    indoorReferer: doctor("RefererDoctor"),
    lapCall: doctor("LapCallTeam"),
    medicineShop: doctor("MedicineShop"),
    opdReturn: sum("Opd_ReturnAmountCashOrAdjust", "DateOfReturn", "CashAmountReturn"),
    bankBefore: query(`SELECT SUM(DepositAmount) - SUM(WithdrawAmount) AS OBalance
                       FROM B_BankDepositWithdraw WHERE DateOfDepositCheckIssue < @start
                       GROUP BY DateOfDepositCheckIssue`),
  });

  const rows: Line[] = [];
  const add = (naration: unknown, income = 0, cost = 0, note = "") =>
    rows.push({ serialNo: "", naration: String(naration ?? ""), note, income, cost });

  const count = (items: Row[]) => `Total = ${items.length}`;
  const incomeLine = (label: string, amount: number, note = "") =>
    amount > 0 && add(label, amount, 0, note);
  const costLine = (label: string, amount: number, note = "") =>
    amount > 0 && add(label, 0, amount, note);
  const incomeList = (items: Row[]) => items.forEach((r) => add(r.Name, num(r.Amount)));
  const costList = (items: Row[], suffix = "") =>
    items.forEach((r) => add(`${r.Name ?? ""}${suffix}`, 0, num(r.Amount)));

  // PaymentStatus 0 = cash sales, 1 = due collection
  const payments = (items: Row[], cash: string, due: string, note: string) =>
    [cash, due].forEach((label, status) => {
      const found = items.filter((r) => num(r.PaymentStatus) === status);
      if (found.length) add(label, total(found), 0, status ? "" : note);
    });

  const withdrawTotal = positive(d.withdraw, "WithdrawAmount");
  const depositTotal = positive(d.deposit);

  // ---------- INCOME ----------
  add("INCOME : ");
  if (d.outdoorOpening.length) add("Outdoor Opening Balance : ", positive(d.outdoorOpening));
  if (d.indoorOpening.length) add("Indoor Opening Balance : ", positive(d.indoorOpening));
  payments(
    d.diagnosis,
    "Invstigation's Cash Sales Income ",
    "Invstigation's Due Collection",
    `Total I. = ${d.diagnosis.length}`,
  );

  add("Hospital's Income : ");
  incomeLine("Indoor Admission Fee", positive(d.admissionFee), count(d.admissionFee));
  incomeLine(
    "Hospital's Advance Income",
    positive(d.advance),
    `T.H.P = ${d.admissions.length || ""}`,
  );
  incomeLine("Hospital's Collection", positive(d.collection));
  incomeList(d.misc);
  incomeLine("Bank Withdraw", withdrawTotal);

  // ---------- OPD INCOME ----------
  add("");
  add("OPD INCOME : ");
  payments(d.opd, "Opd's Cash Sales Income", "Opd's Due Collection", `T.O.P.D : ${d.opd.length}`);
  incomeList(d.fnfIn);
  incomeLine("Belt/Pad Income", positive(d.beltPad, "ReceivedAmount"), count(d.beltPad));

  // ---------- EXPENSES ----------
  add("");
  add("EXPENSES : ");
  costLine("Money Distribution Of Diagnosis", positive(d.money));
  costLine("Cash Return For Sales Test Return", positive(d.testReturn));
  costLine("Referer Fee Paid", positive(d.referFee), count(d.referFee));
  costList(d.invest, " // (Inves. Expe.)");
  costLine("Admission Fee Return", positive(d.admissionReturn));
  costLine("Cash Return For Admitated Parient Return", positive(d.patientReturn));
  costLine("Total Expenses ", positive(d.expense), count(d.expense));
  [d.indoorExpense, d.referrer, d.salary, d.fnfOut].forEach((items) => costList(items));
  costLine("Cash Handover", positive(d.handover));
  costLine("Bank Deposite", depositTotal);
  costList(d.consultant, "//(Consultant Fee)");
  costList(d.surgeon, "//(Surgeon Fee)");
  costList(d.anaesthetist, "//(Anaesthetist Fee)");
  costList(d.dutyDoctor, "//(Duty Doctor Fee)");
  costLine("Indoor Referer Fee Paid", positive(d.indoorReferer), count(d.indoorReferer));
  costList(d.lapCall, "//(Lap Call Fee)");
  costList(d.medicineShop, "//(Medicine Shop Paid)");
  costLine("Cash Return For Sales Opd Service Return", positive(d.opdReturn));

  // ---------- SERIAL + TOTALS ----------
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

  const bankOpening = positive(d.bankBefore, "OBalance");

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
  const start = toIntDate(req.nextUrl.searchParams.get("start"));
  const end = toIntDate(req.nextUrl.searchParams.get("end"));

  if (!start || !end || start > end) {
    return NextResponse.json({ message: "Use ?start=YYYY-MM-DD&end=YYYY-MM-DD" }, { status: 400 });
  }

  try {
    return NextResponse.json(await buildReport(start, end));
  } catch (err) {
    console.error("DailyReceiveAndPaymentBook error:", err);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}