"use client";

import Navbar from "../components/Navbar";
import { useAuth } from "../providers";

export default function DashboardPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-slate-100">

      <main className="p-6">
        <div className="bg-white rounded-2xl shadow p-6">
          <h1 className="text-3xl font-bold text-slate-800">
            Dashboard
          </h1>

          <p className="mt-3 text-slate-600">
            Welcome,{" "}
            <span className="font-semibold">
              {user?.Name}
            </span>
          </p>

          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-blue-50 rounded-xl p-5">
              <p className="text-sm text-slate-500">
                Operator ID
              </p>

              <p className="text-2xl font-bold text-blue-700">
                {user?.OperatorId}
              </p>
            </div>

            <div className="bg-green-50 rounded-xl p-5">
              <p className="text-sm text-slate-500">
                Designation
              </p>

              <p className="text-2xl font-bold text-green-700">
                {user?.Designation}
              </p>
            </div>

            <div className="bg-purple-50 rounded-xl p-5">
              <p className="text-sm text-slate-500">
                Discount
              </p>

              <p className="text-2xl font-bold text-purple-700">
                {user?.DiscountPercent}%
              </p>
            </div>
          </div>

        </div>
      </main>
    </div>
  );
}