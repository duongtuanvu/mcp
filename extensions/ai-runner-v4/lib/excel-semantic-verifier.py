#!/usr/bin/env python3
"""Read-only, independent Excel result oracle. Input/output JSON over stdio.
No AI-produced verification scripts or claimed PASS values are trusted.
"""
import json
import math
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from decimal import Decimal, InvalidOperation

try:
    from openpyxl import load_workbook
    from openpyxl.utils.cell import get_column_letter
except ImportError:
    print(json.dumps({"status": "UNKNOWN", "checks": [{"status": "UNKNOWN", "code": "OPENPYXL_UNAVAILABLE"}]}))
    sys.exit(0)

MAX_ISSUES = 40
issues = []
counts = Counter()
verified = set()


def fold(value):
    s = unicodedata.normalize("NFKD", str(value or "")).lower()
    return re.sub(r"[^a-z0-9]+", " ", "".join(c for c in s if not unicodedata.combining(c))).strip()


def record(status, code, detail="", cell=""):
    counts[status] += 1
    if status == "PASS":
        verified.add(code)
    item = {"status": status, "code": code, "detail": str(detail)[:180], "cell": cell[:60]}
    if len(issues) < MAX_ISSUES:
        issues.append(item)
    elif status != "PASS":
        # Errors/uncertainty must not be hidden behind a long series of PASS samples.
        for idx, old in enumerate(issues):
            if old["status"] == "PASS":
                issues[idx] = item
                break


def check(condition, code, detail="", cell=""):
    record("PASS" if condition else "FAIL", code, detail if not condition else "", cell)


def number(v):
    if isinstance(v, bool) or v is None:
        return None
    try:
        d = Decimal(str(v))
        return d if d.is_finite() else None
    except (InvalidOperation, ValueError, TypeError):
        return None


def close(a, b):
    return a is not None and b is not None and abs(a - b) <= Decimal("0.011")


def expected_rows(prompt):
    # Preserve grouped thousands separators (3.000 / 3,000); fold() erases them.
    raw = unicodedata.normalize("NFKD", str(prompt or "")).lower()
    raw = "".join(c for c in raw if not unicodedata.combining(c))
    match = re.search(
        r"(?<!\d)(\d{1,3}(?:[.,]\d{3})+|\d{1,6})\s*(?:dong|hang|ban ghi|don hang|rows?|records?|orders?)\b",
        raw,
    )
    if not match:
        match = re.search(r"\b(?:rows?|records?)\s*[:=]?\s*(\d{1,3}(?:[.,]\d{3})+|\d{1,6})\b", raw)
    if not match:
        return None
    value = int(re.sub(r"[.,]", "", match.group(1)))
    return value if 1 <= value <= 1000000 else None


def header_map(ws):
    aliases = {
        "order": {"order id", "ma don hang", "orderid"},
        "customer": {"customer", "khach hang", "customer name"},
        "product": {"product", "san pham"},
        "quantity": {"quantity", "qty", "so luong"},
        "price": {"unit price", "price", "don gia", "gia ban"},
        "amount": {"total amount", "line total", "thanh tien", "tong tien", "revenue"},
        "flags": {"validation flags", "flags", "errors", "kiem tra loi", "trang thai kiem tra"},
        "category": {"category", "nhom hang", "danh muc"},
        "date": {"order date", "ngay dat hang", "date"},
        "status": {"status", "trang thai"},
    }
    best = (0, 1, {})
    for row_idx in range(1, min(ws.max_row, 12) + 1):
        mapping = {}
        for cell in ws[row_idx]:
            label = fold(cell.value)
            for name, options in aliases.items():
                if label in options and name not in mapping:
                    mapping[name] = cell.column
        if len(mapping) > best[0]:
            best = (len(mapping), row_idx, mapping)
    return best[1], best[2]


def flag_ok(flag, kind):
    t = fold(flag)
    if not t:
        return False
    if kind == "duplicate":
        return any(word in t for word in ("duplicate", "trung", "lap"))
    if kind == "quantity":
        return any(word in t for word in ("quantity", "qty", "so luong"))
    return any(word in t for word in ("price", "gia", "don gia"))


