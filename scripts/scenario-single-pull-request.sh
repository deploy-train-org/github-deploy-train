#!/usr/bin/env bash

# One labeled PR boards alone, so no train is created and auto merge is enabled on the PR itself.
# Checks that the PR is not marked as boarded, that no train lists it and that it ends merged.
# Usage: scripts/scenario-single-pull-request.sh

source "$(dirname "$0")/lib.sh"

prepareWorktree

randomId=$(newRandomId)
number=$(createPullRequest "changes/single-$randomId.md" "Single PR $randomId")

waitUntilMergeable "$number"
stopIfFailed

since=$(sinceNow)

labelPullRequest "$number"

expect "PR #$number has auto merge enabled" 300 hasAutoMerge "$number"
expect "depart runs of PR #$number completed" 600 deployTrainRunsCompleted "$since" "$number"
expectNot "no depart run of PR #$number failed" anyDeployTrainRunFailed "$since" "$number"
expectNot "PR #$number is not marked as on a train" hasLabel "$number" "$boardedLabel"
expectOutput "no train lists PR #$number" 0 0 countTrainsListingAny "$number"
expectOutput "PR #$number is merged" 1800 MERGED pullRequestState "$number"

finish
