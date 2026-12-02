import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, Images, FolderOpen, ScanSearch,
  LogOut, Menu, X, ChevronDown,
  Sparkles, BarChart2, Layers, Wand2, FlaskConical,
  Sun, Moon, Bell,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useTheme } from "../contexts/ThemeContext";

const navItems = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/gallery", label: "Gallery", icon: Images },
  { to: "/categories", label: "Categories", icon: FolderOpen },
  { to: "/search", label: "AI Search", icon: ScanSearch },
  { to: "/studio", label: "Image Studio", icon: Wand2 },
  { to: "/features", label: "Descriptors", icon: Layers },
  { to: "/evaluation", label: "Evaluation", icon: FlaskConical },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const { theme, toggle: toggleTheme } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const nav = useNavigate();
  const isDark = theme === "dark";

  const handleLogout = () => { logout(); nav("/login"); };


  const SidebarContent = () => (
    <div className="flex h-full flex-col" style={{ background: isDark ? "#0f1420" : "#ffffff" }}>
      {/* Logo */}
      <div className="flex items-center gap-3 px-4 py-5" style={{ borderBottom: `1px solid ${isDark ? "#1a2638" : "#f1f5f9"}` }}>
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-gradient shadow-brand-glow">
          <Sparkles size={18} className="text-white" />
        </div>
        <div>
          <div className="text-sm font-bold leading-tight" style={{ color: isDark ? "#f1f5f9" : "#202124" }}>
            Intelligent Photo
          </div>
          <div className="text-[10px] leading-tight" style={{ color: isDark ? "#64748b" : "#80868B" }}>
            CBIR · AI-powered
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
        {navItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to} to={to} end={end}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <Icon size={18} strokeWidth={1.8} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Bottom */}

      <div className="px-3 py-4 space-y-1" style={{ borderTop: `1px solid ${isDark ? "#1a2638" : "#f1f5f9"}` }}>
        {/* Theme toggle */}
        <button onClick={toggleTheme} className="nav-item w-full text-left">
          {isDark
            ? <Sun size={18} strokeWidth={1.8} />
            : <Moon size={18} strokeWidth={1.8} />}
          <span>{isDark ? "Light mode" : "Dark mode"}</span>
        </button>

        {/* User */}
        <div className="mt-2 flex items-center gap-3 rounded-xl px-3 py-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-xs font-bold text-white shadow-sm">
            {user?.username?.[0]?.toUpperCase() ?? "U"}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium" style={{ color: isDark ? "#f1f5f9" : "#202124" }}>
              {user?.username}
            </div>
            <div className="truncate text-xs" style={{ color: isDark ? "#64748b" : "#80868B" }}>
              {user?.email}
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="btn-ghost btn-icon rounded-lg p-1 text-danger hover:bg-red-50 dark:hover:bg-red-900/20"
            title="Sign out"
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </div>

  );

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: isDark ? "#0f1420" : "#F8FAFD" }}>
      {/* Desktop sidebar */}
      <aside
        className="hidden w-60 shrink-0 md:flex md:flex-col"
        style={{ borderRight: `1px solid ${isDark ? "#1a2638" : "#f1f5f9"}` }}
      >
        <SidebarContent />
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 backdrop-blur-sm"
            style={{ background: "rgba(15,20,32,0.7)" }}
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="absolute left-0 top-0 h-full w-64 shadow-modal animate-scale-in">
            <button
              className="absolute right-3 top-3 btn-ghost btn-icon z-10"
              onClick={() => setSidebarOpen(false)}
            >
              <X size={18} />
            </button>
            <SidebarContent />
          </aside>
        </div>
      )}


      {/* Main */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {/* Top navbar */}
        <header
          className="flex h-14 shrink-0 items-center gap-3 px-4 backdrop-blur-sm"
          style={{
            background: isDark ? "rgba(15,20,32,0.9)" : "rgba(255,255,255,0.9)",
            borderBottom: `1px solid ${isDark ? "#1a2638" : "#f1f5f9"}`,
          }}
        >
          <button
            className="btn-ghost btn-icon md:hidden"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu size={20} />
          </button>

          {/* Search bar */}
          <div className="relative flex-1 max-w-md">
            <ScanSearch size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
            <input
              className="w-full rounded-xl border py-2 pl-9 pr-4 text-sm placeholder:text-text-muted
                         focus:outline-none focus:ring-2 transition-all cursor-pointer topbar-search"
              style={{
                background: isDark ? "#1a2235" : "#f8fafd",
                borderColor: isDark ? "#1f2d45" : "#e8f0fe",
                color: isDark ? "#cbd5e1" : "#202124",
              }}
              placeholder="Search images, albums…"
              onClick={() => nav("/gallery")}
              readOnly
            />

          </div>

          <div className="ml-auto flex items-center gap-1">
            {/* Theme toggle */}
            <button
              onClick={toggleTheme}
              className="btn-ghost btn-icon"
              title={isDark ? "Switch to light mode" : "Switch to dark mode"}
            >
              {isDark
                ? <Sun size={17} strokeWidth={1.8} />
                : <Moon size={17} strokeWidth={1.8} />}
            </button>

            {/* User avatar / dropdown */}
            <div className="relative">
              <button
                className="flex items-center gap-2 rounded-xl px-2 py-1.5 transition-colors"
                style={{ ":hover": {} } as React.CSSProperties}
                onMouseEnter={(e) => (e.currentTarget.style.background = isDark ? "#1a2235" : "#f8fafd")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                onClick={() => setUserMenuOpen((v) => !v)}
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-gradient text-xs font-bold text-white shadow-sm">
                  {user?.username?.[0]?.toUpperCase() ?? "U"}
                </div>

                <ChevronDown
                  size={14}
                  className={`hidden sm:block text-text-muted transition-transform duration-200 ${userMenuOpen ? "rotate-180" : ""}`}
                />
              </button>

              {userMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setUserMenuOpen(false)} />
                  <div
                    className="absolute right-0 top-full z-20 mt-2 w-48 rounded-2xl shadow-modal animate-scale-in"
                    style={{
                      background: isDark ? "#161d2e" : "#ffffff",
                      border: `1px solid ${isDark ? "#1f2d45" : "#e8f0fe"}`,
                    }}
                  >
                    <div className="p-2">
                      <div className="px-3 py-2">
                        <div className="text-sm font-medium" style={{ color: isDark ? "#f1f5f9" : "#202124" }}>
                          {user?.username}
                        </div>
                        <div className="text-xs truncate" style={{ color: isDark ? "#64748b" : "#80868B" }}>
                          {user?.email}
                        </div>
                      </div>
                      <div className="my-1 h-px" style={{ background: isDark ? "#1f2d45" : "#f1f5f9" }} />
                      <button
                        className="nav-item w-full text-left text-danger hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-danger"
                        onClick={handleLogout}
                      >
                        <LogOut size={15} />
                        <span>Sign out</span>

                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-7xl space-y-6 p-5 md:p-6 animate-fade-up">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
