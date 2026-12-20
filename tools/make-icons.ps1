# Draws the app icons (PNG) used when the app is installed on a phone or computer.
# Run it again if you change the design:  powershell -ExecutionPolicy Bypass -File tools\make-icons.ps1
#
# Design: the Habit Tracker's blue, shifted to indigo -> violet, with a white dumbbell at 45 degrees.
# "maskable" icons get extra padding, because Android may crop them into a circle.

Add-Type -AssemblyName System.Drawing
$out = Join-Path (Split-Path $PSScriptRoot -Parent) 'icons'
New-Item -ItemType Directory -Force $out | Out-Null

function New-RoundRect([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = [Math]::Min($r * 2, [Math]::Min($w, $h))
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

function New-Icon([int]$size, [string]$name, [double]$contentScale, [bool]$rounded) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::Transparent)

  $rect = New-Object System.Drawing.RectangleF 0, 0, $size, $size
  $c1 = [System.Drawing.Color]::FromArgb(255, 64, 120, 255)   # bright blue
  $c2 = [System.Drawing.Color]::FromArgb(255, 132, 70, 220)   # violet
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, $c1, $c2, 45
  if ($rounded) {
    $bg = New-RoundRect 0 0 $size $size ($size * 0.225)
    $g.FillPath($brush, $bg)
  } else {
    $g.FillRectangle($brush, $rect)
  }

  # Soft light in the top-left corner
  $glow = New-Object System.Drawing.Drawing2D.GraphicsPath
  $glow.AddEllipse(-$size * 0.45, -$size * 0.55, $size * 1.1, $size * 1.1)
  $pgb = New-Object System.Drawing.Drawing2D.PathGradientBrush $glow
  $pgb.CenterColor = [System.Drawing.Color]::FromArgb(70, 255, 255, 255)
  $pgb.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 255, 255, 255))
  if ($rounded) { $g.SetClip($bg) }
  $g.FillPath($pgb, $glow)
  $g.ResetClip()

  # Dumbbell, drawn around the centre and turned 45 degrees
  $d = $size * $contentScale
  $g.TranslateTransform($size / 2, $size / 2)
  $g.RotateTransform(-45)
  $white = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::White)
  $soft = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(215, 255, 255, 255))
  $barH = $d * 0.11
  $g.FillPath($soft, (New-RoundRect (-$d * 0.36) (-$barH / 2) ($d * 0.72) $barH ($barH / 2)))
  foreach ($side in -1, 1) {
    # big plate, then a smaller plate on the outside
    $pw = $d * 0.13; $ph = $d * 0.56
    $px = if ($side -lt 0) { -$d * 0.34 } else { $d * 0.34 - $pw }
    $g.FillPath($white, (New-RoundRect $px (-$ph / 2) $pw $ph ($pw * 0.45)))
    $sw = $d * 0.1; $sh = $d * 0.36
    $sx = if ($side -lt 0) { -$d * 0.34 - $sw - $d * 0.025 } else { $d * 0.34 + $d * 0.025 }
    $g.FillPath($white, (New-RoundRect $sx (-$sh / 2) $sw $sh ($sw * 0.45)))
  }
  $g.ResetTransform()

  $file = Join-Path $out $name
  $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  Write-Host "Saved $file"
}

New-Icon 192 'icon-192.png' 0.78 $true
New-Icon 512 'icon-512.png' 0.78 $true
New-Icon 512 'icon-maskable-512.png' 0.6 $false   # full square; content kept inside the safe circle
New-Icon 180 'apple-touch-icon.png' 0.74 $false   # iOS rounds the corners itself
New-Icon 32 'favicon-32.png' 0.9 $true
