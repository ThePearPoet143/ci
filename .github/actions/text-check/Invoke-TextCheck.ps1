param(
    [string]$Title = $env:PR_TITLE,
    [string]$Body = $env:PR_BODY,
    [string]$IssuePrefix = $env:ISSUE_PREFIX,
    [string]$BaseRef = $env:BASE_REF,
    [string]$SettingsPath = $env:SETTINGS_PATH,
    [string]$IssueTitle,
    [string]$IssueBody
)
. "$PSScriptRoot\TextCheck.ps1"
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$problems = if ($PSBoundParameters.ContainsKey('IssueTitle')) {
    @(Test-IssueText $IssueTitle $IssueBody)
} else {
    # HQ-66 test: the word limit comes from the base branch's settings file, else the default
    $maxWords = 120
    if ($SettingsPath -and (Test-Path -LiteralPath $SettingsPath)) {
        $set = Get-Content -Raw -LiteralPath $SettingsPath | ConvertFrom-Json
        if ($set.writing.pr.'body.max-words') { $maxWords = [int]$set.writing.pr.'body.max-words' }
        Write-Output "Text check: word limit $maxWords, from the base branch's .github/ci-settings.json"
    } else { Write-Output "Text check: word limit $maxWords, the default" }
    @(Test-PrTitle $Title $IssuePrefix $BaseRef) + @(Test-PrBody (Get-PrType $Title) $Body $maxWords)
}
$problems = @($problems | Where-Object { $_ })

if ($problems.Count -eq 0) { Write-Output 'Text check: passes.'; exit 0 }
$problems | ForEach-Object { Write-Output "Text check: $_" }
exit 1