def formula_matches(formula, row, qty_col, price_col):
    """Accept only auditable direct row multiplication, not arbitrary formula strings."""
    left = f"{get_column_letter(qty_col)}{row}"
    right = f"{get_column_letter(price_col)}{row}"
    expr = re.sub(r"[\s$]", "", str(formula).upper())
    if expr.startswith("="):
        expr = expr[1:]
    return expr in (f"{left}*{right}", f"{right}*{left}",
                    f"PRODUCT({left},{right})", f"PRODUCT({right},{left})")



def audited_summary_formula(formula, metric, orders_ws, data_header, last_row, columns):
    """Match known calculation semantics; cached value alone is not proof."""
    if not isinstance(formula, str) or not formula.startswith("="):
        return True
    expr = re.sub(r"[\\s
    flat = fold(prompt)
    required = any(x in flat for x in ("summary", "tong hop", "bao cao", "doanh thu", "revenue", "top 10"))
    if not wsf:
        if required:
            record("FAIL", "SUMMARY_MISSING")
        return
    seen = set()
    for row in wsf.iter_rows():
        for cell in row:
            if cell.data_type != "s" or not isinstance(cell.value, str):
                continue
            key = fold(cell.value)
            target = None
            metric = None
            if key in ("total orders", "tong so don hang", "tong don hang"):
                target = Decimal(row_count); metric = "SUMMARY_ORDER_COUNT"
            elif key in ("valid revenue", "total valid revenue", "doanh thu hop le"):
                target = revenue; metric = "SUMMARY_VALID_REVENUE"
            elif key in ("abnormal rows detected", "invalid rows", "so dong bat thuong", "so dong loi"):
                target = Decimal(bad_count); metric = "SUMMARY_INVALID_ROWS"
            if metric:
                seen.add(metric)
                actual = number(wsv.cell(cell.row, cell.column + 1).value)
                formula_cell = wsf.cell(cell.row, cell.column + 1)
                if formula_cell.data_type == "f" and not audited_summary_formula(
                    formula_cell.value, metric, orders_ws, data_header, last_row, columns
                ):
                    record("UNKNOWN", "SUMMARY_FORMULA_NOT_AUDITED", metric, formula_cell.coordinate)
                if actual is None:
                    record("UNKNOWN", "SUMMARY_CACHE_MISSING", metric, cell.coordinate)
                else:
                    check(close(actual, target), metric, f"expected={target} actual={actual}", cell.coordinate)
    if required and "SUMMARY_VALID_REVENUE" not in seen:
        record("FAIL", "SUMMARY_VALID_REVENUE_MISSING")
    if "top 10" in flat and ("customer" in flat or "khach hang" in flat):
        expected = sorted(customer_totals.items(), key=lambda p: (-p[1], p[0]))[:10]
        found = False
        for row in wsf.iter_rows(max_row=min(wsf.max_row, 30)):
            for c in row:
                if fold(c.value) not in ("customer", "khach hang") or c.column >= wsf.max_column:
                    continue
                candidates = []
                for r in range(c.row + 1, min(wsf.max_row + 1, c.row + 11)):
                    v = wsf.cell(r, c.column).value
                    if not isinstance(v, str) or not v.strip():
                        break
                    actual = number(wsv.cell(r, c.column + 1).value)
                    candidates.append((v, actual, wsf.cell(r, c.column + 1).coordinate))
                if len(candidates) == 10:
                    found = True
                    for i, (name, value, addr) in enumerate(candidates):
                        if i >= len(expected):
                            record("FAIL", "TOP_CUSTOMER_EXCESS", name, addr)
                            break
                        exp_name, exp_value = expected[i]
                        check(name == exp_name and close(value, exp_value),
                              "TOP_CUSTOMER_MISMATCH",
                              f"rank={i + 1} expected={exp_name}:{exp_value} actual={name}:{value}", addr)
                    break
            if found:
                break
        if not found:
            record("FAIL", "TOP_10_MISSING")
    if "category" in flat or "danh muc" in flat:
        for row in wsf.iter_rows():
            if fold(row[0].value) in ("category", "danh muc") and len(row) > 1:
                for r in range(row[0].row + 1, min(wsf.max_row + 1, row[0].row + 25)):
                    cat = wsf.cell(r, 1).value
                    if not isinstance(cat, str) or cat not in category_totals:
                        break
                    actual = number(wsv.cell(r, 2).value)
                    if actual is None:
                        record("UNKNOWN", "CATEGORY_CACHE_MISSING", cat, f"B{r}")
                    else:
                        check(close(actual, category_totals[cat]), "CATEGORY_REVENUE",
                              f"{cat}: expected={category_totals[cat]} actual={actual}", f"B{r}")
                break


def verify_file(filename, prompt):
    try:
        wbf = load_workbook(filename, data_only=False, read_only=False)
        wbv = load_workbook(filename, data_only=True, read_only=False)
    except Exception as exc:
        record("FAIL", "XLSX_OPEN_FAILED", type(exc).__name__)
        return
    try:
        check(bool(wbf.sheetnames), "WORKBOOK_HAS_SHEETS")
        if any(x in fold(prompt) for x in ("chart", "bieu do")):
            check(any(len(ws._charts) for ws in wbf.worksheets), "CHART_PRESENT")
        candidates = [(ws, *header_map(ws)) for ws in wbf.worksheets]
        candidates.sort(key=lambda item: len(item[2]), reverse=True)
        if not candidates or len(candidates[0][2]) < 3:
            record("UNKNOWN", "NO_SUPPORTED_DATA_SCHEMA", "Requires an independent task-specific verification contract")
            return
        ws, header, columns = candidates[0]
        vws = wbv[ws.title]
        if not {"order", "quantity", "price", "amount"}.issubset(columns):
            record("UNKNOWN", "SCHEMA_UNSUPPORTED", "Cannot prove arbitrary spreadsheet transformations")
            return
        for name in ("order", "customer", "product", "category", "quantity", "price", "amount", "date", "status"):
            if name in ("order", "quantity", "price", "amount") or name in fold(prompt):
                check(name in columns, "REQUIRED_COLUMN_" + name.upper())
        last = max((r for r in range(header + 1, ws.max_row + 1) if
                    any(ws.cell(r, c).value is not None for c in columns.values())), default=header)
        rows = list(range(header + 1, last + 1))
        count = len(rows)
        expected = expected_rows(prompt)
        if expected is None:
            record("UNKNOWN", "EXPECTED_ROW_COUNT_UNSPECIFIED")
        else:
            check(count == expected, "ROW_COUNT", f"expected={expected} actual={count}")
        if not rows:
            record("FAIL", "NO_DATA_ROWS")
            return
        if any(x in fold(prompt) for x in ("table", "filter", "bo loc")):
            check(bool(ws.tables) or bool(ws.auto_filter.ref), "TABLE_OR_FILTER_PRESENT")
        ids = Counter(str(ws.cell(r, columns["order"]).value).strip() for r in rows)
        revenue = Decimal(0)
        customer_totals = defaultdict(Decimal)
        category_totals = defaultdict(Decimal)
        bad = 0
        flags_col = columns.get("flags")
        anomalies = []
        for r in rows:
            idv = ws.cell(r, columns["order"]).value
            q = number(ws.cell(r, columns["quantity"]).value)
            p = number(ws.cell(r, columns["price"]).value)
            amount = ws.cell(r, columns["amount"])
            cached = number(vws.cell(r, columns["amount"]).value)
            anomaly = []
            if idv is None or not str(idv).strip():
                anomaly.append("order")
            elif ids[str(idv).strip()] > 1:
                anomaly.append("duplicate")
            if q is None or q <= 0 or q != q.to_integral_value():
                anomaly.append("quantity")
            if p is None or p <= 0:
                anomaly.append("price")
            if q is not None and p is not None:
                target = q * p
                if amount.data_type == "f":
                    if not formula_matches(amount.value, r, columns["quantity"], columns["price"]):
                        record("FAIL", "ROW_FORMULA_MISMATCH", amount.value, amount.coordinate)
                    if cached is None:
                        record("UNKNOWN", "ROW_FORMULA_CACHE_MISSING", "", amount.coordinate)
                    elif not close(cached, target):
                        record("FAIL", "ROW_CACHED_VALUE_MISMATCH", f"expected={target} actual={cached}", amount.coordinate)
                elif not close(number(amount.value), target):
                    record("FAIL", "ROW_TOTAL_MISMATCH", f"expected={target} actual={amount.value}", amount.coordinate)
            else:
                if amount.value is not None and amount.data_type != "f":
                    record("FAIL", "ROW_TOTAL_INVALID_INPUT", "", amount.coordinate)
            if anomaly:
                bad += 1
                anomalies.append((r, anomaly))
            else:
                revenue += q * p
                if "customer" in columns:
                    customer = ws.cell(r, columns["customer"]).value
                    customer_totals[str(customer)] += q * p
                if "category" in columns:
                    cat = ws.cell(r, columns["category"]).value
                    category_totals[str(cat)] += q * p
            if flags_col:
                actual = ws.cell(r, flags_col).value
                if ws.cell(r, flags_col).data_type == "f":
                    actual = vws.cell(r, flags_col).value
                    if actual is None and anomaly:
                        record("UNKNOWN", "FLAG_CACHE_MISSING", str(anomaly), ws.cell(r, flags_col).coordinate)
                for kind in anomaly:
                    if kind in ("duplicate", "quantity", "price") and actual is not None and not flag_ok(actual, kind):
                        record("FAIL", "FLAG_MISSING_" + kind.upper(), str(actual), ws.cell(r, flags_col).coordinate)
                if not anomaly and actual and ws.cell(r, flags_col).data_type != "f":
                    record("FAIL", "FALSE_POSITIVE_FLAG", str(actual), ws.cell(r, flags_col).coordinate)
        check(count > 0, "DATA_ROWS_PRESENT")
        if anomalies and not flags_col and any(x in fold(prompt) for x in ("abnormal", "duplicate", "invalid", "bat thuong", "trung lap", "loi")):
            record("FAIL", "ANOMALIES_NOT_FLAGGED", f"{len(anomalies)} rows")
        if not flags_col and anomalies:
            record("UNKNOWN", "ANOMALY_HANDLING_UNVERIFIED", f"{len(anomalies)} rows")
        sname = next((name for name in wbf.sheetnames if fold(name) in ("summary", "tong hop")), None)
        summary_checks(wbf[sname] if sname else None,
                       wbv[sname] if sname else None, revenue, bad, customer_totals,
                       category_totals, count, prompt, ws, header, last, columns)
        if any(x in fold(prompt) for x in ("conditional formatting", "to mau", "boi mau", "highlight")):
            check(bool(ws.conditional_formatting), "CONDITIONAL_FORMATTING_PRESENT")
        # Unsupported business semantics cannot be proven by a generic row oracle.
        if any(x in fold(prompt) for x in ("pivot", "vlookup", "xlookup", "macro", "vba", "power query")):
            record("UNKNOWN", "UNSUPPORTED_EXCEL_FEATURE")
        # At least row-count + ledger arithmetic + summary checks are required for an evidence-backed PASS.
        if expected is None or not sname:
            record("UNKNOWN", "INSUFFICIENT_INDEPENDENT_ORACLE")
        elif "SUMMARY_VALID_REVENUE" not in verified:
            record("UNKNOWN", "SUMMARY_NOT_INDEPENDENTLY_VERIFIED")
    finally:
        wbf.close()
        wbv.close()


def main():
    payload = json.load(sys.stdin)
    prompt = str(payload.get("prompt") or "")[:100000]
    files = payload.get("files") or []
    if not files:
        record("FAIL", "XLSX_OUTPUT_MISSING")
    elif len(files) > 5:
        record("FAIL", "OUTPUT_LIMIT_EXCEEDED")
    else:
        for p in files:
            verify_file(p, prompt)
    if payload.get("hasSourceInputs"):
        # A consistent output is NOT proof that source values were copied correctly.
        # Requires a separate source-to-output contract to prove arbitrary edits.
        record("UNKNOWN", "SOURCE_DATA_NOT_RECONCILED",
               "Input/source workbook values were not independently reconciled")
    status = "FAIL" if counts["FAIL"] else "UNKNOWN" if counts["UNKNOWN"] else "PASS"
    print(json.dumps({"status": status, "counts": dict(counts), "checks": issues,
                      "truncated": sum(counts.values()) > len(issues)}, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"status": "UNKNOWN", "checks": [
            {"status": "UNKNOWN", "code": "VERIFIER_RUNTIME_ERROR", "detail": type(exc).__name__}]}))
]", "", formula[1:].upper())
    sheet = orders_ws.title.upper()
    start = data_header + 1
    def rng(key):
        col = get_column_letter(columns[key])
        return f"{sheet}!{col}{start}:{col}{last_row}"
    if metric == "SUMMARY_ORDER_COUNT":
        return expr == f"COUNTA({rng('order')})"
    if metric == "SUMMARY_VALID_REVENUE" and "flags" in columns:
        return expr == f'SUMIFS({rng("amount")},{rng("flags")},"")'
    if metric == "SUMMARY_INVALID_ROWS" and "flags" in columns:
        return expr == f'SUMPRODUCT(--({rng("flags")}<>""))'
    return False


