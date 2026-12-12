param(
  [Parameter(Mandatory = $true)][string]$StateDir,
  [string]$CurrentVersion = '',
  [string]$NextVersion = '',
  [string]$IconPath = ''
)

$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$readyFile = Join-Path $StateDir 'ready'
$stateFile = Join-Path $StateDir 'state'
$doneFile  = Join-Path $StateDir 'done'

$iconImg = $null
if ($IconPath -and (Test-Path -LiteralPath $IconPath)) {
  try {
    $bytes = [System.IO.File]::ReadAllBytes($IconPath)
    $ms = New-Object System.IO.MemoryStream(,$bytes)
    $iconImg = [System.Drawing.Image]::FromStream($ms)
  } catch { $iconImg = $null }
}

$script:phase = 'installing'
$script:angle = -90.0
$script:barPos = -0.35
$script:startedAt = [DateTime]::UtcNow

$form = New-Object System.Windows.Forms.Form
$form.Text = 'Updating Rion Player'
$form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
$form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
$form.ClientSize = New-Object System.Drawing.Size(400, 292)
$form.BackColor = [System.Drawing.Color]::FromArgb(15, 17, 22)
$form.TopMost = $true
$form.ShowInTaskbar = $true
$form.KeyPreview = $true

# Enable double buffering on Form for tear-free 60fps painting.
$prop = $form.GetType().GetProperty('DoubleBuffered', [System.Reflection.BindingFlags]'Instance,NonPublic')
if ($prop) { $prop.SetValue($form, $true, $null) }

$cBgTop     = [System.Drawing.Color]::FromArgb(20, 23, 30)
$cBgBot     = [System.Drawing.Color]::FromArgb(15, 17, 22)
$cRaised    = [System.Drawing.Color]::FromArgb(28, 32, 42)
$cBorder    = [System.Drawing.Color]::FromArgb(46, 51, 63)
$cTrack     = [System.Drawing.Color]::FromArgb(36, 40, 50)
$cText      = [System.Drawing.Color]::FromArgb(238, 240, 245)
$cSecondary = [System.Drawing.Color]::FromArgb(163, 169, 184)
$cMuted     = [System.Drawing.Color]::FromArgb(122, 130, 150)
$cAccent    = [System.Drawing.Color]::FromArgb(180, 215, 237)

$fontTitle = New-Object System.Drawing.Font('Segoe UI', 13.5, [System.Drawing.FontStyle]::Regular)
$fontMeta  = New-Object System.Drawing.Font('Segoe UI', 9.0,  [System.Drawing.FontStyle]::Regular)
$fontMono  = New-Object System.Drawing.Font('Consolas', 9.0,  [System.Drawing.FontStyle]::Regular)

function New-RoundPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

