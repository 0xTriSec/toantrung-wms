$ErrorActionPreference = 'Continue'
function Run-Vitest($dir, $out, $label) {
  Write-Output "=== $label -> $out ==="
  Push-Location $dir
  npx vitest run --reporter=json --outputFile=$out 2>&1 | Select-Object -Last 1
  Pop-Location
}

# GIAI DOAN 1: 3 lan tren nen (khong co code H2)
Run-Vitest 'E:\wms-baseline\frontend' 'E:\wms-baseline\F1.json' 'BASE run1'
Run-Vitest 'E:\wms-baseline\frontend' 'E:\wms-baseline\F2.json' 'BASE run2'
Run-Vitest 'E:\wms-baseline\frontend' 'E:\wms-baseline\F3.json' 'BASE run3'

# GIAI DOAN 2: 3 lan tren nhanh H2
Run-Vitest 'E:\toantrung-wms\frontend' 'E:\wms-baseline\H1.json' 'H2 run1'
Run-Vitest 'E:\toantrung-wms\frontend' 'E:\wms-baseline\H2.json' 'H2 run2'
Run-Vitest 'E:\toantrung-wms\frontend' 'E:\wms-baseline\H3.json' 'H2 run3'

Write-Output '=== ALL 6 RUNS DONE ==='
