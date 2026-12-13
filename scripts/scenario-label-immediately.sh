#!/usr/bin/env bash

# Each PR is labeled right after it is opened, before GitHub has computed whether it can be merged.
# Depart only boards PRs known to be mergeable, so a PR that is still being computed could be left behind with nothing to wake it up.
# Checks that every PR boards and merges anyway.
# Usage: scripts/scenario-label-immediately.sh [quantity]

source "$(dirname "$0")/lib.sh"

quantity="${1:-3}"

if ! [[ "$quantity" =~ ^[1-9]$ ]]
then
    echo "Quantity must be an integer from 1 to 9."
    exit 1
fi

prepareWorktree

since=$(sinceNow)

numbers=()

for _ in $(seq 1 "$quantity")
do
    randomId=$(newRandomId)
    number=$(createPullRequest "changes/immediate-$randomId.md" "Immediate PR $randomId")

    labelPullRequest "$number"

    numbers+=("$number")
done

for number in "${numbers[@]}"
do
    expect "PR #$number boarded" 600 isBoarded "$number"
done

expect "depart runs of every PR completed" 600 deployTrainRunsCompleted "$since" "${numbers[@]}"
expectNot "no depart run failed" anyDeployTrainRunFailed "$since" "${numbers[@]}"

for number in "${numbers[@]}"
do
    expectOutput "PR #$number is merged" 1800 MERGED pullRequestState "$number"
done

finish
