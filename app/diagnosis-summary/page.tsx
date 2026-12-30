// app/diagnosis-summary/page.tsx
"use client";

import { useEffect, useState } from "react";

// আপনার hospital-এর তথ্য বসান
const HOSPITAL_NAME = "HOSPITAL NAME";
const ADDRESS_1 = "Address";
const MOBILE_NO = "Mobile No";

const MONEY = ["netCost", "discount", "actualCost", "paid", "cashAdjust", "cashReturn", "due"] as const;
type MoneyKey = (typeof MONEY)[number];

type Row = Record<MoneyKey, number> & {
  slNo: number;
  date: string;
  operator: string;
  serial: number;
  patient: string;
  doctor: string;
  referrer: string;
  age: string | number;
  status: string;
};

type Report = { rows: Row[]; start: string; end: string; printedOn: string };

const HEADERS = ["SL.", "Date/User", "D.Id", "Patient Name", "Doctor Name", "Referer Name", "Age",
  "Cost", "Discount", "A. Cost", "C. Paid", "C.Adjust", "C.Return", "Due"];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const todayIso = () => new Date().toLocaleDateString("en-CA"); // yyyy-mm-dd

const formatIso = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
};

const money = (n: number) => (n ? n.toFixed(2) : "");

const cell = "border border-blue-700 px-1 py-0.5 align-top";
const num = `${cell} text-right tabular-nums`;

export default function DiagnosisSummaryPage() {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // cacheComponents চালু থাকায় new Date() render-এর বাইরে রাখা হয়েছে
  useEffect(() => {
    setStart(todayIso());
    setEnd(todayIso());
  }, []);

  async function handleShow(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/diagnosis-summary?start=${start}&end=${end}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setReport({ rows: data.rows, start, end, printedOn: todayIso() });
    } catch (err) {
      setReport(null);
      setError(err instanceof Error ? err.message : "Load failed");
    } finally {
      setLoading(false);
    }
  }

  const rows = report?.rows ?? [];
  const total = Object.fromEntries(
    MONEY.map((key) => [key, rows.reduce((sum, r) => sum + r[key], 0)])
  ) as Record<MoneyKey, number>;
  const closingCash = total.paid - total.cashReturn;

  return (
    <main className="min-h-screen bg-white p-4 text-black print:p-0">
      <style>{`@page { size: A4 landscape; margin: 8mm 8mm 12mm; @bottom-right { content: "Page : " counter(page); font-size: 10px; } }`}</style>

      <form onSubmit={handleShow} className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
        <label className="text-sm">
          Start Date
          <input type="date" required value={start} onChange={(e) => setStart(e.target.value)}
            className="mt-1 block rounded border px-2 py-1" />
        </label>
        <label className="text-sm">
          End Date
          <input type="date" required value={end} min={start} onChange={(e) => setEnd(e.target.value)}
            className="mt-1 block rounded border px-2 py-1" />
        </label>
        <button type="submit" disabled={loading}
          className="rounded bg-blue-700 px-4 py-1.5 text-white disabled:opacity-50">
          {loading ? "Loading..." : "Show"}
        </button>
        <button type="button" disabled={!rows.length} onClick={() => window.print()}
          className="rounded bg-gray-800 px-4 py-1.5 text-white disabled:opacity-50">
          Print
        </button>
      </form>

      {error && <p className="mb-3 text-red-600 print:hidden">{error}</p>}
      {report && !rows.length && <p className="print:hidden">এই date range-এ কোনো data নেই।</p>}

      {report && rows.length > 0 && (
        <>
          <header className="mb-2 hidden text-center text-red-900 print:block">
            <h1 className="text-xl">{HOSPITAL_NAME}</h1>
            <p className="text-sm">{ADDRESS_1}</p>
            <p className="text-sm">{MOBILE_NO}</p>
            <p className="text-sm">Selected Day Wise Summary Of Diagnosis Test Sales</p>
            <p className="text-sm">
              Reporting Date : {formatIso(report.start)} To {formatIso(report.end)} / Printing Date : {formatIso(report.printedOn)}
            </p>
          </header>

          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full border-collapse text-xs print:text-[10px]">
              <thead className="text-blue-700">
                <tr>
                  {HEADERS.map((h) => <th key={h} className={cell}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.slNo} className="break-inside-avoid">
                    <td className={cell}>{r.slNo}</td>
                    <td className={`${cell} whitespace-nowrap`}>{r.date}<br />{r.operator}</td>
                    <td className={num}>{r.serial}</td>
                    <td className={cell}>
                      {r.patient}
                      {r.status && <span className="ml-1 text-green-700 print:hidden">{r.status}</span>}
                    </td>
                    <td className={cell}>{r.doctor}</td>
                    <td className={cell}>{r.referrer}</td>
                    <td className={num}>{r.age}</td>
                    {MONEY.map((key) => <td key={key} className={num}>{money(r[key])}</td>)}
                  </tr>
                ))}
                <tr className="break-inside-avoid font-bold text-blue-700">
                  <td colSpan={7} className={`${cell} text-right`}>Total :</td>
                  {MONEY.map((key) => <td key={key} className={num}>{total[key].toFixed(2)}</td>)}
                </tr>
              </tbody>
            </table>
          </div>

          <p className="mt-2 text-right text-sm font-bold text-blue-700">
            <span className="mr-6 print:hidden">Qty : {rows.length}</span>
            Closing Cash : {closingCash.toFixed(2)}
          </p>

          <div className="mt-14 hidden break-inside-avoid justify-around text-xs text-blue-700 print:flex">
            <span>Accountant</span>
            <span>General Manager</span>
            <span>Proprietor</span>
          </div>
        </>
      )}
    </main>
  );
}