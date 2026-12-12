#!/usr/bin/env bash

# Two PRs conflict with each other and a third one does not conflict with anything.
# The train must board the third PR with one of the two, and never with both of them.
# The PR that stays behind must not be marked as boarded and must end open, since it conflicts with the base branch once the other merges.
# Usage: scripts/scenario-merge-conflict.sh

source "$(dirname "$0")/lib.sh"

prepareWorktree

randomId=$(newRandomId)
first=$(createPullRequest "changes/conflict-$randomId.md" "First version $randomId")
second=$(createPullRequest "changes/conflict-$randomId.md" "Second version $randomId")
independent=$(createPullRequest "changes/independent-$randomId.md" "Independent PR $randomId")

waitUntilMergeable "$first" "$second" "$independent"
stopIfFailed

since=$(sinceNow)

labelPullRequests "$first" "$second" "$independent"

expect "depart runs of PR #$first, #$second and #$independent completed" 600 departRunsCompleted "$since" "$first" "$second" "$independent"
expectNot "no depart run failed" anyDepartRunFailed "$since" "$first" "$second" "$independent"

expectOutput "exactly one of the conflicting PRs boarded" 60 1 boardedCount "$first" "$second"
expect "PR #$independent boarded" 60 isBoarded "$independent"
expectNot "no train lists both conflicting PRs" trainBranchListing "$first" "$second"
stopIfFailed

winner=$(firstBoarded "$first" "$second")
loser=$(firstNotBoarded "$first" "$second")

expect "a train lists PR #$independent and PR #$winner" 60 trainBranchListing "$independent" "$winner"
expectNot "PR #$loser is not marked as on a train" hasLabel "$loser" "$boardedLabel"
expectNot "PR #$loser has no auto merge" hasAutoMerge "$loser"
stopIfFailed

trainBranch=$(trainBranchListing "$independent" "$winner")

expect "train carries exactly the independent PR and the winner" 60 trainHasSize "$trainBranch" 2
expectOutput "PR #$independent is merged" 1800 MERGED pullRequestState "$independent"
expectOutput "PR #$winner is merged" 300 MERGED pullRequestState "$winner"
expect "PR #$loser conflicts with $baseBranch once PR #$winner merged" 300 isConflicting "$loser"
expectOutput "PR #$loser stays open" 0 OPEN pullRequestState "$loser"

finish
