#!/usr/bin/env bash

# PR B conflicts with the base branch because PR A merged first. PR C is independent and is labeled together with PR B.
# PR B must stay out, without auto merge, without a train and without the boarded label.
# PR C must not wait for PR B and must board alone and merge.
# GitHub does not start pull request workflows for a PR that conflicts, so only the runs of PR C are awaited.
# Usage: scripts/scenario-unmergeable-does-not-block.sh

source "$(dirname "$0")/lib.sh"

prepareWorktree

randomId=$(newRandomId)
pullRequestA=$(createPullRequest "changes/blocked-$randomId.md" "Version of PR A $randomId")
pullRequestB=$(createPullRequest "changes/blocked-$randomId.md" "Version of PR B $randomId")
pullRequestC=$(createPullRequest "changes/blocked-free-$randomId.md" "Independent PR C $randomId")

waitUntilMergeable "$pullRequestA" "$pullRequestB" "$pullRequestC"
stopIfFailed

labelPullRequest "$pullRequestA"

expectOutput "PR #$pullRequestA is merged" 1800 MERGED pullRequestState "$pullRequestA"
expect "PR #$pullRequestB conflicts with $baseBranch" 300 isConflicting "$pullRequestB"
stopIfFailed

since=$(sinceNow)

labelPullRequests "$pullRequestB" "$pullRequestC"

expect "depart runs of PR #$pullRequestC completed" 600 deployTrainRunsCompleted "$since" "$pullRequestC"
expectNot "no depart run failed" anyDeployTrainRunFailed "$since" "$pullRequestC"
expect "PR #$pullRequestC has auto merge enabled" 120 hasAutoMerge "$pullRequestC"
expectOutput "no train lists PR #$pullRequestB or PR #$pullRequestC" 0 0 countTrainsListingAny "$pullRequestB" "$pullRequestC"
expectNot "PR #$pullRequestB is not marked as on a train" hasLabel "$pullRequestB" "$boardedLabel"
expectNot "PR #$pullRequestB has no auto merge" hasAutoMerge "$pullRequestB"
expectOutput "PR #$pullRequestC is merged" 1800 MERGED pullRequestState "$pullRequestC"
expectOutput "PR #$pullRequestB stays open" 0 OPEN pullRequestState "$pullRequestB"

finish