def summary_checks(wsf, wsv, revenue, bad_count, customer_totals, category_totals, row_count, prompt, orders_ws, data_header, last_row, columns):
    flat = fold(prompt)
    required = any(x in flat for x in ("summary", "tong hop", "bao cao", "doanh thu", "revenue", "top 10"))
    if not wsf:
        if required:
            record("FAIL", "SUMMARY_MISSING")
        return
    seen = set()
    for row in wsf.iter_rows():
        for cell in row:
            if cell.data_type != "s" or not isinstance(cell.value, str):
                continue
            key = fold(cell.value)
            target = None
            metric = None
            if key in ("total orders", "tong so don hang", "tong don hang"):
                target = Decimal(row_count); metric = "SUMMARY_ORDER_COUNT"
            elif key in ("valid revenue", "total valid revenue", "doanh thu hop le"):
                target = revenue; metric = "SUMMARY_VALID_REVENUE"
            elif key in ("abnormal rows detected", "invalid rows", "so dong bat thuong", "so dong loi"):
                target = Decimal(bad_count); metric = "SUMMARY_INVALID_ROWS"
            if metric:
                seen.add(metric)
                actual = number(wsv.cell(cell.row, cell.column + 1).value)
                if actual is None:
                    record("UNKNOWN", "SUMMARY_CACHE_MISSING", metric, cell.coordinate)
                else:
                    check(close(actual, target), metric, f"expected={target} actual={actual}", cell.coordinate)
    if required and "SUMMARY_VALID_REVENUE" not in seen:
        record("FAIL", "SUMMARY_VALID_REVENUE_MISSING")
    if "top 10" in flat and ("customer" in flat or "khach hang" in flat):
        expected = sorted(customer_totals.items(), key=lambda p: (-p[1], p[0]))[:10]
        found = False
        for row in wsf.iter_rows(max_row=min(wsf.max_row, 30)):
            for c in row:
                if fold(c.value) not in ("customer", "khach hang") or c.column >= wsf.max_column:
                    continue
                candidates = []
                for r in range(c.row + 1, min(wsf.max_row + 1, c.row + 11)):
                    v = wsf.cell(r, c.column).value
                    if not isinstance(v, str) or not v.strip():
                        break
                    actual = number(wsv.cell(r, c.column + 1).value)
                    candidates.append((v, actual, wsf.cell(r, c.column + 1).coordinate))
                if len(candidates) == 10:
                    found = True
                    for i, (name, value, addr) in enumerate(candidates):
                        if i >= len(expected):
                            record("FAIL", "TOP_CUSTOMER_EXCESS", name, addr)
                            break
                        exp_name, exp_value = expected[i]
                        check(name == exp_name and close(value, exp_value),
                              "TOP_CUSTOMER_MISMATCH",
                              f"rank={i + 1} expected={exp_name}:{exp_value} actual={name}:{value}", addr)
                    break
            if found:
                break
        if not found:
            record("FAIL", "TOP_10_MISSING")
    if "category" in flat or "danh muc" in flat:
        for row in wsf.iter_rows():
            if fold(row[0].value) in ("category", "danh muc") and len(row) > 1:
                for r in range(row[0].row + 1, min(wsf.max_row + 1, row[0].row + 25)):
                    cat = wsf.cell(r, 1).value
                    if not isinstance(cat, str) or cat not in category_totals:
                        break
                    actual = number(wsv.cell(r, 2).value)
                    if actual is None:
                        record("UNKNOWN", "CATEGORY_CACHE_MISSING", cat, f"B{r}")
                    else:
                        check(close(actual, category_totals[cat]), "CATEGORY_REVENUE",
                              f"{cat}: expected={category_totals[cat]} actual={actual}", f"B{r}")
                break


