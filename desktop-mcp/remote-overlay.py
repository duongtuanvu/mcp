"""Click-through remote-control frame with an independent, clickable Stop button.

The aggregator owns this process through stdio. stdout is reserved for JSON events.
"""

import ctypes
from ctypes import wintypes
import json
import os
import queue
import sys
import threading
import tkinter as tk


user32 = ctypes.windll.user32
user32.SetProcessDPIAware()
user32.GetAncestor.argtypes = [wintypes.HWND, wintypes.UINT]
user32.GetAncestor.restype = wintypes.HWND
user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
user32.GetWindowLongW.restype = ctypes.c_long
user32.SetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_long]
user32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int,
                               ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.UINT]
user32.GetCursorPos.argtypes = [ctypes.c_void_p]
user32.GetForegroundWindow.restype = wintypes.HWND
user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
user32.SetForegroundWindow.argtypes = [wintypes.HWND]
user32.IsIconic.argtypes = [wintypes.HWND]
user32.IsWindowVisible.argtypes = [wintypes.HWND]
user32.ShowWindowAsync.argtypes = [wintypes.HWND, ctypes.c_int]
SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN = 76, 77
SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN = 78, 79
GWL_EXSTYLE = -20
WS_EX_TRANSPARENT = 0x20
WS_EX_TOOLWINDOW = 0x80
WS_EX_NOACTIVATE = 0x08000000
HWND_TOPMOST = -1
SWP_NOACTIVATE = 0x0010
SWP_SHOWWINDOW = 0x0040
SW_SHOWNOACTIVATE = 4
FRAME = "#19b8fa"
PANEL = "#15222c"
TRANSPARENT = "#ff00fe"


class Point(ctypes.Structure):
    _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]


def virtual_screen():
    return tuple(user32.GetSystemMetrics(item) for item in (
        SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN
    ))


def style_window(window, click_through):
    window.update_idletasks()
    hwnd = user32.GetAncestor(window.winfo_id(), 2)
    style = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
    style |= WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE
    if click_through:
        style |= WS_EX_TRANSPARENT
    user32.SetWindowLongW(hwnd, GWL_EXSTYLE, style)
    return hwnd


def place(hwnd, x, y, width, height):
    user32.SetWindowPos(hwnd, HWND_TOPMOST, x, y, width, height,
                        SWP_NOACTIVATE | SWP_SHOWWINDOW)


class Overlay:
    def __init__(self):
        self.previous_foreground = user32.GetForegroundWindow()
        self.root = tk.Tk()
        self.root.withdraw()
        self.windows = []
        self.placements = []
        self.events = queue.Queue()
        self.stopped = False
        self.cursor = Point()
        self.last_cursor = None
        self.ticks = 0
        self.make_frame()
        self.make_cursor()
        self.make_stop()
        self.restore_focus()
        threading.Thread(target=self.read_commands, daemon=True).start()
        self.root.after(60, self.tick)

    def make_frame(self):
        x, y, width, height = virtual_screen()
        thickness = 4
        edges = (
            (x, y, width, thickness),
            (x, y + height - thickness, width, thickness),
            (x, y, thickness, height),
            (x + width - thickness, y, thickness, height),
        )
        for left, top, edge_width, edge_height in edges:
            window = tk.Toplevel(self.root, bg=FRAME)
            window.withdraw()
            window.overrideredirect(True)
            window.attributes("-topmost", True)
            hwnd = style_window(window, True)
            place(hwnd, left, top, edge_width, edge_height)
            self.windows.append(window)
            self.placements.append((hwnd, left, top, edge_width, edge_height))

    def make_cursor(self):
        self.marker = tk.Toplevel(self.root, bg=TRANSPARENT)
        self.marker.withdraw()
        self.marker.overrideredirect(True)
        self.marker.attributes("-transparentcolor", TRANSPARENT)
        self.marker.attributes("-topmost", True)
        canvas = tk.Canvas(self.marker, width=28, height=28, bg=TRANSPARENT,
                           highlightthickness=0)
        canvas.create_oval(3, 3, 25, 25, outline=FRAME, width=3)
        canvas.pack()
        self.marker_hwnd = style_window(self.marker, True)

    def make_stop(self):
        self.panel = tk.Toplevel(self.root, bg=PANEL)
        self.panel.withdraw()
        self.panel.overrideredirect(True)
        self.panel.attributes("-topmost", True)
        label = tk.Label(self.panel, text="REMOTE CONTROL", bg=PANEL,
                         fg="white", font=("Segoe UI", 9, "bold"), padx=10)
        label.pack(side="left", pady=5)
        button = tk.Button(self.panel, text="Stop", command=self.stop,
                           bg="#d33742", fg="white", activebackground="#b82b35",
                           relief="flat", font=("Segoe UI", 9, "bold"),
                           padx=12, cursor="hand2")
        button.pack(side="right", padx=5, pady=5)
        width, height = 202, 39
        panel_hwnd = style_window(self.panel, False)
        x, y, screen_width, _ = virtual_screen()
        place(panel_hwnd, x + screen_width - width - 16, y + 16, width, height)
        self.placements.append((panel_hwnd, x + screen_width - width - 16, y + 16, width, height))

    def restore_focus(self):
        foreground = user32.GetForegroundWindow()
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(foreground, ctypes.byref(pid))
        if pid.value == os.getpid() and self.previous_foreground:
            user32.SetForegroundWindow(self.previous_foreground)

    def read_commands(self):
        for line in sys.stdin:
            try:
                command = json.loads(line)
            except json.JSONDecodeError:
                continue
            if command.get("command") == "close":
                self.events.put("close")
                return
        self.events.put("close")

    def tick(self):
        try:
            while True:
                if self.events.get_nowait() == "close":
                    self.root.quit()
                    return
        except queue.Empty:
            pass
        if user32.GetCursorPos(ctypes.byref(self.cursor)):
            current = (self.cursor.x, self.cursor.y)
            if current != self.last_cursor:
                place(self.marker_hwnd, current[0] - 14, current[1] - 14, 28, 28)
                self.last_cursor = current
        self.ticks += 1
        if self.ticks % 8 == 0:
            for hwnd, x, y, width, height in self.placements:
                if user32.IsIconic(hwnd) or not user32.IsWindowVisible(hwnd):
                    user32.ShowWindowAsync(hwnd, SW_SHOWNOACTIVATE)
                place(hwnd, x, y, width, height)
        self.root.after(60, self.tick)

    def stop(self):
        if self.stopped:
            return
        self.stopped = True
        print(json.dumps({"event": "stop"}), flush=True)
        self.root.quit()

    def run(self):
        try:
            print(json.dumps({"event": "ready", "screen": virtual_screen()}), flush=True)
            self.root.mainloop()
        finally:
            self.root.destroy()


if __name__ == "__main__":
    Overlay().run()
