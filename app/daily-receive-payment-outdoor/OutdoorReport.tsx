"use client";

import { json } from "node:stream/consumers";
import { useEffect, useState } from "react";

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

const HOSPITAL_NAME =
  process.env.NEXT_PUBLIC_HOSPITAL_NAME || "Hospital Name";

const ADDRESS_1 =
  process.env.NEXT_PUBLIC_HOSPITAL_ADDRESS_1 || "";

const ADDRESS_2 =
  process.env.NEXT_PUBLIC_HOSPITAL_ADDRESS_2 || "";

function today() {
  const d = new Date();

  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");

  return `${y}-${m}-${day}`;
}

function formatNumber(value: number) {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDate(text: string) {
  const [y, m, d] = text.split("-").map(Number);

  const date = new Date(y, m - 1, d);

  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function OutdoorReport() {
  /*
   * IMPORTANT:
   * Do not use today() inside useState initialization.
   * Next.js 16 prerenders Client Components.
   */
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");

  const [range, setRange] = useState({
    start: "",
    end: "",
  });

  const [printingDate, setPrintingDate] = useState("");

  const [data, setData] = useState<ReportResult | null>(null);

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState("");

  /*
   * Current date is calculated only in the browser
   * after the component has mounted.
   */
  useEffect(() => {
    const currentDate = today();

    setStart(currentDate);
    setEnd(currentDate);

    setRange({
      start: currentDate,
      end: currentDate,
    });

    setPrintingDate(currentDate);
  }, []);

  async function showReport() {
    if (!start || !end) {
      setError("Please select Start Date and End Date.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const res = await fetch(
        `/api/outdoor?start=${encodeURIComponent(
          start,
        )}&end=${encodeURIComponent(end)}`,
        {
          cache: "no-store",
        },
      );

      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        setData(null);
        setError(
          json.message || `Request failed (${res.status})`,
        );

        return;
      }

      setData(json as ReportResult);

      setRange({
        start,
        end,
      });

      /*
       * Update printing date when report is shown.
       */
      setPrintingDate(today());
    } catch (err) {
      console.error(err);

      setData(null);
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }
console.log(data)
  return (
    <div className="min-h-screen bg-gray-100 p-4 text-black print:bg-white print:p-0">
      <style jsx global>{`
        @media print {
          @page {
            size: 800.27pt 1100pt;
            margin: 20pt 75pt 35pt 65pt;
          }
        }
      `}</style>

      {/* Controls */}
      <div className="mb-4 flex flex-wrap items-end gap-3 rounded bg-white p-4 shadow print:hidden">
        <div>
          <label className="mb-1 block text-sm font-medium">
            Start Date
          </label>

          <input
            type="date"
            value={start}
            onChange={(e) => setStart(e.target.value)}
            className="rounded border border-gray-300 px-3 py-2"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">
            End Date
          </label>

          <input
            type="date"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            className="rounded border border-gray-300 px-3 py-2"
          />
        </div>

        <button
          type="button"
          onClick={showReport}
          disabled={loading || !start || !end}
          className="rounded bg-blue-600 px-5 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {loading ? "Loading..." : "Show"}
        </button>

        <button
          type="button"
          onClick={() => window.print()}
          disabled={!data}
          className="rounded bg-gray-700 px-5 py-2 font-medium text-white hover:bg-gray-800 disabled:opacity-60"
        >
          Print
        </button>
      </div>

      {/* Error */}
      {error && (
        <div className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-red-700 print:hidden">
          {error}
        </div>
      )}

      {/* Report */}
      {data && (
        <div className="mx-auto max-w-4xl bg-white p-6 shadow print:max-w-none print:p-0 print:shadow-none">
          {/* Print header */}
          <div className="mb-4 text-center">
            <h1 className="text-2xl font-bold text-red-900">
              {HOSPITAL_NAME}
            </h1>

            {ADDRESS_1 && (
              <p className="text-sm">{ADDRESS_1}</p>
            )}

            {ADDRESS_2 && (
              <p className="text-sm">{ADDRESS_2}</p>
            )}

            <h2 className="mt-3 text-lg font-bold text-red-900">
              Receive And Payment Book For Outdoor
            </h2>

            <div className="mt-1 flex justify-between text-xs">
              <span>
                Transaction Date :{" "}
                {range.start
                  ? formatDate(range.start)
                  : ""}{" "}
                To{" "}
                {range.end
                  ? formatDate(range.end)
                  : ""}
              </span>

              <span>
                Printing Date :{" "}
                {printingDate
                  ? formatDate(printingDate)
                  : ""}
              </span>
            </div>
          </div>

          {/* Table */}
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-y border-blue-700 text-blue-700">
                <th className="w-16 px-2 py-1 text-left">
                  Sl.No.
                </th>

                <th className="px-2 py-1 text-left">
                  Particular
                </th>

                <th className="w-36 px-2 py-1 text-left">
                  Note / Qty.
                </th>

                <th className="w-32 px-2 py-1 text-right">
                  Credit(Tk.)
                </th>

                <th className="w-32 px-2 py-1 text-right">
                  Debit(Tk.)
                </th>
              </tr>
            </thead>

            <tbody>
              {data.rows.map((row, index) => {
                const isEmpty =
                  !row.naration &&
                  row.income === 0 &&
                  row.cost === 0;

                if (isEmpty) {
                  return (
                    <tr key={index}>
                      <td
                        colSpan={5}
                        className="h-4 border-b border-blue-700"
                      />
                    </tr>
                  );
                }

                const isHeader =
                  row.serialNo === "" &&
                  row.income === 0 &&
                  row.cost === 0 &&
                  row.naration.trim().endsWith(":");

                return (
                  <tr
                    key={index}
                    className={
                      isHeader
                        ? "bg-gray-100 font-bold"
                        : "border-b border-blue-700"
                    }
                  >
                    <td className="px-2 py-1">
                      {row.serialNo}
                    </td>

                    <td className="px-2 py-1">
                      {row.naration}
                    </td>

                    <td className="px-2 py-1">
                      {row.note}
                    </td>

                    <td className="px-2 py-1 text-right">
                      {row.income > 0
                        ? formatNumber(row.income)
                        : ""}
                    </td>

                    <td className="px-2 py-1 text-right">
                      {row.cost > 0
                        ? formatNumber(row.cost)
                        : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Totals */}
          <div className="mt-4 ml-auto w-full max-w-md space-y-1 text-sm font-bold">
            <div className="flex justify-between">
              <span>Total Credit (Income)</span>

              <span>
                {formatNumber(data.totalIncome)}
              </span>
            </div>

            <div className="flex justify-between border-b border-blue-700 pb-1">
              <span>Total Debit (Expenses)</span>

              <span>
                {formatNumber(data.totalExpenses)}
              </span>
            </div>

            <div className="flex justify-between pt-1">
              <span>Closing Balance Of Cash</span>

              <span>
                {formatNumber(data.netSale)}
              </span>
            </div>

            <div className="flex justify-between">
              <span>Opening Balance Of Bank</span>

              <span>
                {formatNumber(data.bankOpening)}
              </span>
            </div>

            <div className="flex justify-between">
              <span>Closing Balance Of Bank</span>

              <span>
                {formatNumber(data.bankClosing)}
              </span>
            </div>
          </div>

          {/* Signatures - print only */}
          <div className="mt-16 hidden grid-cols-4 gap-4 text-center text-xs print:grid">
            <div>Prepared By</div>
            <div>Manager Accounts</div>
            <div>Director Finance</div>
            <div>Managing Director</div>
          </div>
        </div>
      )}
    </div>
  );
}