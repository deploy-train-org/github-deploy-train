#!/usr/bin/env bash

# Two PRs that are mergeable alone but conflict with each other. The train must not be created.
# Waits for the depart runs of both PRs to finish, then checks that one failed and no train branch remains.
# Usage: scripts/scenario-merge-conflict.sh

source "$(dirname "$0")/lib.sh"

prepareWorktree

randomId=$(newRandomId)
first=$(createPullRequest "changes/conflict-$randomId.md" "First version $randomId")
second=$(createPullRequest "changes/conflict-$randomId.md" "Second version $randomId")

waitUntilMergeable "$first" "$second"

since=$(sinceNow)

labelPullRequest "$first"
labelPullRequest "$second"

trainBranch=$(trainBranchName "$first" "$second")

expect "depart runs of PR #$first and #$second completed" 600 departRunsCompleted "$since" "$first" "$second"
expect "a depart run failed on the conflict" 60 anyDepartRunFailed "$since" "$first" "$second"
expectNot "no train branch $trainBranch remains" remoteBranchExists "$trainBranch"

finish
