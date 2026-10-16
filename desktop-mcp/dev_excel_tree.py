"""Keep Excel's ribbon reachable when the UIA tree budget is exhausted.

Windows-MCP walks native UIA siblings in reverse order. Excel exposes its
worksheet grid (XLDESK) before the ribbon in the root child list, so the
reverse walk spends the entire 500-element budget on cells. Moving XLDESK to
the front makes it the last subtree visited while preserving all other apps.
"""


def prioritize_excel_children(node, children):
    try:
        if node.CachedClassName != "XLMAIN" or node.CachedControlTypeName != "WindowControl":
            return children
        classified = [(child, child.CachedClassName) for child in children]
    except Exception:
        return children
    if not any(class_name == "XLDESK" for _, class_name in classified):
        return children
    return ([child for child, class_name in classified if class_name == "XLDESK"]
            + [child for child, class_name in classified if class_name != "XLDESK"])


def install() -> None:
    from windows_mcp.tree.cache_utils import CachedControlHelper

    original = CachedControlHelper.get_cached_children
    if getattr(original, "_dev_excel_priority", False):
        return

    def get_cached_children(node, cache_request=None):
        return prioritize_excel_children(node, original(node, cache_request))

    get_cached_children._dev_excel_priority = True
    CachedControlHelper.get_cached_children = staticmethod(get_cached_children)
