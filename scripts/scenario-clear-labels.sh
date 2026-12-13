#!/usr/bin/env bash

# The deploy train labels must leave a PR when it is no longer open.
# PR A boards alone and merges, so both labels must be gone afterwards.
# PR B gets the boarded label by hand and is closed, so both labels must be gone, and reopening it must not board it again.
# Usage: scripts/scenario-clear-labels.sh

source "$(dirname "$0")/lib.sh"

prepareWorktree

randomId=$(newRandomId)
merged=$(createPullRequest "changes/clear-a-$randomId.md" "Plain PR A $randomId")
closed=$(createPullRequest "changes/clear-b-$randomId.md" "Plain PR B $randomId")

waitUntilMergeable "$merged" "$closed"
stopIfFailed

labelPullRequest "$merged"

expectOutput "PR #$merged is merged" 1800 MERGED pullRequestState "$merged"
expect "PR #$merged lost the ready label" 300 lacksLabel "$merged" "$label"
expect "PR #$merged lost the boarded label" 60 lacksLabel "$merged" "$boardedLabel"

gh pr edit "$closed" --add-label "$boardedLabel" > /dev/null
gh pr edit "$closed" --add-label "$label" > /dev/null
gh pr close "$closed" > /dev/null

expect "closed PR #$closed lost the ready label" 300 lacksLabel "$closed" "$label"
expect "closed PR #$closed lost the boarded label" 60 lacksLabel "$closed" "$boardedLabel"

since=$(sinceNow)

gh pr reopen "$closed" > /dev/null

expect "depart runs of the reopened PR #$closed completed" 300 deployTrainRunsCompleted "$since" "$closed"
expectNot "reopened PR #$closed did not board by itself" isBoarded "$closed"
expectOutput "reopened PR #$closed stays open" 0 OPEN pullRequestState "$closed"

finish
