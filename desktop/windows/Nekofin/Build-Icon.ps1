using namespace System.Windows
using namespace System.Windows.Media
using namespace System.Windows.Media.Imaging

param(
    [Parameter(Mandatory)] [string] $Source,
    [Parameter(Mandatory)] [string] $Output
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore, WindowsBase

# iPadOS masks the square artwork at display time. Windows needs the smooth
# corners in the alpha channel of every icon size, including small taskbar icons.
$artwork = [BitmapFrame]::Create([uri](Resolve-Path -LiteralPath $Source).Path)
$outline = [Geometry]::Parse('M32,0 H68 C92,0 100,8 100,32 V68 C100,92 92,100 68,100 H32 C8,100 0,92 0,68 V32 C0,8 8,0 32,0 Z')
$visual = [DrawingVisual]::new()
$visual.Transform = [ScaleTransform]::new($artwork.PixelWidth / 100, $artwork.PixelHeight / 100)
$context = $visual.RenderOpen()
$context.PushClip($outline)
$context.DrawImage($artwork, [Rect]::new(0, 0, 100, 100))
$context.Pop()
$context.Close()
$masked = [RenderTargetBitmap]::new($artwork.PixelWidth, $artwork.PixelHeight, 96, 96, [PixelFormats]::Pbgra32)
$masked.Render($visual)

# ICO header and a 16-byte directory entry per PNG. A zero width means 256px.
$sizes = 16, 20, 24, 32, 40, 48, 64, 128, 256
$stream = [IO.MemoryStream]::new()
$writer = [IO.BinaryWriter]::new($stream)
$writer.Write([uint16]0)
$writer.Write([uint16]1)
$writer.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
foreach ($size in $sizes) {
    $scale = [ScaleTransform]::new($size / $masked.PixelWidth, $size / $masked.PixelHeight)
    $bitmap = [TransformedBitmap]::new($masked, $scale)
    $png = [PngBitmapEncoder]::new()
    $png.Frames.Add([BitmapFrame]::Create($bitmap))

    $entry = $stream.Position
    $stream.Position = $offset
    $png.Save($stream)
    $length = $stream.Length - $offset
    $stream.Position = $entry
    $writer.Write([byte]($size % 256))
    $writer.Write([byte]($size % 256))
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]32)
    $writer.Write([uint32]$length)
    $writer.Write([uint32]$offset)
    $offset += $length
}
[IO.File]::WriteAllBytes($Output, $stream.ToArray())
$writer.Dispose()
