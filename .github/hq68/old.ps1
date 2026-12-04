# HQ-68 test: what today's PowerShell would write for every PR, without writing it.
param([string]$Data, [string]$Out)
. "$PSScriptRoot/../actions/review/Review.ps1"
. "$PSScriptRoot/../actions/report/Report.ps1"
. "$PSScriptRoot/../actions/branch/Branch.ps1"
$res = [ordered]@{}
foreach ($pr in (Get-Content -Raw -LiteralPath $Data | ConvertFrom-Json)) {
    $labels = @($pr.labels)
    $numstat = @($pr.files | ForEach-Object { "$($_.a)`t$($_.d)`t$($_.f)" })
    $lines = Get-EffectiveLine $numstat

    # review status (Invoke-Review.ps1, without the API calls)
    if (-not (Get-ReviewNeed $labels $pr.base $lines)) { $state = 'success'; $description = 'No review needed'; $problems = @() }
    else {
        $review = Find-ReviewComment @($pr.comments)
        $problems = if ($review) { @(Test-ReviewFresh $review.updated_at $pr.headDate) + @(Test-ReviewComment $review.body @($pr.commits)) }
        else { @('Review: no review posted yet by the owner, a collaborator or the agents; post one starting with <!-- review:ai --> (README, Reviews)') }
        $problems = @($problems | Where-Object { $_ })
        if ($problems) { $state = 'failure'; $description = "$($problems.Count) problem(s); see the run" } else { $state = 'success'; $description = 'Review posted in the format' }
    }

    # report comment (Invoke-Report.ps1, without the API calls)
    $rows = @(ConvertTo-ReportRow @($pr.runs) @($pr.statuses))
    $body = Format-CheckReport $rows $pr.sha.Substring(0, 7)

    # size labels (Invoke-Size.ps1, without the API calls)
    $label = Get-SizeLabel $lines
    $v = Get-SizeVerdict $label ($labels -contains 'size-exempt') -Release:(Test-IsRelease $pr.base $pr.head $pr.headRepo $pr.repoFull)
    $remove = @($labels | Where-Object { $_ -like 'size:*' -and $_ -ne $label })
    if (-not $v.ReviewAi -and $labels -contains 'review:ai') { $remove += 'review:ai' }
    $add = @($label) + @(if ($v.ReviewAi) { 'review:ai' })

    $res["$($pr.repo)#$($pr.n)"] = [ordered]@{
        review = [ordered]@{ state = $state; description = $description; problems = @($problems | ForEach-Object { [string]$_ }) }
        report = $body
        labels = [ordered]@{ add = @($add); remove = @($remove) }
    }
}
ConvertTo-Json -InputObject $res -Depth 6 | Set-Content -LiteralPath $Out -Encoding utf8
