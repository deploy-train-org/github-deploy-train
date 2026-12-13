#!/usr/bin/env bash

# Two PRs conflict with each other and a third one does not conflict with anything.
# The train must board the third PR with one of the two, and never with both of them.
# The PR that stays behind may still board alone later, since it does not conflict with the base branch until the other merges.
# It must end open and conflicting, and exactly one of the two must merge.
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

expect "depart runs of PR #$first, #$second and #$independent completed" 600 deployTrainRunsCompleted "$since" "$first" "$second" "$independent"
expectNot "no depart run failed" anyDeployTrainRunFailed "$since" "$first" "$second" "$independent"

expect "PR #$independent boarded" 60 isBoarded "$independent"
expectNot "no train lists both conflicting PRs" trainBranchListing "$first" "$second"
expect "a train lists PR #$independent and one of the conflicting PRs" 60 trainBranchListingWithOne "$independent" "$first" "$second"
stopIfFailed

trainBranch=$(trainBranchListingWithOne "$independent" "$first" "$second")

expect "train carries exactly the independent PR and one conflicting PR" 60 trainHasSize "$trainBranch" 2
expectOutput "PR #$independent is merged" 1800 MERGED pullRequestState "$independent"
expectOutput "exactly one of the conflicting PRs is merged" 1800 1 mergedCount "$first" "$second"

winner=$(firstMerged "$first" "$second")
loser=$(firstNotMerged "$first" "$second")

expect "PR #$loser conflicts with $baseBranch once PR #$winner merged" 300 isConflicting "$loser"
expectOutput "PR #$loser stays open" 0 OPEN pullRequestState "$loser"

finish
