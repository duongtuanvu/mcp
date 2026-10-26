"""Dismiss Chrome's 'controlled by automated test software' infobar only.

Only use on an already-approved user-initiated personal Chrome Browser CDP flow.
Never disable remote debugging, press 'Turn off in settings', close a tab/window,
or click based on a fixed screen coordinate.
"""
import json
import os
import sys
import time
from collections import deque

import psutil
import win32gui
import win32process
import windows_mcp.uia as uia

BANNER = 'chrome is being controlled by automated test software'
SETTINGS = 'turn off in settings'
CLOSE_NAMES = ('close', 'dismiss', 'close notification', 'close this notification')
MAX_SECONDS = 8.0


def emit(status):
    print(json.dumps({'status': status}, separators=(',', ':')), flush=True)


def read(node, attribute, default=None):
    try:
        return getattr(node, attribute)
    except Exception:
        return default


def rect_of(node):
    r = read(node, 'BoundingRectangle')
    if r is None:
        return None
    try:
        return (int(r.left), int(r.top), int(r.right), int(r.bottom))
    except Exception:
        return None


def iter_chrome_chromeui(top, max_nodes=3500, max_depth=14):
    # Never enter page DocumentControl; page content could spoof this banner.
    pending = deque([(top, 0)])
    visited = 0
    while pending and visited < max_nodes:
        node, depth = pending.popleft()
        visited += 1
        kind = str(read(node, 'ControlTypeName', '') or '')
        if kind in ('DocumentControl', 'EditControl'):
            continue
        yield node
        if depth < max_depth:
            try:
                pending.extend((child, depth + 1) for child in node.GetChildren()[:90])
            except Exception:
                pass


def real_chrome_pid(pid):
    try:
        process = psutil.Process(pid)
        exe = os.path.normcase(os.path.normpath(process.exe()))
        return process.name().lower() == 'chrome.exe' and exe.endswith(
            os.path.normcase(os.path.join('Chrome', 'Application', 'chrome.exe')))
    except (psutil.Error, ValueError, OSError):
        return False


def choose_banner_control(signals, window_rect):
    # Pure selector for isolated unit testing. A Close button is safe ONLY
    # if an exact Chrome automation notice + matching settings button coexist
    # in the same native Chrome UI (never in a website document).
    banners = [x for x in signals if x['signal'] == 'banner']
    settings = [x for x in signals if x['signal'] == 'settings']
    closes = [x for x in signals if x['signal'] == 'close']
    if len(banners) != 1 or len(settings) != 1:
        return None, 'banner_not_unique_or_missing'
    wb, ws = banners[0]['rect'], settings[0]['rect']
    if wb is None or ws is None or window_rect is None:
        return None, 'banner_geometry_unavailable'
    wl, wt, wr, wbottom = window_rect
    # Chrome's security infobar sits below the address/toolbar region;
    # never mistake the window Close button (top-right of the title bar).
    sy = (ws[1] + ws[3]) / 2
    if not (wt + 45 <= sy <= wt + 230 and wl <= ws[0] < ws[2] <= wr):
        return None, 'settings_not_in_infobar'
    by = (wb[1] + wb[3]) / 2
    if not (wt + 42 <= by <= wt + 235 and abs(by - sy) < 55):
        return None, 'banner_not_in_infobar'
    matches=[]
    for close in closes:
        r=close['rect']
        if r is None: continue
        cx=(r[0]+r[2])/2
        cy=(r[1]+r[3])/2
        if (wt + 50 < cy < wt + 240 and
            wr - 105 < cx < wr + 3 and
            abs(cy - sy) < 36 and
            r[2]-r[0] <= 90 and r[3]-r[1] <= 90):
            matches.append(close)
    if len(matches)!=1:
        return None, 'close_button_not_unique_or_missing'
    return matches[0], 'verified'


def find_infobar():
    deadline = time.monotonic()+MAX_SECONDS
    matches=[]
    try:
        top_windows = uia.GetRootControl().GetChildren()
    except Exception:
        return None, 'uia_root_unavailable'
    for top in top_windows:
        if time.monotonic()>deadline: break
        try:
            pid=int(top.ProcessId)
            hwnd=int(top.NativeWindowHandle or 0)
            if not real_chrome_pid(pid) or hwnd<=0:
                continue
            if not win32gui.IsWindow(hwnd) or not win32gui.IsWindowVisible(hwnd):
                continue
            if win32gui.IsIconic(hwnd):
                continue
            _, owner=win32process.GetWindowThreadProcessId(hwnd)
            if int(owner)!=pid:
                continue
            top_rect=rect_of(top)
            signals=[]
            for node in iter_chrome_chromeui(top):
                if time.monotonic()>deadline:break
                try:
                    if int(node.ProcessId)!=pid:continue
                    kind=str(read(node,'ControlTypeName','') or '')
                    name=str(read(node,'Name','') or '').strip().lower()
                    if not name:continue
                    signal=None
                    if BANNER in name and kind in ('TextControl','StaticTextControl','PaneControl','GroupControl'):
                        signal='banner'
                    elif name==SETTINGS and kind=='ButtonControl':
                        signal='settings'
                    elif name in CLOSE_NAMES and kind=='ButtonControl':
                        signal='close'
                    if signal:
                        signals.append({'signal':signal,'rect':rect_of(node),'node':node})
                except Exception:
                    continue
            button, status=choose_banner_control(signals,top_rect)
            if status=='verified' and button:
                matches.append({'pid':pid,'hwnd':hwnd,'rect':button['rect'],'button':button['node']})
        except Exception:
            continue
    if len(matches)!=1:
        return None, ('banner_absent' if len(matches)==0 else 'multiple_infobars')
    match=matches[0]
    try:
        button=match['button']
        if not button.IsEnabled or button.IsOffscreen:
            return None,'close_button_not_actionable'
        if button.GetInvokePattern() is None:
            return None,'close_button_invoke_unsupported'
    except Exception:
        return None,'close_button_validation_failed'
    return match,'verified'


def main():
    if len(sys.argv)!=2 or sys.argv[1] not in ('--probe','--dismiss'):
        emit('invalid_arguments')
        return
    try:
        first,status=find_infobar()
        if first is None:
            emit(status)
            return
        if sys.argv[1]=='--probe':
            emit('verified')
            return
        # Fresh second UIA traversal, rechecking the identical Chrome window
        # and exactly the same native Close control on the info bar.
        second,status=find_infobar()
        if (second is None or first['pid']!=second['pid'] or
            first['hwnd']!=second['hwnd'] or first['rect']!=second['rect']):
            emit('banner_changed')
            return
        _,owner=win32process.GetWindowThreadProcessId(second['hwnd'])
        if (int(owner)!=second['pid'] or not win32gui.IsWindow(second['hwnd']) or
            not win32gui.IsWindowVisible(second['hwnd'])):
            emit('chrome_window_changed')
            return
        invoked=second['button'].GetInvokePattern().Invoke(waitTime=0)
        emit('infobar_dismissed' if invoked else 'invoke_returned_false')
    except Exception as e:
        emit('uia_error_'+type(e).__name__)


if __name__=='__main__':
    main()
