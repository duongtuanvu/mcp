import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from openpyxl import Workbook, load_workbook
from openpyxl.styles import PatternFill

SCRIPT = Path(__file__).resolve().parents[1] / 'lib' / 'source-output-verifier.py'


class SourceOutputVerifierTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)
        self.original = self.dir / 'original.xlsx'
        self.result = self.dir / 'result.xlsx'
        self.reference = self.dir / 'BOM.xlsx'
        w = Workbook()
        s = w.active
        s.title = 'Balance Sheet'
        s.append(['Item', 'Color', 'Size', 'NEED QTY', 'Original Formula'])
        s.append(['Care Label', 'Black', 'S', 100, None])
        s.append(['Care Label', 'Black', 'M', 150, None])
        s.append(['Hang Tag', 'White', 'L', 200, None])
        w.create_sheet('Notes')['A1'] = 'Keep unchanged'
        w.save(self.original)
        w.save(self.result)
        b = Workbook()
        s = b.active
        s.title = 'BOM'
        s.append(['Item', 'Color', 'Size', 'NEED QTY'])
        s.append(['Care Label', 'Black', 'S', 120])
        s.append(['Care Label', 'Black', 'M', 180])
        s.append(['Hang Tag', 'White', 'L', 240])
        b.save(self.reference)
        self.contract = {'version': 1, 'coverageAttested': True, 'expectations': [{
            'type': 'lookup', 'reference': 'BOM', 'referenceSheet': 'BOM',
            'targetSheet': 'Balance Sheet',
            'keys': {'Item': 'Item', 'Color': 'Color', 'Size': 'Size'},
            'targetColumn': 'NEED QTY', 'referenceColumn': 'NEED QTY'
        }], 'requireChanges': True}

    def run_verifier(self, contract=None):
        payload = {'source': str(self.original), 'output': str(self.result),
                   'references': {'BOM': str(self.reference)},
                   'contract': self.contract if contract is None else contract}
        run = subprocess.run([sys.executable, str(SCRIPT)], input=json.dumps(payload),
                             text=True, capture_output=True)
        self.assertEqual(run.returncode, 0, run.stderr)
        return json.loads(run.stdout)

    def apply(self, edits):
        w = load_workbook(self.result)
        for sheet, pos, value in edits:
            w[sheet][pos] = value
        w.save(self.result)

    def codes(self, report):
        return [i['code'] for i in report['checks']]

    def test_correct_lookup_full_preservation_pass(self):
        self.apply([('Balance Sheet', 'D2', 120), ('Balance Sheet', 'D3', 180), ('Balance Sheet', 'D4', 240)])
        report = self.run_verifier()
        self.assertEqual(report['status'], 'PASS', report)

    def test_one_wrong_value_fails(self):
        self.apply([('Balance Sheet', 'D2', 120), ('Balance Sheet', 'D3', 179), ('Balance Sheet', 'D4', 240)])
        report = self.run_verifier()
        self.assertEqual(report['status'], 'FAIL', report)
        self.assertIn('LOOKUP_VALUE', self.codes(report))

    def test_unchanged_formula_after_data_edit_is_unverified_until_recalculated(self):
        for filename in (self.original, self.result):
            w = load_workbook(filename)
            w['Balance Sheet']['E2'] = '=D2*2'
            w.save(filename)
        self.apply([('Balance Sheet', 'D2', 120), ('Balance Sheet', 'D3', 180), ('Balance Sheet', 'D4', 240)])
        contract = {**self.contract, 'expectations': [*self.contract['expectations'],
                    {'type': 'formula_equals', 'sheet': 'Balance Sheet', 'cell': 'E2', 'formula': '=D2*2'}]}
        report = self.run_verifier(contract)
        self.assertEqual(report['status'], 'UNVERIFIED', report)
        self.assertIn('FORMULA_RECALCULATION_NOT_PROVEN', self.codes(report))

    def test_wrong_formula_other_column_fails(self):
        self.apply([('Balance Sheet', 'D2', 120), ('Balance Sheet', 'D3', 180), ('Balance Sheet', 'D4', 240),
                    ('Balance Sheet', 'E2', '=5*2')])
        report = self.run_verifier()
        self.assertEqual(report['status'], 'FAIL', report)
        self.assertIn('UNEXPECTED_CHANGE', self.codes(report))

    def test_changed_unrelated_sheet_fails(self):
        self.apply([('Balance Sheet', 'D2', 120), ('Balance Sheet', 'D3', 180), ('Balance Sheet', 'D4', 240),
                    ('Notes', 'A1', 'Tampered')])
        report = self.run_verifier()
        self.assertEqual(report['status'], 'FAIL', report)
        self.assertIn('UNEXPECTED_CHANGE', self.codes(report))

    def test_wrong_format_fails(self):
        self.apply([('Balance Sheet', 'D2', 120), ('Balance Sheet', 'D3', 180), ('Balance Sheet', 'D4', 240)])
        w = load_workbook(self.result)
        w['Balance Sheet']['B2'].fill = PatternFill('solid', fgColor='FF0000')
        w.save(self.result)
        report = self.run_verifier()
        self.assertEqual(report['status'], 'FAIL', report)
        self.assertIn('CELL_FORMAT_OR_METADATA_CHANGED', self.codes(report))

    def test_new_cell_with_unexpected_format_fails_even_if_value_matches(self):
        self.apply([('Balance Sheet', 'D2', 120), ('Balance Sheet', 'D3', 180), ('Balance Sheet', 'D4', 240),
                    ('Notes', 'B2', 'Approved')])
        w = load_workbook(self.result)
        w['Notes']['B2'].fill = PatternFill('solid', fgColor='FF0000')
        w.save(self.result)
        contract = {**self.contract, 'expectations': [*self.contract['expectations'],
                    {'type': 'cell_equals', 'sheet': 'Notes', 'cell': 'B2', 'value': 'Approved'}]}
        report = self.run_verifier(contract)
        self.assertEqual(report['status'], 'FAIL', report)
        self.assertIn('NEW_CELL_UNEXPECTED_FORMAT', self.codes(report))

    def test_missing_oracle_unverified_not_pass(self):
        self.apply([('Balance Sheet', 'D2', 120)])
        report = self.run_verifier({})
        self.assertNotEqual(report['status'], 'PASS', report)
        self.assertIn('CONTRACT_MISSING_OR_UNSUPPORTED', self.codes(report))

    def test_allowed_change_without_oracle_unverified(self):
        self.apply([('Balance Sheet', 'D2', 120), ('Balance Sheet', 'D3', 180), ('Balance Sheet', 'D4', 240),
                    ('Balance Sheet', 'E2', '=D2*3')])
        contract = {**self.contract, 'allowRanges': ['Balance Sheet!E2:E2']}
        report = self.run_verifier(contract)
        self.assertEqual(report['status'], 'UNVERIFIED', report)
        self.assertIn('CHANGED_CELL_WITHOUT_INDEPENDENT_ORACLE', self.codes(report))

    def test_duplicate_reference_key_fails(self):
        b = load_workbook(self.reference)
        b['BOM'].append(['Care Label', 'Black', 'S', 999])
        b.save(self.reference)
        self.apply([('Balance Sheet', 'D2', 120), ('Balance Sheet', 'D3', 180), ('Balance Sheet', 'D4', 240)])
        report = self.run_verifier()
        self.assertEqual(report['status'], 'FAIL', report)
        self.assertIn('DUPLICATE_REFERENCE_KEY', self.codes(report))

    def test_missing_result_fails(self):
        self.result.unlink()
        self.assertEqual(self.run_verifier()['status'], 'FAIL')

    def test_unattested_requirement_coverage_is_unverified(self):
        self.apply([('Balance Sheet', 'D2', 120), ('Balance Sheet', 'D3', 180), ('Balance Sheet', 'D4', 240)])
        contract = {**self.contract, 'coverageAttested': False}
        report = self.run_verifier(contract)
        self.assertEqual(report['status'], 'UNVERIFIED', report)
        self.assertIn('REQUIREMENT_COVERAGE_NOT_ATTESTED', self.codes(report))

    def test_empty_change_fails_when_required(self):
        report = self.run_verifier()
        self.assertEqual(report['status'], 'FAIL', report)
        self.assertIn('EXPECTED_EDIT_NOT_PERFORMED', self.codes(report))


if __name__ == '__main__':
    unittest.main()
