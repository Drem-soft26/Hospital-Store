"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import { usePathname, useRouter } from "next/navigation";

export interface User {
  OperatorId: number;
  Name: string;
  Designation: number;
  AllowPageNo: string;
  Hint: string | null;
  DiscountPercent: number;
  ActiveDactive: number;
  MobileNo: string | null;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (userData: User) => void;
  logout: () => void;
  isLoggedIn: boolean;
  hasPermission: (pageNo: number) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(
  undefined
);

export default function AuthProvider({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // ==================================================
  // LOAD USER FROM LOCAL STORAGE
  // ==================================================
  useEffect(() => {
    try {
      const savedUser = localStorage.getItem("user");

      console.log("SAVED USER:", savedUser);

      // No user / invalid old value
      if (
        !savedUser ||
        savedUser === "undefined" ||
        savedUser === "null"
      ) {
        localStorage.removeItem("user");
        setUser(null);
        return;
      }

      const parsedUser = JSON.parse(savedUser) as User;

      console.log("PARSED USER:", parsedUser);

      // Validate user
      if (
        !parsedUser ||
        !parsedUser.OperatorId ||
        !parsedUser.Name
      ) {
        console.error("INVALID SAVED USER");

        localStorage.removeItem("user");
        setUser(null);
        return;
      }

      setUser(parsedUser);
    } catch (error) {
      console.error("USER LOAD ERROR:", error);

      localStorage.removeItem("user");
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  // ==================================================
  // ROUTE PROTECTION
  // ==================================================
  useEffect(() => {
    if (loading) return;

    // =========================
    // LOGIN PAGE
    // =========================
    if (pathname === "/login") {
      if (user) {
        router.replace("/dashboard");
      }

      return;
    }

    // =========================
    // HOME PAGE
    // =========================
    if (pathname === "/") {
      if (user) {
        router.replace("/dashboard");
      } else {
        router.replace("/login");
      }

      return;
    }

    // =========================
    // ALL OTHER PAGES
    // =========================
    if (!user) {
      router.replace("/login");
    }
  }, [user, loading, pathname, router]);

  // ==================================================
  // LOGIN
  // ==================================================
  const login = (userData: User) => {
    console.log("AUTH LOGIN USER:", userData);

    if (!userData) {
      console.error(
        "AUTH LOGIN ERROR: userData is undefined"
      );

      return;
    }

    try {
      const userJson = JSON.stringify(userData);

      console.log("USER JSON:", userJson);

      localStorage.setItem("user", userJson);

      setUser(userData);

      router.replace("/dashboard");
    } catch (error) {
      console.error(
        "AUTH LOGIN STORAGE ERROR:",
        error
      );
    }
  };

  // ==================================================
  // LOGOUT
  // ==================================================
  const logout = () => {
    console.log("LOGOUT");

    localStorage.removeItem("user");

    setUser(null);

    router.replace("/login");
  };

  // ==================================================
  // PERMISSION
  // ==================================================
  const hasPermission = (pageNo: number): boolean => {
    if (!user) return false;

    const pages = String(user.AllowPageNo || "")
      .split(",")
      .map((page) => Number(page.trim()))
      .filter((page) => !Number.isNaN(page));

    return pages.includes(pageNo);
  };

  // ==================================================
  // LOADING SCREEN
  // ==================================================
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin mx-auto" />

          <p className="mt-4 text-slate-600">
            Loading...
          </p>
        </div>
      </div>
    );
  }

  // ==================================================
  // PROVIDER
  // ==================================================
  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        logout,
        isLoggedIn: !!user,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// ==================================================
// USE AUTH
// ==================================================
export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      "useAuth must be used inside AuthProvider"
    );
  }

  return context;
}