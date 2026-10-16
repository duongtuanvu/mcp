import unittest
from unittest.mock import Mock, patch

import dev_excel_gallery_click as gallery


class Rect:
    def contains(self, x, y):
        return 361 <= x < 389 and 426 <= y < 450


class ExcelGalleryClickTests(unittest.TestCase):
    def setUp(self):
        self.foreground = {"pid": 17708, "process": "EXCEL.EXE"}
        self.pattern = Mock()
        self.pattern.Invoke.return_value = True
        self.item = Mock(ProcessId=17708, ControlTypeName="ListItemControl",
                         BoundingRectangle=Rect())
        self.item.GetInvokePattern.return_value = self.pattern
        self.group = Mock(ProcessId=17708, ClassName="NetUIGalleryCategoryContainer")
        self.group.GetChildren.return_value = [self.item]

    def test_resolves_exact_swatch_not_its_container(self):
        with patch.object(gallery, "ControlFromPoint", return_value=self.group):
            self.assertIs(gallery._gallery_item_at(375, 438, self.foreground), self.item)
            self.assertIsNone(gallery._gallery_item_at(400, 438, self.foreground))

    def test_refuses_other_process(self):
        with patch.object(gallery, "ControlFromPoint", return_value=self.group):
            self.assertIsNone(gallery._gallery_item_at(375, 438, {"pid": 99, "process": "chrome.exe"}))
            self.item.ProcessId = 99
            self.assertIsNone(gallery._gallery_item_at(375, 438, self.foreground))

    def test_invokes_gallery_item_and_preserves_other_clicks(self):
        ordinary = Mock()
        def ordinary_click(*args, **kwargs):
            return ordinary(*args, **kwargs)
        with (patch.object(gallery.Desktop, "click", ordinary_click),
              patch.object(gallery, "foreground_info", return_value=self.foreground),
              patch.object(gallery, "ControlFromPoint", return_value=self.group)):
            gallery.install()
            gallery.Desktop.click(object(), [375, 438])
            self.pattern.Invoke.assert_called_once_with(waitTime=0.05)
            ordinary.assert_not_called()

            gallery.Desktop.click(object(), [400, 438])
            ordinary.assert_called_once_with(unittest.mock.ANY, [400, 438], button="left", clicks=1)

    def test_failed_invoke_does_not_replay_mouse_click(self):
        self.pattern.Invoke.return_value = False
        ordinary = Mock()
        def ordinary_click(*args, **kwargs):
            return ordinary(*args, **kwargs)
        with (patch.object(gallery.Desktop, "click", ordinary_click),
              patch.object(gallery, "foreground_info", return_value=self.foreground),
              patch.object(gallery, "ControlFromPoint", return_value=self.group)):
            gallery.install()
            with self.assertRaisesRegex(RuntimeError, "Invoke returned false"):
                gallery.Desktop.click(object(), [375, 438])
            ordinary.assert_not_called()


if __name__ == "__main__":
    unittest.main()
