"use client";
import { useCallback, useRef, useState } from "react";
import { Settings2, ChevronUp, ChevronDown, ChevronsUpDown, Filter } from "lucide-react";
import { useLocalStorageState } from "@/hooks/useLocalStorageState";
import FloatingPanel from "@/components/shared/FloatingPanel";

/**
 * Generic table shell: sticky header, per-column resize (drag the right
 * edge), a column-visibility menu (persisted per tableId), sortable headers,
 * and an optional right-click row context menu. Callers supply column defs
 * with a `render(row)` function — DataTable owns all the chrome, callers own
 * only what a cell looks like.
 */
export default function DataTable({
  tableId, columns, rows, rowKey = "id",
  sortKey, sortDir, onSort,
  rowContextMenuItems, onRowClick,
  leadingColumn, // optional { width, render(row) } for a checkbox column, rendered unhideable
  defaultHiddenColumns = [], // which column keys start hidden for someone who's never touched the Columns menu — ignored once they've saved their own choice
}) {
  const [colWidths, setColWidths] = useLocalStorageState(`gv:table:${tableId}:widths`, {});
  const [hiddenCols, setHiddenCols] = useLocalStorageState(`gv:table:${tableId}:hidden`, defaultHiddenColumns);
  const [columnMenuOpen, setColumnMenuOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState(null); // { x, y, row }
  const columnMenuAnchorRef = useRef(null);
  const resizingRef = useRef(null);
  // Excel-style per-column filter popover — only one open at a time, keyed
  // by column key. A column opts in by giving its def a `filter: { active,
  // render() }` (active controls the icon's highlight, render() returns
  // the popover's own content — a plain <select>/date range/etc, already
  // wired to whatever state the caller uses). Nothing here applies or
  // clears a filter itself: closing this popover is pure visibility, so a
  // value the caller already committed (e.g. onChange straight to a URL
  // param) is never touched just by opening/closing — only the caller's
  // own Clear control inside render() does that.
  const [filterOpenKey, setFilterOpenKey] = useState(null);
  const filterAnchorRefs = useRef({});

  const onResizeMove = useCallback((e) => {
    const r = resizingRef.current;
    if (!r) return;
    const next = Math.max(r.minWidth || 60, r.startWidth + (e.clientX - r.startX));
    setColWidths((w) => ({ ...w, [r.key]: next }));
  }, [setColWidths]);

  const onResizeEnd = useCallback(() => {
    resizingRef.current = null;
    document.removeEventListener("mousemove", onResizeMove);
    document.removeEventListener("mouseup", onResizeEnd);
  }, [onResizeMove]);

  function startResize(e, key, currentWidth, minWidth) {
    e.preventDefault();
    e.stopPropagation();
    resizingRef.current = { key, startX: e.clientX, startWidth: currentWidth, minWidth };
    document.addEventListener("mousemove", onResizeMove);
    document.addEventListener("mouseup", onResizeEnd);
  }

  function handleContextMenu(e, row) {
    if (!rowContextMenuItems) return;
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, row });
  }

  const visibleColumns = columns.filter((c) => c.hideable === false || !hiddenCols.includes(c.key));

  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden">
      <div className="flex items-center justify-end px-2 py-1.5 border-b border-border">
        <div className="relative">
          <button
            ref={columnMenuAnchorRef}
            type="button"
            data-tour-target="students-columns-btn"
            onClick={() => setColumnMenuOpen((o) => !o)}
            className="flex items-center gap-1.5 px-2 py-1 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer transition"
          >
            <Settings2 className="h-3.5 w-3.5" /> Columns
          </button>
          <FloatingPanel anchorRef={columnMenuAnchorRef} open={columnMenuOpen} onClose={() => setColumnMenuOpen(false)} width={208} className="p-1">
            {columns.filter((c) => c.hideable !== false).map((c) => (
              <label key={c.key} className="flex items-center gap-2 px-2 py-1.5 text-xs text-popover-foreground hover:bg-accent rounded-md cursor-pointer">
                <input
                  type="checkbox"
                  checked={!hiddenCols.includes(c.key)}
                  onChange={() => setHiddenCols((h) => (h.includes(c.key) ? h.filter((k) => k !== c.key) : [...h, c.key]))}
                  className="cursor-pointer"
                />
                {c.label}
              </label>
            ))}
          </FloatingPanel>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm" style={{ tableLayout: "fixed" }}>
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="text-left text-muted-foreground border-b border-border">
              {leadingColumn && <th style={{ width: leadingColumn.width || 36 }} className="px-4 py-3">{leadingColumn.headerRender?.()}</th>}
              {visibleColumns.map((c) => {
                const width = colWidths[c.key] || c.width || 150;
                return (
                  <th key={c.key} scope="col" style={{ width }} className="relative px-4 py-3 select-none group/th" aria-sort={c.sortable && sortKey === c.key ? (sortDir === "ASC" ? "ascending" : "descending") : undefined}>
                    <div className="flex items-center gap-1">
                      {c.sortable ? (
                        <button
                          type="button"
                          onClick={() => onSort?.(c.key)}
                          className="flex items-center gap-1 min-w-0 cursor-pointer hover:text-foreground"
                        >
                          <span className="truncate">{c.label}</span>
                          {sortKey === c.key
                            ? (sortDir === "ASC" ? <ChevronUp className="h-3 w-3 shrink-0" /> : <ChevronDown className="h-3 w-3 shrink-0" />)
                            : <ChevronsUpDown className="h-3 w-3 shrink-0 opacity-40 group-hover/th:opacity-70" />}
                        </button>
                      ) : (
                        <span className="truncate min-w-0">{c.label}</span>
                      )}
                      {c.filter && (
                        <>
                          <button
                            type="button"
                            ref={(el) => { filterAnchorRefs.current[c.key] = el; }}
                            onClick={(e) => { e.stopPropagation(); setFilterOpenKey((k) => (k === c.key ? null : c.key)); }}
                            title="Filter"
                            className={`flex items-center justify-center p-0.5 rounded cursor-pointer shrink-0 transition ${c.filter.active ? "text-indigo-400" : "text-muted-foreground opacity-50 hover:opacity-100 hover:text-foreground"}`}
                          >
                            <Filter className="h-3 w-3" fill={c.filter.active ? "currentColor" : "none"} />
                          </button>
                          <FloatingPanel anchorRef={{ current: filterAnchorRefs.current[c.key] }} open={filterOpenKey === c.key} onClose={() => setFilterOpenKey(null)} width={220} align="start" className="p-3">
                            {c.filter.render()}
                          </FloatingPanel>
                        </>
                      )}
                    </div>
                    <div
                      onMouseDown={(e) => startResize(e, c.key, width, c.minWidth)}
                      className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-indigo-500/40 transition-colors"
                    />
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row[rowKey]}
                onContextMenu={(e) => handleContextMenu(e, row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={onRowClick ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onRowClick(row); } } : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                className={`border-b border-border/60 hover:bg-muted/30 transition-colors ${onRowClick ? "cursor-pointer focus-visible:bg-muted/30" : ""}`}
              >
                {leadingColumn && <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>{leadingColumn.render(row)}</td>}
                {visibleColumns.map((c) => (
                  <td key={c.key} className="px-4 py-3 text-foreground/90 truncate">{c.render(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <FloatingPanel point={contextMenu ? { x: contextMenu.x, y: contextMenu.y } : null} align="start" open={!!contextMenu} onClose={() => setContextMenu(null)} width={192} className="p-1">
        {contextMenu && rowContextMenuItems(contextMenu.row).map((item, i) => (
          <button
            key={i}
            type="button"
            onClick={() => { item.onClick(); setContextMenu(null); }}
            className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-xs cursor-pointer transition-colors ${item.danger ? "text-red-400 hover:bg-red-500/10" : "text-popover-foreground hover:bg-accent"}`}
          >
            {item.icon && <item.icon className="h-3.5 w-3.5" />} {item.label}
          </button>
        ))}
      </FloatingPanel>
    </div>
  );
}
