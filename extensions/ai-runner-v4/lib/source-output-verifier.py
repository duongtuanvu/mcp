#!/usr/bin/env python3
"""Fail-closed source-to-output Excel verifier. JSON stdin -> JSON stdout.

All expectations come from a trusted job contract, never from the executor's
output. Does not run macros, model-generated code, or spreadsheet formulas.
"""
import hashlib
import json
import os
import re
import sys
import zipfile
from collections import Counter
from decimal import Decimal, InvalidOperation
from pathlib import Path

try:
    from openpyxl import load_workbook
    from openpyxl.utils.cell import range_boundaries
except ImportError:
    print(json.dumps({"status": "UNVERIFIED", "checks": [{"status": "UNVERIFIED", "code": "OPENPYXL_UNAVAILABLE"}], "counts": {"UNVERIFIED": 1}}))
    sys.exit(0)

MAX_RECORDED = 80
MAX_CELLS = 400000
MAX_FILE_BYTES = 40 * 1024 * 1024


class Verdict:
    def __init__(self):
        self.counts = Counter()
        self.checks = []
        self.evidenced = set()

    def add(self, status, code, detail="", location=""):
        self.counts[status] += 1
        item = {"status": status, "code": code, "detail": str(detail)[:400], "location": str(location)[:150]}
        if len(self.checks) < MAX_RECORDED:
            self.checks.append(item)
        elif status != "PASS":
            for i, prior in enumerate(self.checks):
                if prior["status"] == "PASS":
                    self.checks[i] = item
                    break

    def check(self, ok, code, detail="", location=""):
        self.add("PASS" if ok else "FAIL", code, detail if not ok else "", location)
        return bool(ok)

    def report(self, source_hash=None, output_hash=None):
        status = "FAIL" if self.counts["FAIL"] else "UNVERIFIED" if self.counts["UNVERIFIED"] else "PASS"
        if not self.counts:
            self.add("UNVERIFIED", "NO_CHECKS_EXECUTED")
            status = "UNVERIFIED"
        return {"status": status, "counts": dict(self.counts), "checks": self.checks,
                "truncated": sum(self.counts.values()) > len(self.checks),
                "sourceSha256": source_hash, "outputSha256": output_hash}


def value_equal(a, b):
    if isinstance(a, bool) or isinstance(b, bool):
        return type(a) is type(b) and a == b
    if isinstance(a, (float, int, Decimal)) and isinstance(b, (float, int, Decimal)):
        try:
            return Decimal(str(a)) == Decimal(str(b))
        except (InvalidOperation, ValueError):
            pass
    return type(a) is type(b) and a == b


