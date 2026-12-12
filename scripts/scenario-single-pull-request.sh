#!/usr/bin/env bash

# One labeled PR boards alone, so no train is created and auto merge is enabled on the PR itself.
# Usage: scripts/scenario-single-pull-request.sh

source "$(dirname "$0")/lib.sh"

prepareWorktree

randomId=$(newRandomId)
number=$(createPullRequest "changes/single-$randomId.md" "Single PR $randomId")

waitUntilMergeable "$number"
labelPullRequest "$number"

expect "PR #$number has auto merge enabled" 300 hasAutoMerge "$number"
expectNot "no train branch was created for PR #$number" remoteBranchExists "$(trainBranchName "$number")"

finish
