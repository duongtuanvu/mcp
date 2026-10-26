"""Pure selection tests: only the Close control inside the genuine Chrome infobar."""
import unittest
from cdp_automation_infobar import choose_banner_control, iter_chrome_chromeui

WIN=(0,0,1920,1080)
def sig(name,rect):
    return {'signal':name,'rect':rect,'node':object()}

class InfobarSelectorTests(unittest.TestCase):
    def setUp(self):
        self.real=[
            sig('banner',(700,96,1050,118)),
            sig('settings',(1059,91,1193,125)),
            sig('close',(1871,90,1910,129)),
            sig('close',(1873,0,1920,40)), # Chrome window close is NOT banner close
            sig('close',(240,6,269,34)),  # Chrome tab close is NOT banner close
        ]

    def test_selects_only_infobar_close_not_window_or_tab(self):
        selected,status=choose_banner_control(self.real,WIN)
        self.assertEqual(status,'verified')
        self.assertEqual(selected['rect'],(1871,90,1910,129))

    def test_no_banner_fails(self):
        item,status=choose_banner_control([x for x in self.real if x['signal']!='banner'],WIN)
        self.assertIsNone(item)

    def test_no_settings_fails(self):
        item,status=choose_banner_control([x for x in self.real if x['signal']!='settings'],WIN)
        self.assertIsNone(item)

    def test_window_close_not_allowed(self):
        item,status=choose_banner_control(self.real[:2]+self.real[3:],WIN)
        self.assertIsNone(item)

    def test_ambiguous_infobar_closes_fail(self):
        item,status=choose_banner_control(self.real+[sig('close',(1872,89,1908,130))],WIN)
        self.assertIsNone(item)

    def test_banner_text_far_away_fails(self):
        fake=self.real.copy()
        fake[0]=sig('banner',(700,530,1060,570))
        item,status=choose_banner_control(fake,WIN)
        self.assertIsNone(item)

    def test_document_descendants_are_never_scanned(self):
        class Node:
            def __init__(self,kind='',children=None):
                self.ControlTypeName=kind
                self.children=children or []
            def GetChildren(self):
                return self.children
        fake=Node('TextControl')
        document=Node('DocumentControl',[fake])
        root=Node('PaneControl',[document,Node('ButtonControl')])
        controls=list(iter_chrome_chromeui(root))
        self.assertIn(root,controls)
        self.assertNotIn(document,controls)
        self.assertNotIn(fake,controls)
        self.assertEqual(len(controls),2)

if __name__=='__main__':
    unittest.main()