def digest(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for part in iter(lambda: f.read(1024 * 1024), b''):
            h.update(part)
    return h.hexdigest()


def valid_file(filename, verdict, kind):
    p = Path(filename)
    if not p.is_file() or p.is_symlink() or p.suffix.lower() not in ('.xlsx', '.xlsm'):
        verdict.add('FAIL', kind + '_INVALID_FILE')
        return False
    if p.stat().st_size < 100 or p.stat().st_size > MAX_FILE_BYTES:
        verdict.add('UNVERIFIED', kind + '_SIZE_UNSUPPORTED')
        return False
    try:
        with zipfile.ZipFile(p) as z:
            if sum(item.file_size for item in z.infolist()) > 200 * 1024 * 1024:
                verdict.add('UNVERIFIED', kind + '_ZIP_EXPANSION_TOO_LARGE')
                return False
            bad = z.testzip()
            if bad:
                verdict.add('FAIL', kind + '_BAD_ZIP', bad)
                return False
    except (OSError, zipfile.BadZipFile) as e:
        verdict.add('FAIL', kind + '_BAD_ZIP', type(e).__name__)
        return False
    return True


def load(filename):
    return load_workbook(filename, read_only=False, data_only=False,
                         keep_vba=str(filename).lower().endswith('.xlsm'), keep_links=True)


def cell_fingerprint(cell):
    # Compare semantic properties, not style IDs (which may be renumbered on save).
    return (cell.value, cell.data_type, cell.number_format,
            str(cell.font), str(cell.fill), str(cell.border), str(cell.alignment),
            str(cell.protection), str(cell.hyperlink) if cell.hyperlink else None,
            cell.comment.text if cell.comment else None)


def sheet_fingerprint(ws):
    # Worksheet structure; excludes ordinary cell contents so they can be
    # independently diffed and covered by explicit expectations.
    rows = tuple((i, dim.height, dim.hidden, dim.outlineLevel, dim.collapsed)
                 for i, dim in sorted(ws.row_dimensions.items()))
    cols = tuple((k, dim.width, dim.hidden, dim.outlineLevel, dim.collapsed)
                 for k, dim in sorted(ws.column_dimensions.items()))
    tables = tuple(sorted((t.name, t.ref, tuple(c.name for c in t.tableColumns))
                          for t in ws.tables.values()))
    return (ws.sheet_state, str(ws.freeze_panes), str(ws.print_area), str(ws.print_title_rows),
            str(ws.print_title_cols), str(ws.sheet_format), str(ws.sheet_properties),
            str(ws.page_setup), str(ws.page_margins), str(ws.sheet_view),
            tuple(sorted(str(r) for r in ws.merged_cells.ranges)),
            rows, cols, tables, str(ws.auto_filter.ref or ''),
            str(ws.data_validations), tuple((str(k.sqref), tuple(map(str, rules))) for k, rules in ws.conditional_formatting._cf_rules.items()),
            len(ws._charts), len(ws._images), tuple(type(c).__name__ for c in ws._charts))


def contains(sheet, coord, allowed):
    for region in allowed:
        if not isinstance(region, str) or '!' not in region:
            continue
        name, span = region.rsplit('!', 1)
        name = name.strip(" '\"")
        if name != sheet:
            continue
        try:
            min_c, min_r, max_c, max_r = range_boundaries(span)
            c, r, _, _ = range_boundaries(coord)
        except (ValueError, TypeError):
            continue
        if min_c <= c <= max_c and min_r <= r <= max_r:
            return True
    return False


def lookup_columns(ws, names, verdict, label):
    if not all(isinstance(n, str) and n.strip() for n in names):
        verdict.add('UNVERIFIED', 'INVALID_COLUMN_NAMES', label)
        return None
    # Never silently select between duplicate headers.
    headers = {}
    for cell in ws[1]:
        if isinstance(cell.value, str):
            key = cell.value.strip().casefold()
            headers.setdefault(key, []).append(cell.column)
    result = {}
    for name in names:
        found = headers.get(name.strip().casefold(), [])
        if len(found) != 1:
            verdict.add('FAIL', 'LOOKUP_COLUMN_MISSING_OR_AMBIGUOUS', name, label)
            return None
        result[name] = found[0]
    return result


def normalized_key(value):
    if value is None:
        return ''
    return re.sub(r'\s+', ' ', str(value)).strip().casefold()


def check_lookup(rule, source, output, refs, verdict, covered):
    sheet = rule.get('targetSheet')
    ref_name = rule.get('reference') or 'source'
    ref_file = source if ref_name == 'source' else refs.get(ref_name)
    if not ref_file:
        verdict.add('UNVERIFIED', 'REFERENCE_NOT_AVAILABLE', ref_name)
        return
    src_sheet = rule.get('referenceSheet') or sheet
    if not sheet or sheet not in output.sheetnames or src_sheet not in ref_file.sheetnames:
        verdict.add('FAIL', 'LOOKUP_SHEET_MISSING', f'{src_sheet} -> {sheet}')
        return
    target_ws, ref_ws = output[sheet], ref_file[src_sheet]
    mapping = rule.get('keys')
    dst_name = rule.get('targetColumn')
    src_name = rule.get('referenceColumn')
    if not isinstance(mapping, dict) or not mapping or not dst_name or not src_name:
        verdict.add('UNVERIFIED', 'LOOKUP_CONTRACT_INCOMPLETE')
        return
    target_cols = lookup_columns(target_ws, [*mapping.keys(), dst_name], verdict, sheet)
    ref_cols = lookup_columns(ref_ws, [*mapping.values(), src_name], verdict, src_sheet)
    if not target_cols or not ref_cols:
        return
    src_index = {}
    for row in range(2, ref_ws.max_row + 1):
        key = tuple(normalized_key(ref_ws.cell(row, ref_cols[n]).value) for n in mapping.values())
        if not any(key):
            continue
        if key in src_index:
            verdict.add('FAIL', 'DUPLICATE_REFERENCE_KEY', str(key), f'{src_sheet}!row:{row}')
        else:
            src_index[key] = ref_ws.cell(row, ref_cols[src_name]).value
    if not src_index:
        verdict.add('UNVERIFIED', 'REFERENCE_EMPTY')
        return
    dest_keys = set()
    verified_rows = 0
    for row in range(2, target_ws.max_row + 1):
        key = tuple(normalized_key(target_ws.cell(row, target_cols[n]).value) for n in mapping.keys())
        if not any(key):
            continue
        location = f'{sheet}!{target_ws.cell(row, target_cols[dst_name]).coordinate}'
        if key in dest_keys:
            verdict.add('FAIL', 'DUPLICATE_TARGET_KEY', str(key), location)
            continue
        dest_keys.add(key)
        if key not in src_index:
            verdict.add('FAIL', 'LOOKUP_KEY_MISSING', str(key), location)
            continue
        actual = target_ws.cell(row, target_cols[dst_name]).value
        expected = src_index[key]
        if verdict.check(value_equal(actual, expected), 'LOOKUP_VALUE', f'expected={expected!r}, actual={actual!r}', location):
            verified_rows += 1
            covered.add((sheet, target_ws.cell(row, target_cols[dst_name]).coordinate))
    if rule.get('requireAllReferenceRows', True):
        for key in src_index.keys() - dest_keys:
            verdict.add('FAIL', 'REFERENCE_ROW_NOT_DELIVERED', str(key), sheet)
    verdict.check(verified_rows > 0, 'LOOKUP_ROWS_VERIFIED', f'count={verified_rows}', sheet)


def check_contract(source, output, refs, contract, verdict, covered):
    if not isinstance(contract, dict) or contract.get('version') != 1:
        verdict.add('UNVERIFIED', 'CONTRACT_MISSING_OR_UNSUPPORTED')
        return
    rules = contract.get('expectations')
    if not isinstance(rules, list) or not rules:
        verdict.add('UNVERIFIED', 'NO_INDEPENDENT_EXPECTATIONS')
        return
    if contract.get('coverageAttested') is not True:
        verdict.add('UNVERIFIED', 'REQUIREMENT_COVERAGE_NOT_ATTESTED')
    for rule in rules:
        if not isinstance(rule, dict):
            verdict.add('UNVERIFIED', 'RULE_INVALID')
            continue
        kind = rule.get('type')
        if kind == 'lookup':
            check_lookup(rule, source, output, refs, verdict, covered)
        elif kind in ('cell_equals', 'formula_equals'):
            sheet, coord = rule.get('sheet'), rule.get('cell')
            if sheet not in output.sheetnames:
                verdict.add('FAIL', 'EXPECTED_SHEET_MISSING', sheet)
                continue
            try:
                _ = range_boundaries(coord)
                if ':' in coord:
                    raise ValueError('not a cell')
                cell = output[sheet][coord]
            except (ValueError, TypeError, KeyError):
                verdict.add('UNVERIFIED', 'INVALID_CELL_EXPECTATION', coord)
                continue
            expected = rule.get('value') if kind == 'cell_equals' else rule.get('formula')
            actual = cell.value
            valid = (value_equal(actual, expected) if kind == 'cell_equals'
                     else cell.data_type == 'f' and actual == expected and isinstance(expected, str) and expected.startswith('='))
            if verdict.check(valid, kind.upper(), f'expected={expected!r}, actual={actual!r}', f'{sheet}!{coord}'):
                covered.add((sheet, cell.coordinate))
        else:
            verdict.add('UNVERIFIED', 'RULE_TYPE_UNSUPPORTED', kind)


def check_special_parts(source_path, output_path, verdict):
    critical = ('xl/pivotTables/', 'xl/pivotCache/', 'xl/slicer',
                'xl/externalLinks/', 'xl/vbaProject.bin', 'xl/activeX/')
    with zipfile.ZipFile(source_path) as a, zipfile.ZipFile(output_path) as b:
        sa = {n for n in a.namelist() if n.startswith(critical) or n == 'xl/vbaProject.bin'}
        sb = {n for n in b.namelist() if n.startswith(critical) or n == 'xl/vbaProject.bin'}
        verdict.check(sa == sb, 'SPECIAL_PARTS_PRESERVED', f'missing={sorted(sa-sb)}, added={sorted(sb-sa)}')
        for n in sa & sb:
            if a.read(n) != b.read(n):
                verdict.add('UNVERIFIED', 'SPECIAL_PART_CHANGED', n)


def verify(payload):
    v = Verdict()
    source_path = payload.get('source')
    output_path = payload.get('output')
    if not isinstance(source_path, str) or not isinstance(output_path, str):
        v.add('UNVERIFIED', 'SOURCE_OUTPUT_PATH_MISSING')
        return v.report()
    if not valid_file(source_path, v, 'SOURCE') or not valid_file(output_path, v, 'OUTPUT'):
        return v.report()
    source_hash, output_hash = digest(source_path), digest(output_path)
    if payload.get('sourceSha256') and payload['sourceSha256'] != source_hash:
        v.add('FAIL', 'SOURCE_BASELINE_HASH_MISMATCH')
        return v.report(source_hash, output_hash)
    v.add('PASS', 'SOURCE_AND_OUTPUT_OPENXML_INTEGRITY')
    src = dst = None
    refs = {}
    try:
        src, dst = load(source_path), load(output_path)
        for name, ref in (payload.get('references') or {}).items():
            if not isinstance(name, str) or not isinstance(ref, str) or not valid_file(ref, v, 'REFERENCE'):
                return v.report(source_hash, output_hash)
            refs[name] = load(ref)
        if src.sheetnames != dst.sheetnames:
            v.add('FAIL', 'SHEET_LIST_CHANGED', f'original={src.sheetnames}; output={dst.sheetnames}')
        else:
            v.add('PASS', 'SHEET_LIST_PRESERVED')
        if str(src.defined_names) != str(dst.defined_names):
            v.add('FAIL', 'DEFINED_NAMES_CHANGED')
        protected = set(src.sheetnames) & set(dst.sheetnames)
        changed = set()
        scanned_cells = 0
        has_charts_or_images = False
        for sheet in protected:
            left, right = src[sheet], dst[sheet]
            if sheet_fingerprint(left) != sheet_fingerprint(right):
                v.add('FAIL' if isinstance(payload.get('contract'), dict) and payload['contract'].get('version') == 1 else 'UNVERIFIED', 'SHEET_STRUCTURE_CHANGED', sheet)
            coords = set(left._cells) | set(right._cells)
            scanned_cells += len(coords)
            has_charts_or_images = has_charts_or_images or bool(left._charts or right._charts or left._images or right._images)
            if scanned_cells > MAX_CELLS:
                v.add('UNVERIFIED', 'CELL_SCAN_BUDGET_EXCEEDED', sheet)
                return v.report(source_hash, output_hash)
            for idx in coords:
                a, b = left._cells.get(idx), right._cells.get(idx)
                a_sig = cell_fingerprint(a) if a else (None, 'n', 'General', *(['']*6), None, None)
                b_sig = cell_fingerprint(b) if b else (None, 'n', 'General', *(['']*6), None, None)
                if a_sig != b_sig:
                    cell = a or b
                    changed.add((sheet, cell.coordinate))
                    # Formatting, comments and hyperlinks must not silently change.
                    if a and b and a_sig[2:] != b_sig[2:]:
                        v.add('FAIL', 'CELL_FORMAT_OR_METADATA_CHANGED', '', f'{sheet}!{cell.coordinate}')
                    if not a and b and (b.has_style or b.comment or b.hyperlink):
                        v.add('FAIL', 'NEW_CELL_UNEXPECTED_FORMAT', '', f'{sheet}!{cell.coordinate}')
                    if a and not b and (a.has_style or a.comment or a.hyperlink):
                        v.add('FAIL', 'DELETED_CELL_FORMAT', '', f'{sheet}!{cell.coordinate}')
        contract = payload.get('contract')
        covered = set()
        check_contract(src, dst, refs, contract, v, covered)
        allowed = contract.get('allowRanges', []) if isinstance(contract, dict) else []
        if not isinstance(allowed, list):
            allowed = []
            v.add('UNVERIFIED', 'INVALID_ALLOW_RANGES')
        for sheet, coord in changed:
            if (sheet, coord) in covered:
                continue
            if contains(sheet, coord, allowed):
                v.add('UNVERIFIED', 'CHANGED_CELL_WITHOUT_INDEPENDENT_ORACLE', '', f'{sheet}!{coord}')
            else:
                v.add('FAIL' if isinstance(contract, dict) and contract.get('version') == 1 else 'UNVERIFIED',
                      'UNEXPECTED_CHANGE' if isinstance(contract, dict) and contract.get('version') == 1 else 'UNSCOPED_CHANGE',
                      '', f'{sheet}!{coord}')
        if changed and has_charts_or_images:
            v.add('UNVERIFIED', 'CHART_OR_IMAGE_CONTENT_NOT_PROVEN',
                  'Chart references and embedded image contents require separate verification')
        if changed and any(cell.data_type == 'f' for sheet in dst for cell in sheet._cells.values()):
            v.add('UNVERIFIED', 'FORMULA_RECALCULATION_NOT_PROVEN',
                  'Preserved formula text is not evidence of fresh calculated values')
        if isinstance(contract, dict) and contract.get('requireChanges') and not changed:
            v.add('FAIL', 'EXPECTED_EDIT_NOT_PERFORMED')
        v.add('PASS', 'ALL_CHANGED_CELLS_ACCOUNTED_FOR') if not (changed - covered) else None
        check_special_parts(source_path, output_path, v)
    except Exception as e:
        v.add('UNVERIFIED', 'VERIFIER_RUNTIME_ERROR', type(e).__name__)
    finally:
        for w in [src, dst, *refs.values()]:
            try:
                if w:
                    w.close()
            except Exception:
                pass
    return v.report(source_hash, output_hash)


if __name__ == '__main__':
    try:
        print(json.dumps(verify(json.load(sys.stdin)), ensure_ascii=False, default=str))
    except Exception as exc:
        print(json.dumps({'status': 'UNVERIFIED', 'counts': {'UNVERIFIED': 1},
                          'checks': [{'status': 'UNVERIFIED', 'code': 'INVALID_REQUEST_OR_VERIFIER_ERROR',
                                      'detail': type(exc).__name__}]}))
