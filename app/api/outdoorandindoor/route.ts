import { NextRequest, NextResponse, connection } from "next/server";
import sql from "mssql";
import { getPool } from "@/lib/db";

type Pool = Awaited<ReturnType<typeof getPool>>;

type ReportRow = {
  serialNo: number | "";
  naration: string;
  note: string;
  income: number;
  cost: number;
};

type ReportResult = {
  rows: ReportRow[];
  totalIncome: number;
  totalExpenses: number;
  netSale: number;
  bankOpening: number;
  bankClosing: number;
};

type AmountRow = { Amount?: unknown };
type PaymentRow = { PaymentStatus?: unknown; Amount?: unknown };
type FnfRow = { FNFName?: unknown; Amount?: unknown };
type MiscRevenueRow = { MiscRevenueHead?: unknown; Amount?: unknown };
type BpRow = { ReceivedAmount?: unknown };
type DNameRow = { DName?: unknown; Amount?: unknown };
type ReferrerRow = { PatientName?: unknown; AmountDr?: unknown };
type SalaryRow = { SalaryExpensesHead?: unknown; Amount?: unknown };
type SubHeadRow = { SubExpensesHead?: unknown; Amount?: unknown };
type BankWithdrawRow = { WithdrawAmount?: unknown };
type BankOpeningRow = { OBalance?: unknown };

function hasPermission(code: string) {
  const list =
    process.env.NODE_ENV === "development"
      ? (process.env.DEV_PERMISSIONS ?? "")
      : "";

  return list
    .split(",")
    .map((s) => s.trim())
    .includes(code);
}

// "2026-12-28" -> 20261228, null if invalid
function toIntDate(text: string | null) {
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;

  const d = new Date(`${text}T00:00:00Z`);

  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== text) {
    return null;
  }

  return Number(text.replaceAll("-", ""));
}

function num(value: unknown): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function positiveSum<T>(rows: T[], pick: (row: T) => unknown) {
  let total = 0;
  let has = false;

  for (const row of rows) {
    const value = num(pick(row));
    if (value > 0) {
      total += value;
      has = true;
    }
  }

  return { total, has };
}

function sumWhere<T>(
  rows: T[],
  pick: (row: T) => unknown,
  where?: (row: T) => boolean,
) {
  let total = 0;
  let has = false;

  for (const row of rows) {
    if (where && !where(row)) continue;
    total += num(pick(row));
    has = true;
  }

  return { total, has };
}

async function exec<T>(
  pool: Pool,
  query: string,
  params: Array<[string, number]> = [],
): Promise<T[]> {
  const request = pool.request();

  for (const [name, value] of params) {
    request.input(name, sql.Int, value);
  }

  const result = await request.query(query);
  return result.recordset as T[];
}

