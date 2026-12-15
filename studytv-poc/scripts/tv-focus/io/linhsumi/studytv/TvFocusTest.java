package io.linhsumi.studytv;

import static org.junit.Assert.*;
import static org.robolectric.util.ReflectionHelpers.*;
import android.content.Intent;
import android.os.Looper;
import android.view.InputDevice;
import android.view.InputEvent;
import android.view.KeyEvent;
import android.widget.Button;
import android.widget.FrameLayout;
import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.ShadowSettings;
import org.robolectric.shadows.ShadowViewRootImpl;
import org.robolectric.shadows.ShadowWindowManagerGlobal;

/** Local Android 11 TV window. No API server, account, real media session or network client. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk=30,qualifiers="w960dp-h540dp-land-television-xhdpi")
public class TvFocusTest {
  private QuizService service;
  private FrameLayout overlay;
  private Button[] choices;

  private void open(boolean touch){
    callStaticMethod(ShadowWindowManagerGlobal.class,"setInTouchMode",ClassParameter.from(boolean.class,touch));
    ShadowSettings.setCanDrawOverlays(true);
    // Attach the Service but don't start onCreate's network services.
    service=Robolectric.buildService(QuizService.class).get();
    setField(service,"gradeStore",new GradeQuestionStore(service));
    service.onStartCommand(new Intent().setAction(QuizService.PREFIX+"SHOW"),0,0);
    overlay=getField(service,"overlay");
    choices=getField(service,"choices");
    assertNotNull(overlay);
    Shadows.shadowOf(Looper.getMainLooper()).idle();
    ShadowViewRootImpl window=Shadow.extract(overlay.getParent());
    window.callWindowFocusChanged(true);
    Shadows.shadowOf(Looper.getMainLooper()).idle();
    assertTrue(overlay.hasWindowFocus());
    assertEquals(touch,overlay.isInTouchMode());
  }

  private void press(int code){
    for(int action:new int[]{KeyEvent.ACTION_DOWN,KeyEvent.ACTION_UP}){
      KeyEvent event=new KeyEvent(action,code);
      event.setSource(InputDevice.SOURCE_DPAD);
      callInstanceMethod(overlay.getParent(),"dispatchInputEvent",ClassParameter.from(InputEvent.class,event));
      Shadows.shadowOf(Looper.getMainLooper()).idle();
    }
  }

  @After public void close(){
    if(service==null)return;
    service.onStartCommand(new Intent().setAction(QuizService.PREFIX+"HIDE"),0,0);
    assertNull(getField(service,"overlay"));
  }

  @Test public void remoteAfterTouchFocusesAnAnswerInsteadOfTheContainer(){
    open(true);
    press(KeyEvent.KEYCODE_DPAD_DOWN);
    assertFalse(overlay.isInTouchMode());
    assertSame(choices[0],overlay.findFocus());
    press(KeyEvent.KEYCODE_DPAD_RIGHT);
    assertSame(choices[1],overlay.findFocus());
  }

  @Test public void remoteOnlyNavigatesAndAnswersOnce(){
    open(false);
    assertSame(choices[0],overlay.findFocus());
    press(KeyEvent.KEYCODE_DPAD_RIGHT);assertSame(choices[1],overlay.findFocus());
    press(KeyEvent.KEYCODE_DPAD_DOWN);assertSame(choices[3],overlay.findFocus());
    press(KeyEvent.KEYCODE_DPAD_LEFT);assertSame(choices[2],overlay.findFocus());
    press(KeyEvent.KEYCODE_DPAD_UP);assertSame(choices[0],overlay.findFocus());
    QuestionBank.Question current=getField(service,"current");
    press(KeyEvent.KEYCODE_DPAD_CENTER);
    assertEquals(current.correct==0?1:0,(int)getField(service,"correct"));
    assertEquals(current.correct==0?0:1,(int)getField(service,"wrong"));
    assertFalse(choices[0].isEnabled());
  }
}
