# HQ-67 test: today's PowerShell text check over every PR in the corpus.
param([string]$Corpus, [string]$Out)
. "$PSScriptRoot/../actions/text-check/TextCheck.ps1"
$res = [ordered]@{}
foreach ($line in Get-Content -LiteralPath $Corpus -Encoding utf8) {
    if (-not $line.Trim()) { continue }
    $pr = $line | ConvertFrom-Json
    $p = @(Test-PrTitle ([string]$pr.title) 'HQ' ([string]$pr.base)) + @(Test-PrBody (Get-PrType ([string]$pr.title)) ([string]$pr.body))
    $res["$($pr.repo)#$($pr.n)"] = @($p | Where-Object { $_ } | ForEach-Object { [string]$_ })
}
ConvertTo-Json -InputObject $res -Depth 4 | Set-Content -LiteralPath $Out -Encoding utf8