$form.Add_Paint({
  param($s, $e)
  $g = $e.Graphics
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit

  $w = $form.ClientSize.Width
  $h = $form.ClientSize.Height
  $rect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
  $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, $cBgTop, $cBgBot, 90.0)
  $g.FillRectangle($bgBrush, $rect)
  $bgBrush.Dispose()

  $borderPen = New-Object System.Drawing.Pen($cBorder, 1)
  $g.DrawRectangle($borderPen, 0, 0, $w - 1, $h - 1)
  $borderPen.Dispose()

  # Orbital ring + app emblem
  $ringSize = 82
  $ringX = ($w - $ringSize) / 2.0
  $ringY = 28.0
  $trackPen = New-Object System.Drawing.Pen($cTrack, 2.5)
  $g.DrawEllipse($trackPen, $ringX, $ringY, $ringSize, $ringSize)
  $trackPen.Dispose()

  $accentPen = New-Object System.Drawing.Pen($cAccent, 2.5)
  $accentPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $accentPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $g.DrawArc($accentPen, $ringX, $ringY, $ringSize, $ringSize, [float]$script:angle, 100.0)
  $accentPen.Dispose()

  $iconSize = 52
  $iconX = ($w - $iconSize) / 2.0
  $iconY = $ringY + ($ringSize - $iconSize) / 2.0
  $clipPath = New-RoundPath $iconX $iconY $iconSize $iconSize 12
  $savedState = $g.Save()
  $g.SetClip($clipPath)
  $raisedBrush = New-Object System.Drawing.SolidBrush($cRaised)
  $g.FillRectangle($raisedBrush, $iconX, $iconY, $iconSize, $iconSize)
  $raisedBrush.Dispose()
  if ($iconImg) {
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($iconImg, [float]$iconX, [float]$iconY, [float]$iconSize, [float]$iconSize)
  }
  $g.Restore($savedState)
  $iconPen = New-Object System.Drawing.Pen($cBorder, 1)
  $g.DrawPath($iconPen, $clipPath)
  $iconPen.Dispose()
  $clipPath.Dispose()

  # Version pill
  $pillText = if ($script:phase -eq 'opening' -and $NextVersion) {
    "v$NextVersion"
  } elseif ($CurrentVersion -and $NextVersion) {
    "v$CurrentVersion -> v$NextVersion"
  } elseif ($NextVersion) {
    "v$NextVersion"
  } else {
    ''
  }
  if ($pillText) {
    $sz = $g.MeasureString($pillText, $fontMono)
    $pw = [Math]::Ceiling($sz.Width) + 18
    $ph = 24
    $px = ($w - $pw) / 2.0
    $py = 124.0
    $pillPath = New-RoundPath $px $py $pw $ph 6
    $pb = New-Object System.Drawing.SolidBrush($cRaised)
    $g.FillPath($pb, $pillPath)
    $pb.Dispose()
    $pp = New-Object System.Drawing.Pen($cBorder, 1)
    $g.DrawPath($pp, $pillPath)
    $pp.Dispose()
    $pillPath.Dispose()
    $tb = New-Object System.Drawing.SolidBrush($cAccent)
    $sf = New-Object System.Drawing.StringFormat
    $sf.Alignment = [System.Drawing.StringAlignment]::Center
    $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
    $g.DrawString($pillText, $fontMono, $tb, (New-Object System.Drawing.RectangleF($px, $py, $pw, $ph)), $sf)
    $tb.Dispose()
    $sf.Dispose()
  }

  # Heading
  $heading = if ($script:phase -eq 'opening') { 'Opening Rion Player' } else { 'Installing update' }
  $sfCenter = New-Object System.Drawing.StringFormat
  $sfCenter.Alignment = [System.Drawing.StringAlignment]::Center
  $titleBrush = New-Object System.Drawing.SolidBrush($cText)
  $g.DrawString($heading, $fontTitle, $titleBrush, (New-Object System.Drawing.RectangleF(24, 160, $w - 48, 28)), $sfCenter)
  $titleBrush.Dispose()

  # Animated progress track + bar
  $barX = 32.0
  $barY = 204.0
  $barW = $w - 64.0
  $barH = 4.0
  $trackPath = New-RoundPath $barX $barY $barW $barH 2
  $trackBrush = New-Object System.Drawing.SolidBrush($cTrack)
  $g.FillPath($trackBrush, $trackPath)
  $trackBrush.Dispose()

  $barSaved = $g.Save()
  $g.SetClip($trackPath)
  $segW = $barW * 0.38
  $segX = $barX + ($script:barPos * $barW)
  $segPath = New-RoundPath $segX $barY $segW $barH 2
  $accentBrush = New-Object System.Drawing.SolidBrush($cAccent)
  $g.FillPath($accentBrush, $segPath)
  $accentBrush.Dispose()
  $segPath.Dispose()
  $g.Restore($barSaved)
  $trackPath.Dispose()

  # Status & footnote
  $statusMsg = if ($script:phase -eq 'opening') { 'Loading your library' } else { 'Applying new version' }
  $secBrush = New-Object System.Drawing.SolidBrush($cSecondary)
  $g.DrawString($statusMsg, $fontMeta, $secBrush, [float]$barX, [float]($barY + 12))
  $secBrush.Dispose()

  $footMsg = if ($script:phase -eq 'opening') { 'Almost ready' } else { 'Rion Player will reopen automatically' }
  $mutBrush = New-Object System.Drawing.SolidBrush($cMuted)
  $g.DrawString($footMsg, $fontMeta, $mutBrush, (New-Object System.Drawing.RectangleF(24, 248, $w - 48, 20)), $sfCenter)
  $mutBrush.Dispose()
  $sfCenter.Dispose()
})

$form.Add_KeyDown({
  param($s, $e)
  if ($e.KeyCode -eq [System.Windows.Forms.Keys]::Escape) { $form.Close() }
})

$form.Add_Shown({
  try { [System.IO.File]::WriteAllText($readyFile, '1') } catch {}
})

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 20
$timer.Add_Tick({
  $script:angle = ($script:angle + 6.5) % 360.0
  $script:barPos += 0.024
  if ($script:barPos -gt 1.05) { $script:barPos = -0.40 }

  if (Test-Path -LiteralPath $doneFile) {
    $timer.Stop()
    $form.Close()
    return
  }
  if ($script:phase -ne 'opening' -and (Test-Path -LiteralPath $stateFile)) {
    try {
      $val = ([System.IO.File]::ReadAllText($stateFile)).Trim()
      if ($val -eq 'opening') { $script:phase = 'opening' }
    } catch {}
  }
  if (([DateTime]::UtcNow - $script:startedAt).TotalSeconds -gt 90) {
    $timer.Stop()
    $form.Close()
    return
  }
  $form.Invalidate()
})
$timer.Start()

[System.Windows.Forms.Application]::Run($form)
$timer.Dispose()
if ($iconImg) { $iconImg.Dispose() }
$fontTitle.Dispose()
$fontMeta.Dispose()
$fontMono.Dispose()
