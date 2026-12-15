package io.linhsumi.studytv;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.view.View;
import org.json.JSONArray;
import org.json.JSONObject;

/** Draw the authored diagram-v1 data locally without a network or WebView. */
final class QuestionDiagramView extends View {
  private JSONObject diagram;
  private final Path polygon=new Path();
  private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
  QuestionDiagramView(Context context){super(context);}
  void setDiagram(JSONObject value){
    diagram=value;setVisibility(value==null?GONE:VISIBLE);invalidate();
  }
  private float n(JSONObject p,String key,float fallback){return (float)p.optDouble(key,fallback);}
  private int color(JSONObject p,String key,int fallback){
    try{return Color.parseColor(p.getString(key));}catch(Exception e){return fallback;}
  }
  // Validate all points before drawing; a partial outline changes the question.
  static float[] polygonPoints(JSONArray points){
    if(points==null||points.length()<3)return null;
    float[] coords=new float[2*points.length()];
    for(int i=0;i<points.length();i++){
      JSONArray point=points.optJSONArray(i);
      if(point==null||point.length()!=2)return null;
      for(int axis=0;axis<2;axis++){
        float value=(float)point.optDouble(axis,Double.NaN);
        if(!Float.isFinite(value))return null;
        coords[2*i+axis]=value;
      }
    }
    return coords;
  }
  @Override protected void onDraw(Canvas canvas){
    super.onDraw(canvas);if(diagram==null)return;
    float w=n(diagram,"width",320),h=n(diagram,"height",180);
    if(w<=0||h<=0)return;
    // Fit the full authored canvas inside the frame. Do not clip corner labels.
    float width=getWidth()-getPaddingLeft()-getPaddingRight();
    float height=getHeight()-getPaddingTop()-getPaddingBottom();
    if(width<=0||height<=0)return;
    float scale=Math.min(width/w,height/h);
    canvas.save();
    canvas.translate(getPaddingLeft()+(width-w*scale)/2,getPaddingTop()+(height-h*scale)/2);
    canvas.scale(scale,scale);
    paint.setStyle(Paint.Style.FILL);paint.setColor(Color.WHITE);canvas.drawRect(0,0,w,h,paint);
    JSONArray elements=diagram.optJSONArray("primitives");
    if(elements!=null)for(int i=0;i<elements.length();i++){
      JSONObject p=elements.optJSONObject(i);if(p==null)continue;
      float x=n(p,"x",0),y=n(p,"y",0),right=x+n(p,"w",0),bottom=y+n(p,"h",0);
      String type=p.optString("type");
      paint.setStyle(Paint.Style.FILL);paint.setColor(color(p,"fill",Color.TRANSPARENT));
      if("rect".equals(type))canvas.drawRect(x,y,right,bottom,paint);
      else if("circle".equals(type))canvas.drawCircle(n(p,"cx",x),n(p,"cy",y),n(p,"r",0),paint);
      else if("polygon".equals(type)){
        float[] coords=polygonPoints(p.optJSONArray("points"));
        if(coords==null)continue;
        polygon.rewind();
        polygon.moveTo(coords[0],coords[1]);
        for(int j=2;j<coords.length;j+=2)polygon.lineTo(coords[j],coords[j+1]);
        polygon.close();
        canvas.drawPath(polygon,paint);
      }
      else if("text".equals(type)){
        paint.setColor(color(p,"fill",Color.BLACK));paint.setTextSize(n(p,"size",14));
        paint.setTextAlign(Paint.Align.CENTER);canvas.drawText(p.optString("value"),x,y,paint);continue;
      }
      paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(n(p,"width",1));paint.setColor(color(p,"stroke",Color.BLACK));
      if("rect".equals(type))canvas.drawRect(x,y,right,bottom,paint);
      else if("circle".equals(type))canvas.drawCircle(n(p,"cx",x),n(p,"cy",y),n(p,"r",0),paint);
      else if("polygon".equals(type))canvas.drawPath(polygon,paint);
      else if("line".equals(type))canvas.drawLine(n(p,"x1",0),n(p,"y1",0),n(p,"x2",0),n(p,"y2",0),paint);
    }
    canvas.restore();
  }
}
