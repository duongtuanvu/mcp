"""Regression tests for Excel ribbon priority in the development provider."""

import unittest
from types import SimpleNamespace

from dev_excel_tree import prioritize_excel_children


def node(class_name, control_type="PaneControl"):
    return SimpleNamespace(CachedClassName=class_name, CachedControlTypeName=control_type)


class ExcelTreeTests(unittest.TestCase):
    def test_excel_grid_is_visited_after_ribbon_with_reverse_traversal(self):
        root = node("XLMAIN", "WindowControl")
        ribbon = node("EXCEL2")
        grid = node("XLDESK")
        title = node("TitleBar")
        ordered = prioritize_excel_children(root, [ribbon, grid, title])
        self.assertEqual(list(reversed(ordered)), [title, ribbon, grid])

    def test_other_windows_keep_provider_order(self):
        children = [node("EXCEL2"), node("XLDESK")]
        self.assertIs(prioritize_excel_children(node("Chrome", "WindowControl"), children), children)
        self.assertIs(prioritize_excel_children(node("XLMAIN", "PaneControl"), children), children)

    def test_transient_uia_property_failure_keeps_provider_order(self):
        class BrokenChild:
            @property
            def CachedClassName(self):
                raise RuntimeError("UIA element disappeared")

        children = [node("EXCEL2"), BrokenChild()]
        self.assertIs(prioritize_excel_children(node("XLMAIN", "WindowControl"), children), children)


if __name__ == "__main__":
    unittest.main()
