// app/api/diagnosis-summary/route.ts
import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getPool } from "@/lib/db"; // আপনার lib/db.ts-এর export অনুযায়ী বদলান

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "2026-12-30" -> 20261230
const toDateInt = (v: string | null) =>
  v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Number(v.replaceAll("-", "")) : null;

// 20261230 -> "30.Dec.2026"
const formatDateInt = (n: number) =>
  `${String(n % 100).padStart(2, "0")}.${MONTHS[(Math.floor(n / 100) % 100) - 1]}.${Math.floor(n / 10000)}`;

const QUERY = `
SELECT D.DateOfDiagnosis, D.DiagnosisId, MonthlySerialNo, PatientRegeNo, PatientName, Y,
       DName, R.RName, NetCost, P.Name AS OperatorName,
       ISNULL(Pm.Discount, 0)   AS Discount,
       ISNULL(Pm.Paid, 0)       AS Paid,
       ISNULL(Rt.CashReturn, 0) AS CashReturn,
       ISNULL(Rt.CashAdjust, 0) AS CashAdjust
FROM D_CostOfDiagnosisTeatSale D
LEFT JOIN DoctorsDetails  O ON D.DoctorId   = O.DoctorId
LEFT JOIN ReferrerDetails R ON D.ReferrerId = R.ReferrerId
LEFT JOIN Pasword         P ON D.OperatorId = P.OperatorId
LEFT JOIN (
    SELECT DiagnosisId, SUM(Discount) AS Discount, SUM(Amount) AS Paid
    FROM D_DiagnosisCostPaymentOrDueReceived
    WHERE DateOfPayment BETWEEN @start AND @end
    GROUP BY DiagnosisId
) Pm ON Pm.DiagnosisId = D.DiagnosisId
LEFT JOIN (
    SELECT DiagnosisId, SUM(CashAmountReturn) AS CashReturn, SUM(DueAmountAdjust) AS CashAdjust
    FROM D_ReturnAmountCashOrAdjust
    WHERE DateOfReturn BETWEEN @start AND @end
    GROUP BY DiagnosisId
) Rt ON Rt.DiagnosisId = D.DiagnosisId
WHERE D.DateOfDiagnosis BETWEEN @start AND @end
ORDER BY D.DateOfDiagnosis, D.DiagnosisId`;

export async function GET(req: NextRequest) {
  const start = toDateInt(req.nextUrl.searchParams.get("start"));
  const end = toDateInt(req.nextUrl.searchParams.get("end"));

  if (!start || !end || start > end) {
    return NextResponse.json({ error: "সঠিক Start ও End date দিন" }, { status: 400 });
  }

  try {
    const pool = await getPool();
    const result = await pool
      .request()
      .input("start", sql.Int, start)
      .input("end", sql.Int, end)
      .query(QUERY);

    const rows = result.recordset.map((r: any, i: number) => {
      const netCost = Number(r.NetCost ?? 0);
      const discount = Math.round(Number(r.Discount));
      const paid = Math.round(Number(r.Paid));
      const cashAdjust = Math.round(Number(r.CashAdjust));
      const cashReturn = Math.round(Number(r.CashReturn));
      const actualCost = netCost - discount;

      return {
        slNo: i + 1,
        date: formatDateInt(r.DateOfDiagnosis),
        operator: r.OperatorName,
        serial: r.MonthlySerialNo,
        patient: r.PatientName,
        doctor: r.DName,
        referrer: r.RName,
        age: r.Y,
        netCost,
        discount,
        actualCost,
        paid,
        cashAdjust,
        cashReturn,
        due: actualCost - (paid + cashAdjust),
        status: Number(r.PatientRegeNo) === 0 ? "" : "Adm..",
      };
    });

    return NextResponse.json({ rows });
  } catch (err) {
    console.error("diagnosis-summary:", err);
    return NextResponse.json({ error: "Database থেকে data আনা যায়নি" }, { status: 500 });
  }
}