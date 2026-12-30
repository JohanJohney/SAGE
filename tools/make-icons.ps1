# Builds src/icon.png and src/icon.ico (rounded-corner app icon) from design/logo/SAGE-Emblem.png
# Run from the project root:  npm run icons
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing @'
using System; using System.Drawing; using System.Drawing.Imaging; using System.Drawing.Drawing2D;
public static class Img {
  public static Bitmap Resize(Bitmap src, int w, int h) {
    var b = new Bitmap(w, h, PixelFormat.Format32bppArgb);
    using (var g = Graphics.FromImage(b)) {
      g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.SmoothingMode = SmoothingMode.HighQuality; g.PixelOffsetMode = PixelOffsetMode.HighQuality;
      g.DrawImage(src, new Rectangle(0,0,w,h), new Rectangle(0,0,src.Width,src.Height), GraphicsUnit.Pixel);
    }
    return b;
  }
  // halve repeatedly, then land on the exact size: far crisper than one big jump
  public static Bitmap Down(Bitmap src, int size) {
    Bitmap cur = src;
    while (cur.Width / 2 >= size) { var n = Resize(cur, cur.Width/2, cur.Height/2); if (cur != src) cur.Dispose(); cur = n; }
    var r = Resize(cur, size, size); if (cur != src) cur.Dispose(); return r;
  }
  public static Bitmap Sharpen(Bitmap src, float amt) {
    int w = src.Width, h = src.Height; var o = new Bitmap(w, h, PixelFormat.Format32bppArgb);
    var rs = src.LockBits(new Rectangle(0,0,w,h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    var ro = o.LockBits(new Rectangle(0,0,w,h), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
    int n = rs.Stride * h; var a = new byte[n]; var d = new byte[n];
    System.Runtime.InteropServices.Marshal.Copy(rs.Scan0, a, 0, n);
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
      int i = y*rs.Stride + x*4;
      for (int c = 0; c < 3; c++) {
        float sum = 0; int cnt = 0;
        for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
          int xx = Math.Min(w-1, Math.Max(0, x+dx)), yy = Math.Min(h-1, Math.Max(0, y+dy));
          sum += a[yy*rs.Stride + xx*4 + c]; cnt++;
        }
        float blur = sum / cnt, v = a[i+c] + amt * (a[i+c] - blur);
        d[i+c] = (byte)Math.Max(0, Math.Min(255, v));
      }
      d[i+3] = 255;
    }
    System.Runtime.InteropServices.Marshal.Copy(d, 0, ro.Scan0, n);
    src.UnlockBits(rs); o.UnlockBits(ro); return o;
  }
  // rounded-corner tile: corners become transparent, edges anti-aliased
  public static Bitmap Round(Bitmap src, float radiusFrac) {
    int s = src.Width; float r = s * radiusFrac;
    var o = new Bitmap(s, s, PixelFormat.Format32bppArgb);
    using (var g = Graphics.FromImage(o))
    using (var tb = new TextureBrush(src))
    using (var p = new GraphicsPath()) {
      g.SmoothingMode = SmoothingMode.AntiAlias; g.PixelOffsetMode = PixelOffsetMode.HighQuality;
      float d = r * 2, x0 = 0, y0 = 0, x1 = s - 1, y1 = s - 1;
      p.AddArc(x0, y0, d, d, 180, 90); p.AddArc(x1 - d, y0, d, d, 270, 90);
      p.AddArc(x1 - d, y1 - d, d, d, 0, 90); p.AddArc(x0, y1 - d, d, d, 90, 90); p.CloseFigure();
      g.FillPath(tb, p);
    }
    return o;
  }
}
'@
$root=Split-Path -Parent $PSScriptRoot
$src=[System.Drawing.Bitmap]::new("$root\design\logo\SAGE-Emblem.png")

# master: the koi emblem, cropped square around the circle so the koi fills the tile (crop measured on the 4096px emblem)
$cs=3500; $cx=298; $cy=355
$master=New-Object System.Drawing.Bitmap $cs,$cs,([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g=[System.Drawing.Graphics]::FromImage($master)
$g.DrawImage($src,(New-Object System.Drawing.Rectangle 0,0,$cs,$cs),(New-Object System.Drawing.Rectangle $cx,$cy,$cs,$cs),[System.Drawing.GraphicsUnit]::Pixel); $g.Dispose(); $src.Dispose()

function Make($size){
  $b=[Img]::Down($master,$size)
  if($size -le 64){ $s=[Img]::Sharpen($b,0.9); $b.Dispose(); $b=$s } elseif($size -le 128){ $s=[Img]::Sharpen($b,0.4); $b.Dispose(); $b=$s }
  $rd=[Img]::Round($b,0.225); $b.Dispose(); $rd
}
function PngBytes($b){ $m=New-Object IO.MemoryStream; $b.Save($m,[System.Drawing.Imaging.ImageFormat]::Png); ,[byte[]]$m.ToArray() }

$b=Make 512; $b.Save("$root\src\icon.png",[System.Drawing.Imaging.ImageFormat]::Png); $b.Dispose()
$sizes=256,128,64,48,40,32,24,20,16
$pngs=@{}; foreach($s in $sizes){ $b=Make $s; $pngs[$s]=PngBytes $b; $b.Dispose() }
$ms=New-Object IO.MemoryStream; $bw=New-Object IO.BinaryWriter $ms
$bw.Write([uint16]0); $bw.Write([uint16]1); $bw.Write([uint16]$sizes.Count)
$off=6+16*$sizes.Count
foreach($s in $sizes){ $w= if($s -ge 256){0}else{$s}
  $bw.Write([byte]$w); $bw.Write([byte]$w); $bw.Write([byte]0); $bw.Write([byte]0); $bw.Write([uint16]1); $bw.Write([uint16]32)
  $bw.Write([uint32]$pngs[$s].Length); $bw.Write([uint32]$off); $off+=$pngs[$s].Length }
foreach($s in $sizes){ $bw.Write([byte[]]$pngs[$s],0,$pngs[$s].Length) }
$bw.Flush(); [IO.File]::WriteAllBytes("$root\src\icon.ico",$ms.ToArray())
"icons written: src\icon.ico ($((Get-Item "$root\src\icon.ico").Length) bytes), src\icon.png"