async function buildReport(
  pool: Pool,
  start: number,
  end: number,
): Promise<ReportResult> {
  const p = [["start", start]] as Array<[string, number]>;
  const range = [
    ["start", start],
    ["end", end],
  ] as Array<[string, number]>;

  const [
    outdoorOpening,
    indoorOpening,
    diagnosisPayments,
    billPaid0,
    admissions,
    billPaid1,
    billPaid2,
    miscRevenue,
    bankWithdraw,
    opdDiagnosisPayments,
    opdPayments,
    fnfReceived,
    bpSales,
    moneyDistribution,
    returnAmount,
    referenceCostPaid,
    investigationExpenses,
    admissionFeeReturn,
    paymentReturn,
    subExpensesPaid,
    iexSubExpensesPaid,
    referrerLedger,
    salaryExpenses,
    fnfGiven,
    cashHandover,
    bankDeposit,
    mdConsultant,
    mdSurgeon,
    mdAnaesthetist,
    mdDutyDoctor,
    mdReferer,
    mdLapCall,
    mdMedicineShop,
    opdReturnAmount,
    bankOpening,
  ] = await Promise.all([
    exec<AmountRow>(
      pool,
      `SELECT Amount FROM DailyOpeningBalanceC WHERE Date = @start`,
      p,
    ),

    exec<AmountRow>(
      pool,
      `SELECT Amount FROM DailyOpeningBalanceB WHERE Date = @start`,
      p,
    ),

    exec<PaymentRow>(
      pool,
      `SELECT DiagnosisId, DateOfPayment, PaymentStatus, SUM(Amount) AS Amount
       FROM D_DiagnosisCostPaymentOrDueReceived
       WHERE DateOfPayment >= @start AND DateOfPayment <= @end
       GROUP BY DiagnosisId, DateOfPayment, PaymentStatus`,
      range,
    ),

    exec<AmountRow>(
      pool,
      `SELECT DateOfPayment, Amount
       FROM I_BillPreparatedAndPaid
       WHERE PaymentStatus = 0
         AND DateOfPayment >= @start AND DateOfPayment <= @end`,
      range,
    ),

    exec<Record<string, unknown>>(
      pool,
      `SELECT PatientRegeNo, DateOfAdmission
       FROM I_PatientAdmission
       WHERE DateOfAdmission >= @start AND DateOfAdmission <= @end`,
      range,
    ),

    exec<AmountRow>(
      pool,
      `SELECT DateOfPayment, SUM(Amount) AS Amount
       FROM I_BillPreparatedAndPaid
       WHERE PaymentStatus = 1
         AND DateOfPayment >= @start AND DateOfPayment <= @end
       GROUP BY DateOfPayment`,
      range,
    ),

    exec<AmountRow>(
      pool,
      `SELECT DateOfPayment, SUM(Amount) AS Amount
       FROM I_BillPreparatedAndPaid
       WHERE PaymentStatus = 2
         AND DateOfPayment >= @start AND DateOfPayment <= @end
       GROUP BY DateOfPayment`,
      range,
    ),

    exec<MiscRevenueRow>(
      pool,
      `SELECT DateOfAdd, MiscRevenueHead, SUM(Amount) AS Amount
       FROM MiscRevenueHead H, MiscRevenueReceived R
       WHERE H.MiscRevenueId = R.MiscRevenueId
         AND DateOfAdd >= @start AND DateOfAdd <= @end
       GROUP BY DateOfAdd, MiscRevenueHead`,
      range,
    ),

    exec<BankWithdrawRow>(
      pool,
      `SELECT DateOfDepositCheckIssue, WithdrawAmount
       FROM B_BankDepositWithdraw
       WHERE SourceOfDW = 0
         AND DateOfDepositCheckIssue >= @start
         AND DateOfDepositCheckIssue <= @end
         AND Status = 1
       ORDER BY DateOfDepositCheckIssue`,
      range,
    ),

    exec<PaymentRow>(
      pool,
      `SELECT DiagnosisId, DateOfPayment, PaymentStatus, SUM(Amount) AS Amount
       FROM Opd_OpdServiceCostPaymentOrDueReceived
       WHERE DateOfPayment >= @start AND DateOfPayment <= @end
       GROUP BY DiagnosisId, DateOfPayment, PaymentStatus`,
      range,
    ),

    exec<PaymentRow>(
      pool,
      `SELECT DateOfPayment, PaymentStatus, SUM(Amount) AS Amount
       FROM Opd_OpdServiceCostPaymentOrDueReceived
       WHERE DateOfPayment >= @start AND DateOfPayment <= @end
       GROUP BY DateOfPayment, PaymentStatus`,
      range,
    ),

    exec<FnfRow>(
      pool,
      `SELECT FNFName, SUM(LoanAmountReceived) AS Amount
       FROM FNFLoanGiveNReceived
       WHERE Date >= @start AND Date <= @end
       GROUP BY FNFName`,
      range,
    ),

    exec<BpRow>(
      pool,
      `SELECT *
       FROM Bp_SalesLedger
       WHERE DateOfTransaction >= @start AND DateOfTransaction <= @end
         AND PaidCondition = 1
         AND TransactionStatus = 2`,
      range,
    ),

    exec<AmountRow>(
      pool,
      `SELECT Date, SUM(Path + USG + Echo + XRay + PC + Others) AS Amount
       FROM D_MoneyDistribution
       WHERE Date >= @start AND Date <= @end
       GROUP BY Date`,
      range,
    ),

    exec<AmountRow>(
      pool,
      `SELECT DateOfReturn, SUM(CashAmountReturn) AS Amount
       FROM D_ReturnAmountCashOrAdjust
       WHERE DateOfReturn >= @start AND DateOfReturn <= @end
       GROUP BY DateOfReturn`,
      range,
    ),

    exec<AmountRow>(
      pool,
      `SELECT DateOfPaid, PaidAmount AS Amount
       FROM D_ReferenceCostPaid
       WHERE DateOfPaid >= @start AND DateOfPaid <= @end`,
      range,
    ),

    exec<DNameRow>(
      pool,
      `SELECT DName, SUM(PaidAmount) AS Amount
       FROM D_InvestigationExpensesPayment
       WHERE DateOfPaid >= @start AND DateOfPaid <= @end
       GROUP BY DName`,
      range,
    ),

    exec<AmountRow>(
      pool,
      `SELECT DateOfReturn, SUM(ReturnAmount) AS Amount
       FROM I_AdmissionFeeReceived
       WHERE DateOfReturn >= @start AND DateOfReturn <= @end
       GROUP BY DateOfReturn`,
      range,
    ),

    exec<AmountRow>(
      pool,
      `SELECT DateOfReturn, SUM(Amount) AS Amount
       FROM I_PaymentReturn
       WHERE DateOfReturn >= @start AND DateOfReturn <= @end
       GROUP BY DateOfReturn`,
      range,
    ),

    exec<AmountRow>(
      pool,
      `SELECT SubExpensesId, Cost AS Amount
       FROM Ex_SubExpensesPaid
       WHERE DateOfExpenses >= @start AND DateOfExpenses <= @end`,
      range,
    ),

    exec<SubHeadRow>(
      pool,
      `SELECT SubExpensesHead, SUM(Cost) AS Amount
       FROM IEx_SubExpensesPaid P, IEx_SubExpensesHead H
       WHERE P.SubExpensesId = H.SubExpensesId
         AND DateOfExpenses >= @start AND DateOfExpenses <= @end
       GROUP BY SubExpensesHead`,
      range,
    ),

    exec<ReferrerRow>(
      pool,
      `SELECT PatientName, SUM(AmountDr) AS AmountDr
       FROM ReferrerLedger
       WHERE Status = 0
         AND Date >= @start AND Date <= @end
       GROUP BY PatientName`,
      range,
    ),

    exec<SalaryRow>(
      pool,
      `SELECT SalaryExpensesHead, SUM(PaidCost) AS Amount
       FROM Ex_SalaryExpensesHead H, Ex_SalaryExpensesPaid P
       WHERE H.SalaryExpensesId = P.SalaryExpensesId
         AND DateOfExpenses >= @start AND DateOfExpenses <= @end
       GROUP BY SalaryExpensesHead`,
      range,
    ),

    exec<FnfRow>(
      pool,
      `SELECT FNFName, SUM(LoanAmountGive) AS Amount
       FROM FNFLoanGiveNReceived
       WHERE Date >= @start AND Date <= @end
       GROUP BY FNFName`,
      range,
    ),

    exec<AmountRow>(
      pool,
      `SELECT DateOfPayment, SUM(TotalAmount) AS Amount
       FROM CashHandoverManagerToDirector
       WHERE DateOfPayment >= @start AND DateOfPayment <= @end
       GROUP BY DateOfPayment`,
      range,
    ),

    exec<AmountRow>(
      pool,
      `SELECT DateOfDepositCheckIssue, SUM(DepositAmount) AS Amount
       FROM B_BankDepositWithdraw
       WHERE SourceOfDW = 0
         AND DateOfDepositCheckIssue >= @start
         AND DateOfDepositCheckIssue <= @end
       GROUP BY DateOfDepositCheckIssue`,
      range,
    ),

    exec<DNameRow>(
      pool,
      `SELECT DName, SUM(PaidAmount) AS Amount
       FROM I_MD_DistrbuteMoneyPaymentToConsultantDoctor
       WHERE DateOfPaid >= @start AND DateOfPaid <= @end
       GROUP BY DName`,
      range,
    ),

    exec<DNameRow>(
      pool,
      `SELECT DName, SUM(PaidAmount) AS Amount
       FROM I_MD_DistrbuteMoneyPaymentToSurgeonDoctor
       WHERE DateOfPaid >= @start AND DateOfPaid <= @end
       GROUP BY DName`,
      range,
    ),

    exec<DNameRow>(
      pool,
      `SELECT DName, SUM(PaidAmount) AS Amount
       FROM I_MD_DistrbuteMoneyPaymentToAnaesthetistDoctor
       WHERE DateOfPaid >= @start AND DateOfPaid <= @end
       GROUP BY DName`,
      range,
    ),

    exec<DNameRow>(
      pool,
      `SELECT DName, SUM(PaidAmount) AS Amount
       FROM I_MD_DistrbuteMoneyPaymentToDutyDoctor
       WHERE DateOfPaid >= @start AND DateOfPaid <= @end
       GROUP BY DName`,
      range,
    ),

    exec<DNameRow>(
      pool,
      `SELECT DName, SUM(PaidAmount) AS Amount
       FROM I_MD_DistrbuteMoneyPaymentToRefererDoctor
       WHERE DateOfPaid >= @start AND DateOfPaid <= @end
       GROUP BY DName`,
      range,
    ),

    exec<DNameRow>(
      pool,
      `SELECT DName, SUM(PaidAmount) AS Amount
       FROM I_MD_DistrbuteMoneyPaymentToLapCallTeam
       WHERE DateOfPaid >= @start AND DateOfPaid <= @end
       GROUP BY DName`,
      range,
    ),

    exec<DNameRow>(
      pool,
      `SELECT DName, SUM(PaidAmount) AS Amount
       FROM I_MD_DistrbuteMoneyPaymentToMedicineShop
       WHERE DateOfPaid >= @start AND DateOfPaid <= @end
       GROUP BY DName`,
      range,
    ),

    exec<AmountRow>(
      pool,
      `SELECT DateOfReturn, SUM(CashAmountReturn) AS Amount
       FROM Opd_ReturnAmountCashOrAdjust
       WHERE DateOfReturn >= @start AND DateOfReturn <= @end
       GROUP BY DateOfReturn`,
      range,
    ),

    exec<BankOpeningRow>(
      pool,
      `SELECT DateOfDepositCheckIssue,
              (SUM(DepositAmount) - SUM(WithdrawAmount)) AS OBalance
       FROM B_BankDepositWithdraw
       WHERE DateOfDepositCheckIssue < @start
       GROUP BY DateOfDepositCheckIssue`,
      p,
    ),
  ]);

  const rows: ReportRow[] = [];

  const add = (
    naration: string,
    note = "",
    income = 0,
    cost = 0,
  ) => {
    rows.push({ serialNo: "", naration, note, income, cost });
  };

  // ---------------- INCOME ----------------

  add("INCOME : ");

  const outdoor = positiveSum(outdoorOpening, (r) => r.Amount);
  if (outdoorOpening.length > 0) {
    add("Outdoor Opening Balance : ", "", outdoor.total, 0);
  }

  const indoor = positiveSum(indoorOpening, (r) => r.Amount);
  if (indoorOpening.length > 0) {
    add("Indoor Opening Balance : ", "", indoor.total, 0);
  }

  const di = sumWhere(
    diagnosisPayments,
    (r) => r.Amount,
    (r) => num(r.PaymentStatus) === 0,
  );
  if (di.has) {
    add(
      "Invstigation's Cash Sales Income ",
      `Total I. = ${diagnosisPayments.length}`,
      di.total,
      0,
    );
  }

  const di1 = sumWhere(
    diagnosisPayments,
    (r) => r.Amount,
    (r) => num(r.PaymentStatus) === 1,
  );
  if (di1.has) {
    add("Invstigation's Due Collection", "", di1.total, 0);
  }

  add("Hospital's Income : ");

  const haf = positiveSum(billPaid0, (r) => r.Amount);
  if (haf.has) {
    add("Indoor Admission Fee", `Total = ${billPaid0.length}`, haf.total, 0);
  }

  const fii = admissions.length > 0 ? String(admissions.length) : "";

  const ha = positiveSum(billPaid1, (r) => r.Amount);
  if (ha.has) {
    add("Hospital's Advance Income", `T.H.P = ${fii}`, ha.total, 0);
  }

  const h = positiveSum(billPaid2, (r) => r.Amount);
  if (h.has) {
    add("Hospital's Collection", "", h.total, 0);
  }

  for (const r of miscRevenue) {
    add(String(r.MiscRevenueHead ?? ""), "", num(r.Amount), 0);
  }

  const bw = positiveSum(bankWithdraw, (r) => r.WithdrawAmount);
  if (bw.has) {
    add("Bank Withdraw", "", bw.total, 0);
  }

  // ---------------- OPD INCOME ----------------

  add("");
  add("OPD INCOME : ");

  const fo =
    opdDiagnosisPayments.length > 0 ? String(opdDiagnosisPayments.length) : "";

  const si = sumWhere(
    opdPayments,
    (r) => r.Amount,
    (r) => num(r.PaymentStatus) === 0,
  );
  if (si.has) {
    add("Opd's Cash Sales Income", `T.O.P.D : ${fo}`, si.total, 0);
  }

  const si1 = sumWhere(
    opdPayments,
    (r) => r.Amount,
    (r) => num(r.PaymentStatus) === 1,
  );
  if (si1.has) {
    add("Opd's Due Collection", "", si1.total, 0);
  }

  for (const r of fnfReceived) {
    add(String(r.FNFName ?? ""), "", num(r.Amount), 0);
  }

  const bp = positiveSum(bpSales, (r) => r.ReceivedAmount);
  if (bp.has) {
    add("Belt/Pad Income", `Total = ${bpSales.length}`, bp.total, 0);
  }

  // ---------------- EXPENSES ----------------

  add("");
  add("EXPENSES : ");

  const md = positiveSum(moneyDistribution, (r) => r.Amount);
  if (md.has) {
    add("Money Distribution Of Diagnosis", "", 0, md.total);
  }

  const ra = positiveSum(returnAmount, (r) => r.Amount);
  if (ra.has) {
    add("Cash Return For Sales Test Return", "", 0, ra.total);
  }

  const rf = positiveSum(referenceCostPaid, (r) => r.Amount);
  if (rf.has) {
    add("Referer Fee Paid", `Total = ${referenceCostPaid.length}`, 0, rf.total);
  }

  for (const r of investigationExpenses) {
    add(`${r.DName ?? ""} // (Inves. Expe.)`, "", 0, num(r.Amount));
  }

  const afr = positiveSum(admissionFeeReturn, (r) => r.Amount);
  if (afr.has) {
    add("Admission Fee Return", "", 0, afr.total);
  }

  const pr = positiveSum(paymentReturn, (r) => r.Amount);
  if (pr.has) {
    add("Cash Return For Admitated Parient Return", "", 0, pr.total);
  }

  const exp = positiveSum(subExpensesPaid, (r) => r.Amount);
  if (exp.has) {
    add("Total Expenses ", `Total = ${subExpensesPaid.length}`, 0, exp.total);
  }

  for (const r of iexSubExpensesPaid) {
    add(String(r.SubExpensesHead ?? ""), "", 0, num(r.Amount));
  }

  for (const r of referrerLedger) {
    add(String(r.PatientName ?? ""), "", 0, num(r.AmountDr));
  }

  for (const r of salaryExpenses) {
    add(String(r.SalaryExpensesHead ?? ""), "", 0, num(r.Amount));
  }

  for (const r of fnfGiven) {
    add(String(r.FNFName ?? ""), "", 0, num(r.Amount));
  }

  const ch = positiveSum(cashHandover, (r) => r.Amount);
  if (ch.has) {
    add("Cash Handover", "", 0, ch.total);
  }

  const bd = positiveSum(bankDeposit, (r) => r.Amount);
  if (bd.has) {
    add("Bank Deposite", "", 0, bd.total);
  }

  for (const r of mdConsultant) {
    add(`${r.DName ?? ""}//(Consultant Fee)`, "", 0, num(r.Amount));
  }

  for (const r of mdSurgeon) {
    add(`${r.DName ?? ""}//(Surgeon Fee)`, "", 0, num(r.Amount));
  }

  for (const r of mdAnaesthetist) {
    add(`${r.DName ?? ""}//(Anaesthetist Fee)`, "", 0, num(r.Amount));
  }

  for (const r of mdDutyDoctor) {
    add(`${r.DName ?? ""}//(Duty Doctor Fee)`, "", 0, num(r.Amount));
  }

  const irf = positiveSum(mdReferer, (r) => r.Amount);
  if (irf.has) {
    add("Indoor Referer Fee Paid", `Total = ${mdReferer.length}`, 0, irf.total);
  }

  for (const r of mdLapCall) {
    add(`${r.DName ?? ""}//(Lap Call Fee)`, "", 0, num(r.Amount));
  }

  for (const r of mdMedicineShop) {
    add(`${r.DName ?? ""}//(Medicine Shop Paid)`, "", 0, num(r.Amount));
  }

  const sa = positiveSum(opdReturnAmount, (r) => r.Amount);
  if (sa.has) {
    add("Cash Return For Sales Opd Service Return", "", 0, sa.total);
  }

  // ---------------- SERIAL + TOTALS ----------------

  let serial = 0;
  let totalIncome = 0;
  let totalExpenses = 0;

  for (const r of rows) {
    if (r.income > 0 || r.cost > 0) {
      serial += 1;
      r.serialNo = serial;
      totalIncome += r.income;
      totalExpenses += r.cost;
    }
  }

  // ---------------- BANK ----------------

  const bob = positiveSum(bankOpening, (r) => r.OBalance);
  const bankOpeningTotal = bob.has ? bob.total : 0;

  const bdc = positiveSum(bankDeposit, (r) => r.Amount);
  let bankMovement = bdc.has ? bdc.total : 0;

  // Same query as bankWithdraw, matching VB behavior
  const bwc = positiveSum(bankWithdraw, (r) => r.WithdrawAmount);
  if (bwc.has) {
    bankMovement -= bwc.total;
  }

  return {
    rows,
    totalIncome,
    totalExpenses,
    netSale: totalIncome - totalExpenses,
    bankOpening: bankOpeningTotal,
    bankClosing: bankOpeningTotal + bankMovement,
  };
}

export async function GET(req: NextRequest) {
  // if (!hasPermission("181")) {
  //   return NextResponse.json(
  //     { message: "You have no permission to use this page" },
  //     { status: 403 },
  //   );
  // }

  const start = toIntDate(req.nextUrl.searchParams.get("start"));
  const end = toIntDate(req.nextUrl.searchParams.get("end"));

  if (!start || !end || start > end) {
    return NextResponse.json(
      { message: "Use ?start=YYYY-MM-DD&end=YYYY-MM-DD" },
      { status: 400 },
    );
  }

  try {
    const pool = await getPool();
    return NextResponse.json(await buildReport(pool, start, end));
  } catch (err) {
    console.error("DailyReceiveAndPaymentBook error:", err);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}