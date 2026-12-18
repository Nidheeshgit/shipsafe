# ShipSafe readiness preview

The preview calculates a decision from evidence submitted in one request. It does not change releases, write history or authorize deployment. When adding stored evaluations, load the evidence from MongoDB on the server and store the decision, input snapshot, policy version and time together.

## Verify

Run these from the repository root in PowerShell.

    node --test tests/readiness.test.js
    npm test
    npm run build

Use npm run dev once. In a second terminal at the same root, run these commands.

    $url = 'http://127.0.0.1:5000/api/readiness/preview'
    $r = Get-Content .\docs\readiness-example.json -Raw | ConvertFrom-Json
    function Invoke-ShipSafePreview {
      Invoke-RestMethod -Uri $url -Method Post -ContentType 'application/json' -Body ($r | ConvertTo-Json -Depth 8)
    }
    Invoke-ShipSafePreview
    $r.bugs[0].status = 'resolved'
    Invoke-ShipSafePreview
    $r.checklist.rollbackPlan = $true
    Invoke-ShipSafePreview
    $r.checklist.releaseNotes = $false
    Invoke-ShipSafePreview

Expect BLOCKED with two blockers, BLOCKED with one, READY, then NEEDS_REVIEW. This sequence changes only the PowerShell object.

## Input contract and policy v1

Start with readiness-example.json. All counts are integers between 0 and 1 billion. The sum of passed, failed and skipped must equal total. Use four zero counts for no tests, which blocks release and yields a null pass rate. Skips count toward the denominator.

Use an explicit bugs array. Severity values are critical, high, medium and low. Open statuses are open, in-progress and reopened. Closed statuses are resolved and closed. Unknown values produce HTTP 400.

Every checklist field is a boolean. databaseVerified can be omitted when databaseChanges is false. Missing mandatory evidence fields produce HTTP 400. Explicit false means incomplete.

Blockers include any incomplete mandatory check, unverified database changes, open critical bugs, no tests or a rate below 90%. Warnings include open high severity bugs, incomplete documentation or release notes, or a rate from 90% up to but excluding 95%. Blockers take priority and warnings remain visible. With neither, the decision is READY. A valid evaluation always returns HTTP 200, including BLOCKED.

The engine ignores any client-supplied decision. Test automation uses a separate Express instance. Run the PowerShell checks to verify registration in your actual API.
