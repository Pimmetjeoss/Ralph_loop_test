param(
    [int]$MaxIterations = 40,
    [int]$SleepSeconds = 2,
    [string]$TasksFile = "specs/002-bol-content-upload/tasks.md"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Write-Host "Starting Ralph-Speckit - Max $MaxIterations iterations"
Write-Host "Tasks file: $TasksFile"
Write-Host ""

for ($i = 1; $i -le $MaxIterations; $i++) {
    Write-Host "==========================================="
    Write-Host "  Iteration $i of $MaxIterations"
    Write-Host "==========================================="

    # Read tasks.md to find first incomplete task
    $tasksContent = Get-Content -Path $TasksFile -Raw

    # Find first incomplete task: - [ ] Txxx
    $incompletePattern = '- \[ \] (T\d{3}[^\r\n]*)'
    $match = [regex]::Match($tasksContent, $incompletePattern)

    if (-not $match.Success) {
        Write-Host "==========================================="
        Write-Host "  All tasks complete after $($i - 1) iterations!"
        Write-Host "==========================================="
        exit 0
    }

    $currentTask = $match.Groups[1].Value
    $taskId = ($currentTask -split ' ')[0]  # Extract T001, T002, etc.

    Write-Host "Current task: $currentTask"
    Write-Host ""

    $prompt = @"
Run /speckit.implement $taskId

After completion:
- Verify $taskId is marked [x] in tasks.md
- Commit: feat($taskId): [description]
- Append to progress.txt what was done

If ALL tasks in tasks.md are [x], output: <promise>COMPLETE</promise>
"@

    # Run claude with the prompt
    $result = (& claude --dangerously-skip-permissions -p $prompt 2>&1 | Out-String)

    Write-Host $result
    Write-Host ""

    if ($LASTEXITCODE -ne 0) {
        Write-Warning "claude exited with code $LASTEXITCODE (continuing to next iteration)"
    }

    if ($result -match "<promise>COMPLETE</promise>") {
        Write-Host "==========================================="
        Write-Host "  All tasks complete after $i iterations!"
        Write-Host "==========================================="
        exit 0
    }

    Start-Sleep -Seconds $SleepSeconds
}

Write-Host "==========================================="
Write-Host "  Reached max iterations ($MaxIterations)"
Write-Host "==========================================="
exit 1