def verify_file(filename, prompt):
    try:
        wbf = load_workbook(filename, data_only=False, read_only=False)
        wbv = load_workbook(filename, data_only=True, read_only=False)
    except Exception as exc:
        record("FAIL", "XLSX_OPEN_FAILED", type(exc).__name__)
        return
    try:
        check(bool(wbf.sheetnames), "WORKBOOK_HAS_SHEETS")
        if any(x in fold(prompt) for x in ("chart", "bieu do")):
            check(any(len(ws._charts) for ws in wbf.worksheets), "CHART_PRESENT")
        candidates = [(ws, *header_map(ws)) for ws in wbf.worksheets]
        candidates.sort(key=lambda item: len(item[2]), reverse=True)
        if not candidates or len(candidates[0][2]) < 3:
            record("UNKNOWN", "NO_SUPPORTED_DATA_SCHEMA", "Requires an independent task-specific verification contract")
            return
        ws, header, columns = candidates[0]
        vws = wbv[ws.title]
        if not {"order", "quantity", "price", "amount"}.issubset(columns):
            record("UNKNOWN", "SCHEMA_UNSUPPORTED", "Cannot prove arbitrary spreadsheet transformations")
            return
        for name in ("order", "customer", "product", "category", "quantity", "price", "amount", "date", "status"):
            if name in ("order", "quantity", "price", "amount") or name in fold(prompt):
                check(name in columns, "REQUIRED_COLUMN_" + name.upper())
        last = max((r for r in range(header + 1, ws.max_row + 1) if
                    any(ws.cell(r, c).value is not None for c in columns.values())), default=header)
        rows = list(range(header + 1, last + 1))
        count = len(rows)
        expected = expected_rows(prompt)
        if expected is None:
            record("UNKNOWN", "EXPECTED_ROW_COUNT_UNSPECIFIED")
        else:
            check(count == expected, "ROW_COUNT", f"expected={expected} actual={count}")
        if not rows:
            record("FAIL", "NO_DATA_ROWS")
            return
        if any(x in fold(prompt) for x in ("table", "filter", "bo loc")):
            check(bool(ws.tables) or bool(ws.auto_filter.ref), "TABLE_OR_FILTER_PRESENT")
        ids = Counter(str(ws.cell(r, columns["order"]).value).strip() for r in rows)
        revenue = Decimal(0)
        customer_totals = defaultdict(Decimal)
        category_totals = defaultdict(Decimal)
        bad = 0
        flags_col = columns.get("flags")
        anomalies = []
        for r in rows:
            idv = ws.cell(r, columns["order"]).value
            q = number(ws.cell(r, columns["quantity"]).value)
            p = number(ws.cell(r, columns["price"]).value)
            amount = ws.cell(r, columns["amount"])
            cached = number(vws.cell(r, columns["amount"]).value)
            anomaly = []
            if idv is None or not str(idv).strip():
                anomaly.append("order")
            elif ids[str(idv).strip()] > 1:
                anomaly.append("duplicate")
            if q is None or q <= 0 or q != q.to_integral_value():
                anomaly.append("quantity")
            if p is None or p <= 0:
                anomaly.append("price")
            if q is not None and p is not None:
                target = q * p
                if amount.data_type == "f":
                    if not formula_matches(amount.value, r, columns["quantity"], columns["price"]):
                        record("FAIL", "ROW_FORMULA_MISMATCH", amount.value, amount.coordinate)
                    if cached is None:
                        record("UNKNOWN", "ROW_FORMULA_CACHE_MISSING", "", amount.coordinate)
                    elif not close(cached, target):
                        record("FAIL", "ROW_CACHED_VALUE_MISMATCH", f"expected={target} actual={cached}", amount.coordinate)
                elif not close(number(amount.value), target):
                    record("FAIL", "ROW_TOTAL_MISMATCH", f"expected={target} actual={amount.value}", amount.coordinate)
            else:
                if amount.value is not None and amount.data_type != "f":
                    record("FAIL", "ROW_TOTAL_INVALID_INPUT", "", amount.coordinate)
            if anomaly:
                bad += 1
                anomalies.append((r, anomaly))
            else:
                revenue += q * p
                if "customer" in columns:
                    customer = ws.cell(r, columns["customer"]).value
                    customer_totals[str(customer)] += q * p
                if "category" in columns:
                    cat = ws.cell(r, columns["category"]).value
                    category_totals[str(cat)] += q * p
            if flags_col:
                actual = ws.cell(r, flags_col).value
                if ws.cell(r, flags_col).data_type == "f":
                    actual = vws.cell(r, flags_col).value
                    if actual is None and anomaly:
                        record("UNKNOWN", "FLAG_CACHE_MISSING", str(anomaly), ws.cell(r, flags_col).coordinate)
                for kind in anomaly:
                    if kind in ("duplicate", "quantity", "price") and actual is not None and not flag_ok(actual, kind):
                        record("FAIL", "FLAG_MISSING_" + kind.upper(), str(actual), ws.cell(r, flags_col).coordinate)
                if not anomaly and actual and ws.cell(r, flags_col).data_type != "f":
                    record("FAIL", "FALSE_POSITIVE_FLAG", str(actual), ws.cell(r, flags_col).coordinate)
        check(count > 0, "DATA_ROWS_PRESENT")
        if anomalies and not flags_col and any(x in fold(prompt) for x in ("abnormal", "duplicate", "invalid", "bat thuong", "trung lap", "loi")):
            record("FAIL", "ANOMALIES_NOT_FLAGGED", f"{len(anomalies)} rows")
        if not flags_col and anomalies:
            record("UNKNOWN", "ANOMALY_HANDLING_UNVERIFIED", f"{len(anomalies)} rows")
        sname = next((name for name in wbf.sheetnames if fold(name) in ("summary", "tong hop")), None)
        summary_checks(wbf[sname] if sname else None,
                       wbv[sname] if sname else None, revenue, bad, customer_totals, category_totals, count, prompt)
        if any(x in fold(prompt) for x in ("conditional formatting", "to mau", "boi mau", "highlight")):
            check(bool(ws.conditional_formatting), "CONDITIONAL_FORMATTING_PRESENT")
        # Unsupported business semantics cannot be proven by a generic row oracle.
        if any(x in fold(prompt) for x in ("pivot", "vlookup", "xlookup", "macro", "vba", "power query")):
            record("UNKNOWN", "UNSUPPORTED_EXCEL_FEATURE")
        # At least row-count + ledger arithmetic + summary checks are required for an evidence-backed PASS.
        if expected is None or not sname:
            record("UNKNOWN", "INSUFFICIENT_INDEPENDENT_ORACLE")
        elif "SUMMARY_VALID_REVENUE" not in verified:
            record("UNKNOWN", "SUMMARY_NOT_INDEPENDENTLY_VERIFIED")
    finally:
        wbf.close()
        wbv.close()


def main():
    payload = json.load(sys.stdin)
    prompt = str(payload.get("prompt") or "")[:100000]
    files = payload.get("files") or []
    if not files:
        record("FAIL", "XLSX_OUTPUT_MISSING")
    elif len(files) > 5:
        record("FAIL", "OUTPUT_LIMIT_EXCEEDED")
    else:
        for p in files:
            verify_file(p, prompt)
    if payload.get("hasSourceInputs"):
        # A consistent output is NOT proof that source values were copied correctly.
        # Requires a separate source-to-output contract to prove arbitrary edits.
        record("UNKNOWN", "SOURCE_DATA_NOT_RECONCILED",
               "Input/source workbook values were not independently reconciled")
    status = "FAIL" if counts["FAIL"] else "UNKNOWN" if counts["UNKNOWN"] else "PASS"
    print(json.dumps({"status": status, "counts": dict(counts), "checks": issues,
                      "truncated": sum(counts.values()) > len(issues)}, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"status": "UNKNOWN", "checks": [
            {"status": "UNKNOWN", "code": "VERIFIER_RUNTIME_ERROR", "detail": type(exc).__name__}]}))
