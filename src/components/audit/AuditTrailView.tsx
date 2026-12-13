"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { SerializedAuditLog } from "@/features/audit/format";
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  Filter,
  Search,
  ShieldAlert,
  AlertTriangle,
  Store,
  X,
} from "lucide-react";

export interface AuditTrailViewProps {
  title: string;
  subtitle: string;
  basePath: string;
  exportBasePath: string;
  categories: readonly string[];
  logs: SerializedAuditLog[];
  total: number;
  page: number;
  totalPages: number;
  stats: {
    total: number;
    success: number;
    failure: number;
    denied: number;
  };
  activeCategory: string;
  activeOutcome: string;
  activeSearch: string;
  showTenantColumn?: boolean;
}

function formatUtcTimestamp(iso: string): string {
  if (!iso || iso.length < 19) return iso;
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC`;
}

function buildQueryHref(
  basePath: string,
  params: {
    category?: string;
    outcome?: string;
    search?: string;
    page?: number;
    format?: "csv" | "json";
  },
): string {
  const qs = new URLSearchParams();
  if (params.category && params.category !== "all") qs.set("category", params.category);
  if (params.outcome && params.outcome !== "all") qs.set("outcome", params.outcome);
  if (params.search && params.search.trim()) qs.set("search", params.search.trim());
  if (params.page && params.page > 1) qs.set("page", String(params.page));
  if (params.format) qs.set("format", params.format);

  const str = qs.toString();
  return str ? `${basePath}?${str}` : basePath;
}

function getCategoryStyle(category: string): string {
  switch (category) {
    case "security":
      return "bg-rose-50 text-rose-700 border border-rose-200";
    case "admin":
      return "bg-indigo-50 text-indigo-700 border border-indigo-200";
    case "commerce":
      return "bg-emerald-50 text-emerald-700 border border-emerald-200";
    case "billing":
      return "bg-amber-50 text-amber-700 border border-amber-200";
    case "platform":
      return "bg-purple-50 text-purple-700 border border-purple-200";
    default:
      return "bg-slate-100 text-slate-700";
  }
}

export function AuditTrailView({
  title,
  subtitle,
  basePath,
  exportBasePath,
  categories,
  logs,
  total,
  page,
  totalPages,
  stats,
  activeCategory,
  activeOutcome,
  activeSearch,
  showTenantColumn = false,
}: AuditTrailViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const csvHref = buildQueryHref(exportBasePath, {
    category: activeCategory,
    outcome: activeOutcome,
    search: activeSearch,
    format: "csv",
  });

  const jsonHref = buildQueryHref(exportBasePath, {
    category: activeCategory,
    outcome: activeOutcome,
    search: activeSearch,
    format: "json",
  });

  const hasActiveFilters =
    activeCategory !== "all" || activeOutcome !== "all" || activeSearch.trim().length > 0;

  return (
    <div className="space-y-6">
      {/* Header + Export Actions */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            {title}
          </h1>
          <p className="text-sm text-slate-500 mt-1">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="neutral" className="text-xs font-mono py-1 px-3">
            {total} Matching Events
          </Badge>
          <a
            href={csvHref}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs"
          >
            <Download className="w-3.5 h-3.5 text-indigo-600" />
            Export CSV
          </a>
          <a
            href={jsonHref}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            JSON
          </a>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Total Events</p>
              <p className="text-2xl font-extrabold text-slate-900 mt-0.5">{stats.total}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Activity className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Succeeded</p>
              <p className="text-2xl font-extrabold text-emerald-700 mt-0.5">{stats.success}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Denied / Blocked</p>
              <p className="text-2xl font-extrabold text-rose-700 mt-0.5">{stats.denied}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <ShieldAlert className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Failures</p>
              <p className="text-2xl font-extrabold text-amber-700 mt-0.5">{stats.failure}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters Card */}
      <Card>
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Category Filter Chips */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0">
              <Filter className="w-4 h-4 text-slate-400 mr-1 shrink-0" />
              {categories.map((c) => {
                const isSelected = activeCategory === c;
                const href = buildQueryHref(basePath, {
                  category: c,
                  outcome: activeOutcome,
                  search: activeSearch,
                });

                return (
                  <Link
                    key={c}
                    href={href}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider transition-colors shrink-0 ${
                      isSelected
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {c}
                  </Link>
                );
              })}
            </div>

            {/* Outcome Filter Chips */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-medium text-slate-500 mr-1">Outcome:</span>
              {(["all", "success", "denied", "failure"] as const).map((o) => {
                const isSelected = activeOutcome === o;
                const href = buildQueryHref(basePath, {
                  category: activeCategory,
                  outcome: o,
                  search: activeSearch,
                });

                return (
                  <Link
                    key={o}
                    href={href}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold capitalize transition-colors ${
                      isSelected
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {o}
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Search Bar */}
          <form method="GET" action={basePath} className="flex flex-col sm:flex-row gap-2">
            {activeCategory !== "all" && (
              <input type="hidden" name="category" value={activeCategory} />
            )}
            {activeOutcome !== "all" && (
              <input type="hidden" name="outcome" value={activeOutcome} />
            )}

            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                name="search"
                defaultValue={activeSearch}
                placeholder="Search action, actor email, target ID, or request ID..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                Search
              </button>
              {hasActiveFilters && (
                <Link
                  href={basePath}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  Clear
                </Link>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Audit Log Table */}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] font-bold border-b border-slate-200">
                <tr>
                  <th className="px-3 sm:px-5 py-3 sm:py-3.5">Timestamp</th>
                  {showTenantColumn && <th className="px-3 sm:px-5 py-3 sm:py-3.5">Store</th>}
                  <th className="px-3 sm:px-5 py-3 sm:py-3.5">Category</th>
                  <th className="px-3 sm:px-5 py-3 sm:py-3.5">Action</th>
                  <th className="px-3 sm:px-5 py-3 sm:py-3.5">Outcome</th>
                  <th className="px-3 sm:px-5 py-3 sm:py-3.5">Actor</th>
                  <th className="px-3 sm:px-5 py-3 sm:py-3.5">Target</th>
                  <th className="px-3 sm:px-5 py-3 sm:py-3.5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {logs.map((log) => {
                  const isSuccess = log.outcome === "success";
                  const isDenied = log.outcome === "denied";
                  const isExpanded = expandedId === log.id;
                  const colCount = showTenantColumn ? 8 : 7;

                  return (
                    <React.Fragment key={log.id}>
                      <tr className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-3 sm:px-5 py-3 sm:py-3.5 text-slate-500 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <time dateTime={log.createdAt} className="font-mono text-[11px]">
                              {formatUtcTimestamp(log.createdAt)}
                            </time>
                          </div>
                        </td>

                        {showTenantColumn && (
                          <td className="px-3 sm:px-5 py-3 sm:py-3.5 whitespace-nowrap">
                            {log.tenantSlug ? (
                              <div className="flex items-center gap-1.5">
                                <Store className="w-3.5 h-3.5 text-slate-400" />
                                <span className="font-semibold text-slate-800">
                                  {log.tenantName || log.tenantSlug}
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-400">Platform</span>
                            )}
                          </td>
                        )}

                        <td className="px-3 sm:px-5 py-3 sm:py-3.5 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold uppercase ${getCategoryStyle(
                              log.category,
                            )}`}
                          >
                            {log.category}
                          </span>
                        </td>

                        <td className="px-3 sm:px-5 py-3 sm:py-3.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                          {log.action}
                        </td>

                        <td className="px-3 sm:px-5 py-3 sm:py-3.5 whitespace-nowrap">
                          <Badge
                            variant={isSuccess ? "success" : isDenied ? "danger" : "warning"}
                          >
                            {log.outcome}
                          </Badge>
                        </td>

                        <td className="px-3 sm:px-5 py-3 sm:py-3.5 text-slate-700">
                          <div>
                            <span className="font-semibold text-slate-900">
                              {log.actor.email || log.actor.type}
                            </span>
                            {log.actor.id && (
                              <p className="text-[10px] text-slate-400 font-mono truncate max-w-[140px]">
                                {log.actor.type}:{log.actor.id}
                              </p>
                            )}
                          </div>
                        </td>

                        <td className="px-3 sm:px-5 py-3 sm:py-3.5 text-slate-600 font-mono text-[11px]">
                          {log.target ? (
                            <span className="inline-block truncate max-w-[160px]">
                              {log.target.type}
                              {log.target.id ? `:${log.target.id}` : ""}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        <td className="px-3 sm:px-5 py-3 sm:py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : log.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                            aria-expanded={isExpanded}
                          >
                            {isExpanded ? (
                              <>
                                Hide <ChevronUp className="w-3.5 h-3.5" />
                              </>
                            ) : (
                              <>
                                Inspect <ChevronDown className="w-3.5 h-3.5" />
                              </>
                            )}
                          </button>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/90">
                          <td colSpan={colCount} className="px-5 py-4 border-t border-slate-100">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                              <div className="space-y-1">
                                <p className="font-semibold text-slate-700">Event & Correlation</p>
                                <p className="font-mono text-[11px] text-slate-600">
                                  Event ID: {log.id}
                                </p>
                                <p className="font-mono text-[11px] text-slate-600">
                                  Request ID: {log.requestId || "—"}
                                </p>
                                <p className="font-mono text-[11px] text-slate-600">
                                  IP Hash: {log.ipHash || "—"}
                                </p>
                              </div>

                              <div className="md:col-span-2 space-y-1 min-w-0">
                                <p className="font-semibold text-slate-700">
                                  Redacted Event Metadata
                                </p>
                                <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto max-w-[calc(100vw-4rem)] sm:max-w-full max-h-56">
                                  {log.metadata
                                    ? JSON.stringify(log.metadata, null, 2)
                                    : "{}"}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}

                {logs.length === 0 && (
                  <tr>
                    <td
                      colSpan={showTenantColumn ? 8 : 7}
                      className="py-12 text-center text-slate-400 text-sm"
                    >
                      No audit events recorded matching your filter criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Pagination Bar */}
      {totalPages > 1 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <p className="text-xs text-slate-500">
            Showing page <strong className="text-slate-900">{page}</strong> of{" "}
            <strong className="text-slate-900">{totalPages}</strong> ({total} total events)
          </p>

          <div className="flex items-center gap-2">
            {page > 1 ? (
              <Link
                href={buildQueryHref(basePath, {
                  category: activeCategory,
                  outcome: activeOutcome,
                  search: activeSearch,
                  page: page - 1,
                })}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Previous
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-400">
                <ChevronLeft className="w-3.5 h-3.5" /> Previous
              </span>
            )}

            {page < totalPages ? (
              <Link
                href={buildQueryHref(basePath, {
                  category: activeCategory,
                  outcome: activeOutcome,
                  search: activeSearch,
                  page: page + 1,
                })}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-400">
                Next <ChevronRight className="w-3.5 h-3.5" />
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
