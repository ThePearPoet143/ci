# HQ-67 test: today's PowerShell size count and verdict over every PR, without touching labels.
param([string]$Corpus, [string]$Out)
. "$PSScriptRoot/../actions/size/Size.ps1"
. "$PSScriptRoot/../actions/Git.ps1"
. "$PSScriptRoot/../actions/branch/Branch.ps1"
$res = [ordered]@{}
foreach ($line in Get-Content -LiteralPath $Corpus -Encoding utf8) {
    if (-not $line.Trim()) { continue }
    $pr = $line | ConvertFrom-Json
    Push-Location "repos/$($pr.repo)"
    try {
        $lines = Get-EffectiveLine @(Get-Numstat $pr.base $pr.head) @()
        $label = Get-SizeLabel $lines
        $v = Get-SizeVerdict $label (@($pr.labels) -contains 'size-exempt') -Release:(Test-IsRelease $pr.baseRef $pr.headRef $pr.headRepo $pr.repoFull)
        $res["$($pr.repo)#$($pr.n)"] = [ordered]@{ lines = $lines; label = $label; pass = $v.Pass; reviewAi = $v.ReviewAi; message = $v.Message }
    } catch { $res["$($pr.repo)#$($pr.n)"] = [ordered]@{ error = 'git failed' } }
    finally { Pop-Location }
}
ConvertTo-Json -InputObject $res -Depth 4 | Set-Content -LiteralPath $Out -Encoding utf8
