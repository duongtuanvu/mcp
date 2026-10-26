$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class MonitorDesktop {
 [DllImport("user32.dll", SetLastError=true)] static extern IntPtr OpenInputDesktop(uint flags,bool inherit,uint access);
 [DllImport("user32.dll", SetLastError=true)] static extern bool GetUserObjectInformation(IntPtr handle,int index,StringBuilder info,int length,out int needed);
 [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
 public static bool Available(){var h=OpenInputDesktop(0,false,1);if(h==IntPtr.Zero)return false;try{int needed;var name=new StringBuilder(256);return GetUserObjectInformation(h,2,name,512,out needed)&&name.ToString()=="Default";}finally{CloseDesktop(h);}}
}
'@
while($null -ne ($line=[Console]::ReadLine())){
 try{
  $command=$line | ConvertFrom-Json
  if($command.command -eq 'close'){break}
  if(-not [MonitorDesktop]::Available()){[Console]::WriteLine('{"state":"locked"}');continue}
  $bounds=[Windows.Forms.SystemInformation]::VirtualScreen
  if($bounds.Width -le 0 -or $bounds.Height -le 0){[Console]::WriteLine('{"state":"unavailable"}');continue}
  $image=New-Object Drawing.Bitmap($bounds.Width,$bounds.Height)
  $graphics=[Drawing.Graphics]::FromImage($image)
  try{
   $graphics.CopyFromScreen($bounds.Left,$bounds.Top,0,0,$image.Size)
   $width=[Math]::Min(1280,$image.Width);$height=[int]([double]$image.Height*$width/$image.Width)
   $scaled=New-Object Drawing.Bitmap($width,$height)
   $scaledGraphics=[Drawing.Graphics]::FromImage($scaled)
   try{
    $scaledGraphics.DrawImage($image,0,0,$width,$height)
    $stream=New-Object IO.MemoryStream
    try{
     $codec=[Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object {$_.MimeType -eq 'image/jpeg'}
     $parameters=New-Object Drawing.Imaging.EncoderParameters(1)
     $parameters.Param[0]=New-Object Drawing.Imaging.EncoderParameter([Drawing.Imaging.Encoder]::Quality,[long]55)
     try{$scaled.Save($stream,$codec,$parameters)}finally{$parameters.Dispose()}
     $bytes=$stream.ToArray()
     if($bytes.Length -gt 393216){[Console]::WriteLine('{"state":"unavailable"}')}else{[Console]::WriteLine((@{state='sharing';jpegBase64=[Convert]::ToBase64String($bytes)} | ConvertTo-Json -Compress))}
    }finally{$stream.Dispose()}
   }finally{$scaledGraphics.Dispose();$scaled.Dispose()}
  }finally{$graphics.Dispose();$image.Dispose()}
 }catch{[Console]::WriteLine('{"state":"unavailable"}')}
}
