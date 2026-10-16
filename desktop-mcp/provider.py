"""Start the installed Windows-MCP with local desktop reliability fixes."""

from dev_window_policy import install as install_window_policy
from dev_excel_tree import install as install_excel_tree
from dev_excel_gallery_click import install as install_excel_gallery_click
from dev_app_resize import install as install_app_resize
from dev_uwp_launch import install as install_uwp_launch
from dev_launch_wait import install as install_launch_wait
from dev_visual_wait import install as install_visual_wait

install_window_policy()
install_excel_tree()
install_excel_gallery_click()
install_app_resize()
install_uwp_launch()
install_launch_wait()
install_visual_wait()

from windows_mcp.__main__ import main  # noqa: E402


if __name__ == "__main__":
    main()
