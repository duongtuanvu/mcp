package io.linhsumi.studytv;

import android.content.ComponentName;
import android.content.Context;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;

public final class MediaListener extends NotificationListenerService {
  static ComponentName component(Context ctx) { return new ComponentName(ctx, MediaListener.class); }
  static boolean enabled(Context ctx) {
    String v = Settings.Secure.getString(ctx.getContentResolver(), "enabled_notification_listeners");
    if (v == null || v.isEmpty()) return false;
    for (String entry: v.split(":")) {
      if (component(ctx).equals(ComponentName.unflattenFromString(entry))) return true;
    }
    return false;
  }
}
